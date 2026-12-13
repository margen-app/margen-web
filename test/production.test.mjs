import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { send, fail, bodyOf } from '../api.mjs';
import { productionConfig } from '../portal-auth.mjs';
import { createProductionAPI } from '../production-api.mjs';

const admin = '10000000-0000-4000-8000-000000000001';
const reader = '10000000-0000-4000-8000-000000000002';
const origin = 'https://panel.example';
const env = {
  SUPABASE_URL: 'https://auth.example', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  MARGEN_PUBLIC_ORIGIN: origin, MARGEN_NATIVE_API_URL: 'https://backend.example',
  MARGEN_NATIVE_ADMIN_TOKEN: 'margen-admin-test-secret-with-32-characters',
  MARGEN_READ_DATABASE_URL: 'postgresql://localhost/example', MARGEN_PORTAL_ADMIN_IDS: admin
};

test('Producción exige orígenes HTTPS, clave publicable y un administrador autorizado', () => {
  assert.throws(() => productionConfig({ ...env, MARGEN_PORTAL_ADMIN_IDS: '' }), /UUID/);
  assert.throws(() => productionConfig({ ...env, SUPABASE_URL: 'http://auth.example' }), /HTTPS/);
  assert.throws(() => productionConfig({ ...env, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test' }), /publicable/);
  assert.throws(() => productionConfig({ ...env, MARGEN_READ_DATABASE_URL: undefined }), /MARGEN_READ_DATABASE_URL/);
});

test('Sesiones, acceso a datos y moderación mediante el backend existente', async () => {
  const config = productionConfig(env);
  const access = 'access.token_for_test_admin';
  const other = 'access.token_for_test_reader';
  const calls = [];
  let state = 'activo';
  const data = {
    overview: async () => ({ demo: false, actividad: [] }),
    statistics: async (period, { includeCohorts }) => ({ period, cohortes: includeCohorts ? {} : null }),
    profile: async id => ({ id, estado: state, demo: false, historial: [] }),
    getUser: async id => id === reader ? { id, estado: state } : null
  };
  const run = createProductionAPI(data, config, { send, fail, bodyOf, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    const path = new URL(url).pathname;
    if (path.endsWith('/token')) return Response.json({ access_token: JSON.parse(options.body).email === 'admin@example.com' ? access : other, expires_in: 3600, refresh_token: 'never_return' });
    if (path.endsWith('/user')) return Response.json({ id: options.headers.Authorization.endsWith(access) ? admin : reader, email_confirmed_at: '2026-12-10T00:00:00Z' });
    if (path.endsWith('/ban')) {
      const { until } = JSON.parse(options.body);
      state = until ? 'suspendido' : 'bloqueado';
      const supabase = until ? { banned: false, error: 'auth_unavailable' } : { banned: true };
      return Response.json({ account: { userId: reader }, supabase });
    }
    if (path.endsWith('/unban')) {
      state = 'activo';
      return Response.json({ account: { userId: reader }, supabase: { banned: false } });
    }
    if (path.endsWith('/logout')) return new Response(null, { status: 204 });
    throw Error('Upstream no esperado');
  } });

  async function call(path, { method = 'GET', body = {}, cookie, from = origin } = {}) {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    req.method = method;
    req.headers = { origin: from, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) };
    const output = { headers: {}, value: null };
    const res = { writeHead(status, headers) { Object.assign(output, { status, headers }); return res; }, end(raw) { output.value = JSON.parse(raw); } };
    try { await run(req, res, new URL(path, origin)); } catch (error) { output.status = error.status; output.value = error.message; }
    return output;
  }

  assert.equal((await call('/api/v1/resumen')).status, 401);
  assert.equal((await call('/api/v1/estadisticas')).status, 401);
  assert.equal((await call('/api/v1/sesion', { method: 'POST', from: 'https://otro.example' })).status, 403);
  assert.equal(calls.length, 0);
  const rejected = await call('/api/v1/sesion', { method: 'POST', body: { correo: 'lector@example.com', clave: 'solo-prueba' } });
  assert.equal(rejected.status, 403);
  const session = await call('/api/v1/sesion', { method: 'POST', body: { correo: 'admin@example.com', clave: 'solo-prueba' } });
  assert.equal(session.status, 200);
  assert.deepEqual(session.value, { modo: 'produccion', usuario: { id: admin } });
  assert.match(session.headers['Set-Cookie'], /Secure; HttpOnly; SameSite=Strict/);
  assert.equal(session.headers['Cache-Control'], 'no-store');
  const cookie = session.headers['Set-Cookie'].split(';')[0];
  assert.equal((await call('/api/v1/resumen', { cookie })).status, 200);
  assert.deepEqual((await call('/api/v1/estadisticas?dias=90', { cookie })).value.datos, { period: 90, cohortes: {} });
  assert.deepEqual((await call('/api/v1/estadisticas?dias=7&vista=resumen', { cookie })).value.datos, { period: 7, cohortes: null });
  assert.equal((await call('/api/v1/documentos', { cookie })).status, 404);
  assert.equal((await call('/api/v1/usuarios/' + admin + '/moderacion', { method: 'POST', cookie })).status, 403);
  const path = '/api/v1/usuarios/' + reader + '/moderacion';
  const body = { estado: 'suspendido', dias: 7, visto: 'dato descartado', motivo: 'Motivo de prueba', observado: 'activo', actor: 'alterado' };
  const done = await call(path, { method: 'POST', cookie, body });
  assert.equal(done.status, 200);
  assert.equal(done.value.datos.estado, 'suspendido');
  assert.match(done.value.datos.aviso, /Supabase no confirmó/);
  const upstream = calls.find(call => call.url.endsWith('/ban'));
  assert.equal(upstream.options.headers.Authorization, `Bearer ${env.MARGEN_NATIVE_ADMIN_TOKEN}`);
  assert.equal(upstream.options.redirect, 'error');
  const payload = JSON.parse(upstream.options.body);
  assert.deepEqual(Object.keys(payload).sort(), ['actor', 'reason', 'until']);
  assert.equal(payload.actor, admin);
  assert.ok(Math.abs(Date.parse(payload.until) - (Date.now() + 7 * 86_400_000)) < 5000);
  assert.equal((await call(path, { method: 'POST', cookie, body })).status, 409);

  const indefinite = await call(path, { method: 'POST', cookie, body: {
    estado: 'bloqueado', motivo: 'Bloqueo de prueba', observado: 'suspendido'
  } });
  assert.equal(indefinite.status, 200);
  assert.equal(indefinite.value.datos.estado, 'bloqueado');
  assert.equal(indefinite.value.datos.aviso, null);
  const permanentBan = calls.filter(call => call.url.endsWith('/ban')).at(-1);
  assert.deepEqual(JSON.parse(permanentBan.options.body), { actor: admin, reason: 'Bloqueo de prueba' });

  const restored = await call(path, { method: 'POST', cookie, body: { estado: 'activo', observado: 'bloqueado' } });
  assert.equal(restored.status, 200);
  assert.equal(restored.value.datos.estado, 'activo');
  assert.equal(restored.value.datos.aviso, null);
  assert.deepEqual(JSON.parse(calls.find(call => call.url.endsWith('/unban')).options.body), { actor: admin });
  assert.match((await call('/api/v1/sesion', { method: 'DELETE', cookie })).headers['Set-Cookie'], /Max-Age=0/);
});
