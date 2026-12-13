import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pool } from 'pg';
import { cohortsSQL } from '../activity-statistics.mjs';
import { productionData } from '../production-data.mjs';

const connectionString = process.env.MARGEN_TEST_DATABASE_URL;
const migrations = process.env.MARGEN_APP_MIGRATIONS ?? '../margen/backend/migrations';
const cutoff = new Date('2026-12-30T17:00:00Z');
const policy = '2026-12-09';

test('Estadísticas de producción sobre el esquema nativo de Margen', {
  skip: !connectionString && 'Define MARGEN_TEST_DATABASE_URL para ejecutar la prueba PostgreSQL.'
}, async () => {
  const db = new Pool({ connectionString, max: 1, idleTimeoutMillis: 0 });
  const schema = 'margen_stats_' + randomUUID().replaceAll('-', '');
  try {
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.query(`SET search_path TO ${schema}`);
    const migrate = async file => db.query(await readFile(resolve(migrations, file), 'utf8'));
    await migrate('001_analytics.sql');
    await migrate('002_account_status.sql');

    const query = async (sql, params) => (await db.query(sql.replaceAll('public.', schema + '.'), params)).rows;
    const data = productionData(query, () => cutoff);
    assert.deepEqual((await data.statistics(30)).cohortes.primeraLectura, { base: 0, total: 0 });
    await migrate('003_activity_statistics.sql');

    const account = async (name, firstGrant, granted = true) => {
      const id = randomUUID();
      await db.query('INSERT INTO margen_accounts(user_id, username) VALUES ($1, $2)', [id, name]);
      await db.query(`INSERT INTO analytics_consent(user_id, granted, policy_version, first_grant_observed_at)
        VALUES ($1, $2, $3, $4)`, [id, granted, policy, firstGrant]);
      return id;
    };
    const a = await account('Ana', '2026-12-01T05:00:00Z');
    const b = await account('Bruno', '2026-12-02T11:00:00Z');
    const c = await account('Carla', null);
    const revoked = await account('Diego', '2026-12-01T06:00:00Z', false);
    const removed = await account('Elena', '2026-12-01T06:00:00Z');
    const recent = await account('Fabiola', '2026-12-27T12:00:00Z');
    const late = await account('Gabriel', '2026-12-01T12:00:00Z');
    const legacy = await account('Hugo', null);
    await db.query('INSERT INTO margen_account_tombstones(user_id) VALUES ($1)', [removed]);

    const event = (user, type, at, fields) => db.query(
      'INSERT INTO analytics_events(user_id, client_event_id, event_type, occurred_at, fields) VALUES ($1, $2, $3, $4, $5)',
      [user, randomUUID(), type, at, fields]);
    const interval = (user, startedAt, duration, { sessionId = randomUUID(), ...details } = {}) => event(user,
      details.voiceEngine ? 'listening_interval' : 'reading_interval', startedAt, {
        sessionId, format: 'txt', startedAt,
        endedAt: new Date(Date.parse(startedAt) + duration * 1000).toISOString(),
        seconds: duration, ...details
      });
    const opened = (user, day) => event(user, 'app_active', day + 'T13:00:00Z', { localDate: day, timeZone: 'America/Lima' });
    const help = (user, at) => event(user, 'help_shown', at, { action: 'pista' });
    const imported = (user, at, fields) => event(user, 'import_finished', at, {
      operationId: randomUUID(), origin: 'manual', result: 'completed', ...fields
    });
    const review = (user, type, at, attemptId) => event(user, type, at, { attemptId, questionCount: 3,
      ...(type === 'review_completed' ? { durationSeconds: 60 } : {}) });
    const shared = 'a'.repeat(64);
    const unread = 'b'.repeat(64);
    const completed = 'c'.repeat(64);
    const unmatched = 'd'.repeat(64);
    const outOfOrder = 'e'.repeat(64);
    const session = randomUUID();

    await interval(a, '2026-12-01T04:59:30Z', 60, { documentId: shared, sessionId: session });
    await interval(a, '2026-12-01T15:00:00Z', 60, { documentId: shared, sessionId: session });
    await interval(a, '2026-12-01T15:00:00Z', 30, { voiceEngine: 'native', documentId: shared });
    await interval(a, '2026-12-01T16:00:00Z', 10, { voiceEngine: 'native' });
    await interval(b, '2026-12-02T14:00:00Z', 60, { documentId: shared, voiceEngine: 'deepgram', format: 'epub' });
    await interval(b, '2026-12-09T14:00:00Z', 60, { documentId: shared, voiceEngine: 'deepgram', format: 'epub' });
    await interval(c, '2026-12-01T16:00:00Z', 0);
    await interval(revoked, '2026-12-01T15:00:00Z', 60);
    await interval(removed, '2026-12-01T15:00:00Z', 60);
    await interval(recent, '2026-12-27T14:00:00Z', 60, { documentId: shared });
    await interval(late, '2026-12-08T12:00:00Z', 60, { documentId: unread });
    await interval(late, '2026-12-22T12:00:00Z', 60, { documentId: unread });
    await interval(legacy, '2026-12-05T04:59:00Z', 60, { sessionId: session });
    await opened(a, '2026-12-04');
    await opened(c, '2026-12-01');
    await help(a, '2026-12-01T16:00:00Z');
    await help(a, '2026-12-01T16:01:00Z');
    await help(c, '2026-12-01T16:00:00Z');
    await imported(a, '2026-12-01T16:30:00Z', { format: 'txt', documentId: shared });
    await imported(b, '2026-12-02T13:00:00Z', { format: 'epub', origin: 'bundled_example', documentId: shared });
    await imported(b, '2026-12-02T14:00:00Z', { format: 'txt', documentId: unread });
    await imported(a, '2026-12-07T14:00:00Z', { format: 'pdf' });
    await review(a, 'review_started', '2026-12-01T16:00:00Z', completed);
    await review(a, 'review_completed', '2026-12-10T16:00:00Z', completed);
    await review(a, 'review_started', '2026-12-01T17:00:00Z', unmatched);
    await review(c, 'review_completed', '2026-12-03T17:00:00Z', unmatched);
    await review(b, 'review_started', '2026-12-02T17:00:00Z', outOfOrder);
    await review(b, 'review_completed', '2026-12-01T17:00:00Z', outOfOrder);
    await review(c, 'review_started', '2026-12-01T17:00:00Z');
    await db.query(`INSERT INTO provider_usage(attempt_id, action, provider, model, outcome, latency_ms, total_tokens, usage_known, created_at)
      VALUES ($1, 'pista', 'test', 'test', 'ok', 100, 25, true, '2026-12-01T15:00:00Z')`, [randomUUID()]);

    const stats = await data.statistics(30);
    assert.equal(stats.usuariosActivos, 5);
    assert.equal(stats.anterior.usuariosActivos, 1);
    assert.equal(stats.anterior.lectura, 30);
    assert.equal(stats.anterior.sesionesLectura, 1);
    assert.equal(stats.sesionesLectura, 5);
    assert.equal(stats.lectura, 330);
    assert.equal(stats.escucha, 160);
    assert.equal(stats.diasLectura, 7);
    assert.equal(stats.ultimaLectura, '2026-12-27');
    assert.deepEqual(stats.actividad.slice(0, 5).map(day => [day.usuarios, day.aperturas, day.lectura, day.escucha]),
      [[1, 1, 90, 40], [1, 0, 0, 60], [0, 0, 0, 0], [1, 1, 60, 0], [0, 0, 0, 0]]);
    assert.equal(stats.adopcion.pista, 1);
    assert.equal(stats.adopcion.native, 1);
    assert.equal(stats.adopcion.deepgram, 1);
    assert.equal(stats.adopcion.review_started, 2);
    assert.equal(stats.adopcion.review_completed, 2);
    assert.equal(stats.repasos.completados, 3);
    assert.equal(stats.tokensInformados, 25);
    assert.equal(stats.sinCuenta, 1);
    assert.deepEqual(stats.cohortes, {
      primeraLectura: { base: 3, total: 2 },
      segundaSemana: { base: 3, total: 1 },
      documentosRetomados: { base: 3, total: 1 },
      finalizacionRepaso: { base: 3, total: 1 },
      conversion: [{ formato: 'TXT', base: 2, total: 1 }, { formato: 'EPUB', base: 1, total: 1 }, { formato: 'PDF', base: 0, total: 0 }]
    });
    const [narrow] = await query(cohortsSQL, [policy, '2026-12-01', '2026-12-02', cutoff]);
    assert.deepEqual(narrow.finalizacion_repaso, { base: 2, total: 1 });

    const profile = await data.profile(a);
    assert.equal(profile.actividad.diasLectura, 1);
    assert.equal(profile.ultimaLectura, '2026-12-01');
    assert.equal(profile.rachaDetalle.ultima, '2026-12-04');
    assert.equal((await data.profile(revoked)).actividad, null);
    assert.equal(await data.profile(removed), null);
    const accounts = await data.users();
    assert.equal(accounts.datos.find(row => row.id === a).ultimaLectura, '2026-12-01');
    assert.equal(accounts.datos.find(row => row.id === c).ultimaLectura, null);
    assert.equal((await data.statistics(7, { includeCohorts: false })).cohortes, null);
  } finally {
    try { await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); }
    finally { await db.end(); }
  }
});
