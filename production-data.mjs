import { activitySQL, adoptionFeatures, cohortsSQL, granted, latestReadingDay, notDeleted, zone } from './activity-statistics.mjs';

const policy = '2026-12-09';
const formatCodes = ['TXT', 'EPUB', 'PDF'];
const providerActions = ['pista', 'claro', 'explica', 'repaso', 'speech'];
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const number = value => Number(value ?? 0);
const dateOnly = (day, offset) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const iso = value => value ? new Date(value).toISOString() : null;
const activeBan = `a.status = 'banned' AND (a.ban_until IS NULL OR a.ban_until > now())`;
const accountStatus = `CASE WHEN (${activeBan}) AND a.ban_until IS NULL THEN 'bloqueado'
  WHEN (${activeBan}) THEN 'suspendido' ELSE 'activo' END`;
const accountColumns = `a.user_id::text AS id, a.username AS nombre, a.created_at AS registrada,
  (${granted}) IS TRUE AS consentimiento, ${accountStatus} AS estado,
  CASE WHEN (${activeBan}) THEN a.ban_until END AS hasta`;
const accountFrom = `public.margen_accounts a LEFT JOIN public.analytics_consent c USING (user_id)`;

export async function openProductionData(databaseUrl) {
  const { Pool } = await import('pg');
  const parsed = new URL(databaseUrl);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) throw new Error('MARGEN_READ_DATABASE_URL requiere PostgreSQL.');
  parsed.searchParams.delete('options');
  const pool = new Pool({ connectionString: parsed.toString(), max: 3, connectionTimeoutMillis: 5000,
    options: '-c default_transaction_read_only=on -c statement_timeout=8000' });
  pool.on('error', () => console.error('Se interrumpió una conexión de lectura del portal.'));
  const query = async (sql, params) => (await pool.query(sql, params)).rows;
  return { ...productionData(query), close: () => pool.end() };
}

function publicAccount(row) {
  return { id: row.id, nombre: row.nombre || 'Cuenta sin nombre', correo: null, registrada: iso(row.registrada),
    consentimiento: row.consentimiento, estado: row.estado, hasta: iso(row.hasta), ultima: row.ultima ?? null,
    ultimaLectura: row.ultima_lectura ?? null,
    importaciones: row.consentimiento ? number(row.importaciones) : null };
}

function calendar(activeDays, today) {
  const observed = new Set(activeDays);
  const ordered = [...observed].sort();
  let actual = 0;
  for (let day = observed.has(today) ? today : dateOnly(today, -1); observed.has(day); day = dateOnly(day, -1)) actual++;
  let record = 0, run = 0, previous;
  for (const day of ordered) {
    run = previous === dateOnly(day, -1) ? run + 1 : 1;
    record = Math.max(record, run);
    previous = day;
  }
  return { actual, record, ultima: ordered.at(-1) ?? null,
    calendario: Array.from({ length: 91 }, (_, i) => {
      const fecha = dateOnly(today, i - 90);
      return { fecha, activo: observed.has(fecha) };
    }) };
}

