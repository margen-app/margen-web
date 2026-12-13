export const zone = 'America/Lima';
export const granted = 'c.granted AND c.policy_version = $1';
export const notDeleted = `a.status <> 'deleted' AND NOT EXISTS (
  SELECT 1 FROM public.margen_account_tombstones t WHERE t.user_id = a.user_id)`;
export const adoptionFeatures = ['native', 'deepgram', 'review_started', 'review_completed', 'pista', 'claro', 'explica'];

const limaDay = timestamp => `(${timestamp} AT TIME ZONE '${zone}')::date`;
const midnight = day => `(${day}::timestamp AT TIME ZONE '${zone}')`;
const startAt = `(e.fields->>'startedAt')::timestamptz`;
const endAt = `(e.fields->>'endedAt')::timestamptz`;
const seconds = `(e.fields->>'seconds')::int`;
const intervalTypes = `e.event_type IN ('reading_interval', 'listening_interval')`;
const eligibleAccounts = `FROM public.analytics_consent c JOIN public.margen_accounts a USING (user_id)
  WHERE ${granted} AND ${notDeleted}`;

// A positive interval can have equal timestamps after client rounding.
const lastInstant = (start, end) => `greatest(${start}, ${end} - interval '1 microsecond')`;

export const latestReadingDay = (user, cutoff) => `SELECT to_char(
    max(${limaDay(lastInstant(startAt, `least(${endAt}, ${cutoff}::timestamptz)`))}), 'YYYY-MM-DD')
  FROM public.analytics_events e WHERE e.user_id = ${user}
    AND ${intervalTypes} AND ${seconds} > 0 AND ${startAt} < ${cutoff}::timestamptz`;

// Both interval types use occurred_at = startedAt, with a maximum span of six hours.
// Divide the reported seconds by elapsed time so clipping preserves the app's totals.
export const activitySQL = `WITH bounds AS (
  SELECT $2::date AS first_day, $3::date AS report_day,
    least($6::timestamptz, ${midnight('$4::date')}) AS cutoff
), eligible AS (
  SELECT a.user_id ${eligibleAccounts} AND ($5::uuid IS NULL OR a.user_id = $5)
), intervals AS (
  SELECT e.user_id, e.event_type AS type, upper(e.fields->>'format') AS format,
    e.fields->>'voiceEngine' AS voice, e.fields->>'sessionId' AS session,
    ${startAt} AS started, ${endAt} AS ended, ${seconds} AS seconds,
    first_day, report_day, cutoff
  FROM public.analytics_events e JOIN eligible USING (user_id) CROSS JOIN bounds
  WHERE ${intervalTypes} AND ${seconds} > 0
    AND e.occurred_at >= ${midnight('first_day')} - interval '6 hours' AND e.occurred_at < cutoff
    AND ${lastInstant(startAt, endAt)} >= ${midnight('first_day')}
), slices AS (
  SELECT user_id, type, format, voice, session, first_day + offset_day AS day,
    first_day + offset_day >= report_day AS actual,
    CASE WHEN ended = started THEN seconds ELSE seconds *
      extract(epoch FROM least(ended, cutoff, ${midnight('(first_day + offset_day + 1)')}) -
        greatest(started, ${midnight('(first_day + offset_day)')})) /
      extract(epoch FROM ended - started) END AS seconds
  FROM intervals CROSS JOIN LATERAL generate_series(
    greatest(0, ${limaDay('started')} - first_day),
    ${limaDay(lastInstant('started', 'least(ended, cutoff)'))} - first_day
  ) AS days(offset_day)
), daily AS (
  SELECT day, count(DISTINCT user_id) AS users FROM slices GROUP BY day
), breakdown AS (
  SELECT day, type, format, voice, sum(seconds) AS seconds FROM slices GROUP BY 1, 2, 3, 4
), periods AS (
  SELECT actual, count(DISTINCT user_id) AS users,
    count(DISTINCT (user_id, session)) FILTER (WHERE type = 'reading_interval' AND session IS NOT NULL) AS reading,
    count(DISTINCT (user_id, session)) FILTER (WHERE type = 'listening_interval' AND session IS NOT NULL) AS listening
  FROM slices GROUP BY actual
), readers AS (
  SELECT DISTINCT user_id FROM slices WHERE actual
), features AS (
  SELECT user_id, voice AS feature FROM slices WHERE actual AND type = 'listening_interval'
  UNION ALL
  SELECT e.user_id, CASE WHEN event_type = 'help_shown' THEN e.fields->>'action' ELSE event_type END
  FROM public.analytics_events e JOIN readers USING (user_id) CROSS JOIN bounds
  WHERE e.event_type IN ('help_shown', 'review_started', 'review_completed')
    AND e.occurred_at >= ${midnight('report_day')} AND e.occurred_at < cutoff
), adoption AS (
  SELECT feature, count(DISTINCT user_id) AS users FROM features GROUP BY feature
)
SELECT
  coalesce((SELECT jsonb_agg(daily) FROM daily), '[]') AS daily,
  coalesce((SELECT jsonb_agg(breakdown) FROM breakdown), '[]') AS breakdown,
  coalesce((SELECT jsonb_agg(periods) FROM periods), '[]') AS periods,
  coalesce((SELECT jsonb_object_agg(feature, users) FROM adoption), '{}') AS adoption`;

