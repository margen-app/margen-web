import { portalAuth, uuidPattern } from './portal-auth.mjs';

export function createProductionAPI(data, config, { send, fail, bodyOf, fetchImpl = fetch }) {
  const auth = portalAuth(config, { fail, fetchImpl });

  async function moderate(user, id, body) {
    if (config.adminIds.has(id)) fail(403, 'Las cuentas de administración se gestionan fuera de este panel.');
    const account = await data.getUser(id);
    if (!account) fail(404, 'La cuenta no está disponible en el registro de Margen.');
    const { estado, motivo, dias, observado } = body;
    if (!['activo', 'suspendido', 'bloqueado'].includes(estado) || observado !== account.estado) fail(409, 'El estado cambió. Vuelve a abrir el perfil.');
    if (estado === account.estado) fail(409, 'La cuenta ya tiene ese estado.');
    if (estado === 'suspendido' && ![1, 7, 30].includes(dias)) fail(422, 'Elige una duración de 1, 7 o 30 días.');
    const reason = typeof motivo === 'string' ? motivo.trim() : '';
    if (estado !== 'activo' && ([...reason].length < 3 || [...reason].length > 200)) fail(422, 'Indica un motivo de 3 a 200 caracteres.');
    const action = estado === 'activo' ? 'unban' : 'ban';
    const input = { actor: user.id };
    if (action === 'ban') input.reason = reason;
    if (estado === 'suspendido') input.until = new Date(Date.now() + dias * 86_400_000).toISOString();
    let response;
    try {
      response = await fetchImpl(`${config.nativeOrigin}/v1/admin/accounts/${id}/${action}`, { method: 'POST', redirect: 'error',
        headers: { Authorization: `Bearer ${config.adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(input), signal: AbortSignal.timeout(9000) });
    } catch { fail(503, 'No se pudo confirmar la operación. Recarga el perfil antes de repetirla.'); }
    if (response.status === 409) fail(409, 'El estado de la cuenta cambió. Recarga el perfil.');
    if (!response.ok) fail(503, 'El backend de moderación no está disponible.');
    const result = await response.json();
    if (result.account?.userId !== id) fail(502, 'El backend no confirmó la cuenta. Recarga el perfil.');
    const updated = await data.profile(id);
    if (!updated) fail(409, 'La cuenta ya no está disponible.');
    return { ...updated, aviso: result.supabase?.error ? 'Margen respondió, pero Supabase no confirmó el cambio de acceso.' : null };
  }

  return async function productionAPI(req, res, url) {
    const path = url.pathname;
    const method = req.method;
    if (path === '/api/v1/salud' && method === 'GET') {
      try { await data.health(); } catch { fail(503, 'La base de lectura no está disponible.'); }
      return send(res, 200, { estado: 'disponible' });
    }
    if (method !== 'GET') auth.sameOrigin(req);
    if (path === '/api/v1/sesion' && method === 'GET') return send(res, 200, { modo: 'produccion', usuario: await auth.session(req) });
    if (path === '/api/v1/sesion' && method === 'POST') {
      const session = await auth.login(await bodyOf(req));
      return send(res, 200, { modo: 'produccion', usuario: session.user }, { 'Set-Cookie': session.cookie });
    }
    if (path === '/api/v1/sesion' && method === 'DELETE') {
      return send(res, 200, { modo: 'produccion', usuario: null }, { 'Set-Cookie': await auth.logout(req) });
    }
    const user = await auth.session(req);
    if (!user) fail(401, 'Inicia sesión con una cuenta administradora.');
    if (path === '/api/v1/resumen' && method === 'GET') return send(res, 200, { datos: await data.overview() });
    if (path === '/api/v1/estadisticas' && method === 'GET') {
      const period = Number(url.searchParams.get('dias') ?? 30);
      if (![7, 30, 90].includes(period)) fail(422, 'Selecciona un período de 7, 30 o 90 días.');
      return send(res, 200, { datos: await data.statistics(period, { includeCohorts: url.searchParams.get('vista') !== 'resumen' }) });
    }
    if (path === '/api/v1/usuarios' && method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
      const status = url.searchParams.get('estado') || '';
      if (!['', 'activo', 'suspendido', 'bloqueado'].includes(status)) fail(422, 'Selecciona un estado válido.');
      const page = Math.max(1, Math.min(10000, Number.parseInt(url.searchParams.get('pagina'), 10) || 1));
      return send(res, 200, await data.users({ q, status, page }));
    }
    const single = /^\/api\/v1\/usuarios\/([a-f0-9-]+)(\/moderacion)?$/i.exec(path);
    if (single && uuidPattern.test(single[1])) {
      const id = single[1].toLowerCase();
      if (single[2] && method === 'POST') return send(res, 200, { datos: await moderate(user, id, await bodyOf(req)) });
      if (!single[2] && method === 'GET') {
        const profile = await data.profile(id);
        if (!profile) fail(404, 'La cuenta no está disponible en el registro de Margen.');
        return send(res, 200, { datos: profile, protegida: config.adminIds.has(id) });
      }
      fail(405, 'Método no disponible.');
    }
    fail(404, 'Este recurso no está disponible en producción.');
  };
}