export function productionData(query, now = () => new Date()) {
  async function health() {
    const [access] = await query(`SELECT current_setting('transaction_read_only') = 'on' AS read_only,
      bool_and(has_table_privilege(current_user, relation, 'SELECT')) AS can_read,
      bool_or(has_table_privilege(current_user, relation, 'INSERT, UPDATE, DELETE, TRUNCATE')) AS can_write
      FROM unnest(ARRAY['public.margen_schema_migrations','public.margen_accounts','public.analytics_consent',
        'public.analytics_events','public.provider_usage','public.margen_account_tombstones','public.margen_admin_actions']) AS allowed(relation)`);
    if (!access?.read_only || !access.can_read || access.can_write) throw new Error('El rol del portal debe tener acceso exclusivo de lectura.');
    const versions = await query(`SELECT 1 FROM public.margen_schema_migrations WHERE version = '002_account_status'`);
    if (!versions.length) throw new Error('La base no tiene la versión de moderación esperada.');
    await query(`SELECT user_id FROM public.margen_accounts WHERE false`);
  }

  async function users({ q = '', status = '', page = 1, limit = 25 } = {}) {
    const asOf = now();
    const today = dayFormat.format(asOf);
    const term = `%${q.replace(/[!%_]/g, '!$&')}%`;
    const [meta] = await query(`SELECT count(*) AS total,
      count(*) FILTER (WHERE ${accountStatus} = 'activo') AS activo,
      count(*) FILTER (WHERE ${accountStatus} = 'suspendido') AS suspendido,
      count(*) FILTER (WHERE ${accountStatus} = 'bloqueado') AS bloqueado,
      count(*) FILTER (WHERE (coalesce(a.username,'') ILIKE $1 ESCAPE '!' OR a.user_id::text ILIKE $1 ESCAPE '!')
        AND ($2='' OR ${accountStatus}=$2)) AS filtered FROM public.margen_accounts a WHERE ${notDeleted}`, [term, status]);
    const rows = await query(`WITH selected AS (SELECT ${accountColumns}, a.last_seen_at FROM ${accountFrom}
      WHERE ${notDeleted} AND (coalesce(a.username,'') ILIKE $2 ESCAPE '!' OR a.user_id::text ILIKE $2 ESCAPE '!')
      AND ($3='' OR ${accountStatus}=$3) ORDER BY a.last_seen_at DESC, a.user_id LIMIT $4 OFFSET $5)
      SELECT selected.*, CASE WHEN consentimiento THEN (SELECT max(fields->>'localDate') FROM public.analytics_events
        WHERE user_id=selected.id::uuid AND event_type='app_active') END AS ultima,
      CASE WHEN consentimiento THEN (${latestReadingDay('selected.id::uuid', '$7')}) END AS ultima_lectura,
      CASE WHEN consentimiento THEN (SELECT count(DISTINCT fields->>'operationId') FROM public.analytics_events
        WHERE user_id=selected.id::uuid AND event_type='import_finished' AND fields->>'result'='completed'
        AND fields->>'origin'='manual' AND occurred_at >= ($6::date::timestamp AT TIME ZONE 'America/Lima')
        AND occurred_at < $7::timestamptz) END AS importaciones
      FROM selected ORDER BY last_seen_at DESC,id`, [policy, term, status, limit, (page - 1) * limit, dateOnly(today, -29), asOf]);
    return { demo: false, datos: rows.map(publicAccount), pagina: page, limite: limit, total: number(meta.filtered),
      totales: { total: number(meta.total), activo: number(meta.activo), suspendido: number(meta.suspendido), bloqueado: number(meta.bloqueado) } };
  }

  async function statistics(period, { accountId = null, asOf = now(), includeCohorts = accountId === null } = {}) {
    const today = dayFormat.format(asOf);
    const from = dateOnly(today, 1 - period);
    const start = dateOnly(from, -period);
    const end = dateOnly(today, 1);
    const periodOf = day => day >= from;
    const events = `FROM public.analytics_events e JOIN public.analytics_consent c USING (user_id)
      JOIN public.margen_accounts a USING (user_id)
      WHERE ${granted} AND ${notDeleted} AND e.occurred_at >= ($2::date::timestamp AT TIME ZONE 'America/Lima')
      AND e.occurred_at < $3::timestamptz AND ($4::uuid IS NULL OR e.user_id=$4)`;
    const traffic = `FROM public.provider_usage p WHERE p.created_at >= ($1::date::timestamp AT TIME ZONE 'America/Lima')
      AND p.created_at < $2::timestamptz AND ($3::uuid IS NULL OR p.user_id=$3)`;
    const daySQL = `(e.occurred_at AT TIME ZONE 'America/Lima')::date`;
    const field = key => `e.fields->>'${key}'`;
    const [eventRows, [activity], usageRows, rankings, latency, [cohorts]] = await Promise.all([
      query(`SELECT to_char(${daySQL},'YYYY-MM-DD') AS day, e.event_type AS type,
        upper(${field('format')}) AS format, ${field('origin')} AS origin, ${field('result')} AS result,
        count(*) AS total, count(DISTINCT e.user_id) AS users,
        sum((${field('durationSeconds')})::numeric) FILTER (WHERE e.event_type = 'review_completed') AS seconds
        ${events} GROUP BY 1,2,3,4,5`, [policy, start, asOf, accountId]),
      query(activitySQL, [policy, start, from, end, accountId, asOf]),
      query(`SELECT to_char((p.created_at AT TIME ZONE 'America/Lima')::date,'YYYY-MM-DD') AS day, p.action,
        count(*) AS total, count(*) FILTER (WHERE p.outcome='ok') AS correctas, sum(p.latency_ms) AS latency,
        sum(p.total_tokens) FILTER (WHERE p.usage_known) AS tokens,
        count(*) FILTER (WHERE NOT p.usage_known OR p.total_tokens IS NULL) AS unknown,
        count(*) FILTER (WHERE p.user_id IS NULL) AS anonymous
        ${traffic} GROUP BY 1,2`, [start, asOf, accountId]),
      accountId ? [] : query(`SELECT e.user_id::text AS id, coalesce(a.username,'Cuenta sin nombre') AS nombre,
        count(DISTINCT ${field('operationId')}) AS total ${events}
        AND e.event_type='import_finished' AND ${field('origin')}='manual' AND ${field('result')}='completed'
        GROUP BY e.user_id,a.username ORDER BY total DESC,e.user_id LIMIT 10`, [policy, from, asOf, null]),
      query(`SELECT action, percentile_cont(.95) WITHIN GROUP (ORDER BY latency_ms) AS p95
        ${traffic} GROUP BY action`, [from, asOf, accountId]),
      includeCohorts ? query(cohortsSQL, [policy, from, end, asOf]) : []
    ]);
    const sum = (rows, key) => rows.reduce((acc, row) => acc + number(row[key]), 0);
    const current = eventRows.filter(row => periodOf(row.day));
    const usage = usageRows.filter(row => periodOf(row.day));
    const filter = (rows, type) => rows.filter(row => row.type === type);
    const imports = rows => filter(rows, 'import_finished').filter(row => row.origin === 'manual');
    const completedImports = rows => sum(imports(rows).filter(row => row.result === 'completed'), 'total');
    const currentActivity = activity.periods.find(row => row.actual);
    const priorActivity = activity.periods.find(row => !row.actual);
    const dailyReaders = new Map(activity.daily.map(row => [row.day, row.users]));
    const currentTime = activity.breakdown.filter(row => periodOf(row.day));
    const priorTime = activity.breakdown.filter(row => !periodOf(row.day));
    const duration = (rows, type) => sum(filter(rows, type), 'seconds');
    const reading = rows => duration(rows, 'reading_interval');
    const listening = rows => duration(rows, 'listening_interval');
    const prior = eventRows.filter(row => !periodOf(row.day));
    const priorUsage = usageRows.filter(row => !periodOf(row.day));
    const reviews = filter(current, 'review_completed');
    const completed = sum(reviews, 'total');
    const readingDays = [...dailyReaders.keys()].filter(periodOf).sort();
    return { demo: false, desde: from, hasta: today, usuariosActivos: number(currentActivity?.users), eventos: sum(current, 'total'),
      diasLectura: readingDays.length, ultimaLectura: readingDays.at(-1) ?? null,
      tokensInformados: sum(usage, 'tokens'), importaciones: completedImports(current),
      sesionesLectura: number(currentActivity?.reading), sesionesEscucha: number(currentActivity?.listening),
      anterior: { usuariosActivos: number(priorActivity?.users), eventos: sum(prior, 'total'), tokensInformados: sum(priorUsage, 'tokens'),
        importaciones: completedImports(prior), lectura: reading(priorTime), escucha: listening(priorTime),
        sesionesLectura: number(priorActivity?.reading), sesionesEscucha: number(priorActivity?.listening),
        repasos: sum(filter(prior, 'review_completed'), 'total'), solicitudes: sum(priorUsage, 'total') },
      actividad: Array.from({ length: period }, (_, i) => {
        const fecha = dateOnly(from, i);
        const ofDay = current.filter(row => row.day === fecha);
        const time = currentTime.filter(row => row.day === fecha);
        const traffic = usage.filter(row => row.day === fecha);
        return { fecha, usuarios: number(dailyReaders.get(fecha)), aperturas: sum(filter(ofDay, 'app_active'), 'users'),
          eventos: sum(ofDay, 'total'), tokens: sum(traffic, 'tokens'), solicitudes: sum(traffic, 'total'),
          lectura: reading(time), escucha: listening(time),
          importaciones: completedImports(ofDay), repasos: sum(filter(ofDay, 'review_completed'), 'total') };
      }),
      ejemplos: sum(filter(current, 'import_finished').filter(row => row.origin === 'bundled_example' && row.result === 'completed'), 'total'),
      formatos: formatCodes.map(formato => {
        const importRows = imports(current).filter(row => row.format === formato);
        const result = status => sum(importRows.filter(row => row.result === status), 'total');
        const time = currentTime.filter(row => row.format === formato);
        return { formato, completas: result('completed'), fallidas: result('failed'), canceladas: result('cancelled'),
          lectura: reading(time), escucha: listening(time) };
      }), lectura: reading(currentTime), escucha: listening(currentTime),
      voces: ['native', 'deepgram'].map(motor => ({ motor, segundos: listening(currentTime.filter(row => row.voice === motor)) })),
      adopcion: Object.fromEntries(adoptionFeatures.map(feature => [feature, number(activity.adoption[feature])])),
      cohortes: cohorts ? {
        primeraLectura: cohorts.primera_lectura, segundaSemana: cohorts.segunda_semana,
        documentosRetomados: cohorts.documentos_retomados, finalizacionRepaso: cohorts.finalizacion_repaso,
        conversion: formatCodes.map(formato => ({ formato, ...(cohorts.conversion[formato] ?? { base: 0, total: 0 }) }))
      } : null,
      repasos: { iniciados: sum(filter(current, 'review_started'), 'total'), completados: completed,
        duracionMedia: completed ? Math.round(sum(reviews, 'seconds') / completed) : null },
      solicitudes: providerActions.map(accion => {
        const rows = usage.filter(row => row.action === accion);
        const total = sum(rows, 'total');
        const sinMedicion = sum(rows, 'unknown');
        return { accion, total, correctas: sum(rows, 'correctas'), latenciaMedia: total ? Math.round(sum(rows, 'latency') / total) : null,
          p95: total ? Math.round(number(latency.find(row => row.action === accion)?.p95)) : null,
          tokens: total > sinMedicion ? sum(rows, 'tokens') : null, sinMedicion };
      }), sinCuenta: sum(usage, 'anonymous'), importadores: rankings.map(row => ({ ...row, total: number(row.total) })) };
  }

  async function getUser(id, asOf = now()) {
    const [row] = await query(`SELECT ${accountColumns},
      CASE WHEN ${granted} THEN (${latestReadingDay('a.user_id', '$3')}) END AS ultima_lectura
      FROM ${accountFrom} WHERE ${notDeleted} AND a.user_id=$2`, [policy, id, asOf]);
    return row ? publicAccount(row) : null;
  }

  async function profile(id) {
    const asOf = now();
    const account = await getUser(id, asOf);
    if (!account) return null;
    const today = dayFormat.format(asOf);
    const history = query(`SELECT action,reason,created_at,outcome FROM public.margen_admin_actions
      WHERE target_user_id=$1 ORDER BY created_at DESC,id DESC LIMIT 30`, [id]);
    const [rows, activity, days] = await Promise.all([history, account.consentimiento ? statistics(30, { accountId: id, asOf }) : null,
      account.consentimiento ? query(`SELECT DISTINCT fields->>'localDate' AS day FROM public.analytics_events
        WHERE user_id=$1 AND event_type='app_active' AND fields->>'localDate'<=$2`, [id, today]) : []]);
    return { ...account, demo: false, actividad: activity, rachaDetalle: activity ? calendar(days.map(row => row.day), today) : null,
      historial: rows.map(row => ({ accion: row.action, motivo: row.reason, fecha: iso(row.created_at), resultado: row.outcome })) };
  }

  async function overview() {
    const events = await query(`SELECT e.event_type AS tipo, e.occurred_at AS fecha FROM public.analytics_events e
      JOIN public.analytics_consent c USING (user_id) JOIN public.margen_accounts a USING (user_id)
      WHERE ${granted} AND ${notDeleted} ORDER BY e.occurred_at DESC LIMIT 6`, [policy]);
    return { demo: false, actividad: events.map(row => ({ tipo: row.tipo, fecha: iso(row.fecha) })) };
  }

  return { health, users, statistics, getUser, profile, overview };
}