// The selected dates restrict cohort entry only. Follow-up activity can occur
// after the selected dates and is evaluated up to the same report snapshot.
export const cohortsSQL = `WITH bounds AS (
  SELECT $2::date AS first_day, $3::date AS end_day, $4::timestamptz AS cutoff
), eligible AS (
  SELECT a.user_id, (to_jsonb(c)->>'first_grant_observed_at')::timestamptz AS first_grant
  ${eligibleAccounts}
), positive_intervals AS (
  SELECT e.user_id, e.fields->>'documentId' AS document, ${startAt} AS started,
    ${lastInstant(startAt, `least(${endAt}, cutoff)`)} AS last_instant
  FROM public.analytics_events e JOIN eligible USING (user_id) CROSS JOIN bounds
  WHERE ${intervalTypes} AND ${seconds} > 0 AND ${startAt} < cutoff
), activity_days AS (
  SELECT DISTINCT user_id, document, ${limaDay('started')} + offset_day AS day
  FROM positive_intervals CROSS JOIN LATERAL generate_series(
    0, ${limaDay('last_instant')} - ${limaDay('started')}
  ) AS days(offset_day)
), reader_days AS (
  SELECT DISTINCT user_id, day FROM activity_days
), first_reader_days AS (
  SELECT user_id, min(day) AS first_use FROM reader_days GROUP BY user_id
), week_two AS (
  SELECT f.user_id, count(r.day) > 0 AS returned
  FROM first_reader_days f CROSS JOIN bounds LEFT JOIN reader_days r
    ON r.user_id = f.user_id AND r.day BETWEEN f.first_use + 7 AND f.first_use + 13
  WHERE f.first_use >= first_day AND f.first_use < end_day AND ${midnight('(f.first_use + 14)')} <= cutoff
  GROUP BY f.user_id
), first_grants AS (
  SELECT user_id, first_grant, first_grant + interval '168 hours' AS closes
  FROM eligible CROSS JOIN bounds
  WHERE ${limaDay('first_grant')} >= first_day AND ${limaDay('first_grant')} < end_day
    AND first_grant + interval '168 hours' <= cutoff
), activation AS (
  SELECT g.user_id, count(i.started) > 0 AS activated
  FROM first_grants g LEFT JOIN positive_intervals i
    ON i.user_id = g.user_id AND i.started >= g.first_grant AND i.started < g.closes
  GROUP BY g.user_id
), document_days AS (
  SELECT user_id, document, day, min(day) OVER (PARTITION BY user_id, document) AS first_use
  FROM activity_days WHERE document IS NOT NULL
), document_use AS (
  SELECT user_id, document, first_use, min(day) FILTER (WHERE day > first_use) AS next_use
  FROM document_days GROUP BY user_id, document, first_use
), resumed AS (
  SELECT next_use <= first_use + 7 AS resumed
  FROM document_use CROSS JOIN bounds
  WHERE first_use >= first_day AND first_use < end_day
), imports AS (
  SELECT DISTINCT ON (e.user_id, e.fields->>'documentId')
    e.user_id, e.fields->>'documentId' AS document, upper(e.fields->>'format') AS format, e.occurred_at
  FROM public.analytics_events e JOIN eligible USING (user_id) CROSS JOIN bounds
  WHERE e.event_type = 'import_finished' AND e.fields->>'result' = 'completed'
    AND e.fields ? 'documentId' AND e.occurred_at < cutoff
  ORDER BY e.user_id, e.fields->>'documentId', e.occurred_at, e.id
), conversion AS (
  SELECT i.format, count(*)::int AS base, count(d.document)::int AS total
  FROM imports i CROSS JOIN bounds LEFT JOIN document_use d USING (user_id, document)
  WHERE ${limaDay('i.occurred_at')} >= first_day AND ${limaDay('i.occurred_at')} < end_day
  GROUP BY i.format
), attempts AS (
  SELECT min(e.occurred_at) FILTER (WHERE e.event_type = 'review_started') AS started,
    max(e.occurred_at) FILTER (WHERE e.event_type = 'review_completed') AS completed
  FROM public.analytics_events e JOIN eligible USING (user_id) CROSS JOIN bounds
  WHERE e.event_type IN ('review_started', 'review_completed')
    AND e.fields ? 'attemptId' AND e.occurred_at < cutoff
  GROUP BY e.user_id, e.fields->>'attemptId'
), reviews AS (
  SELECT completed >= started AS completed FROM attempts CROSS JOIN bounds
  WHERE ${limaDay('started')} >= first_day AND ${limaDay('started')} < end_day
)
SELECT
  (SELECT jsonb_build_object('base', count(*), 'total', count(*) FILTER (WHERE activated)) FROM activation) AS primera_lectura,
  (SELECT jsonb_build_object('base', count(*), 'total', count(*) FILTER (WHERE returned)) FROM week_two) AS segunda_semana,
  (SELECT jsonb_build_object('base', count(*), 'total', count(*) FILTER (WHERE resumed)) FROM resumed) AS documentos_retomados,
  coalesce((SELECT jsonb_object_agg(format, jsonb_build_object('base', base, 'total', total)) FROM conversion), '{}') AS conversion,
  (SELECT jsonb_build_object('base', count(*), 'total', count(*) FILTER (WHERE completed)) FROM reviews) AS finalizacion_repaso`;
