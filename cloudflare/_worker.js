const portalOrigin = 'https://margen-portal.pages.dev';

function errorResponse(status, mensaje) {
  return Response.json({ error: { mensaje } }, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

function railwayOrigin(value) {
  if (typeof value !== 'string') return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (!/^https:\/\/[a-z0-9-]+\.up\.railway\.app\/?$/.test(value)) return null;
  return url;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (url.origin !== portalOrigin) return errorResponse(403, 'Abre el portal desde su URL oficial.');
    if (!url.pathname.startsWith('/api/v1/')) return errorResponse(404, 'Este recurso no está disponible.');
    if (!['GET', 'POST', 'DELETE'].includes(request.method)) return errorResponse(405, 'Método no disponible.');

    const upstream = railwayOrigin(env.MARGEN_RAILWAY_ORIGIN);
    const unavailable = 'El servicio de datos no está disponible. Intenta nuevamente.';
    if (!upstream) return errorResponse(503, unavailable);
    upstream.pathname = url.pathname;
    upstream.search = url.search;

    const headers = new Headers();
    for (const name of ['Accept', 'Content-Type', 'Cookie', 'Origin']) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name));
    }

    let response;
    try {
      const forwarded = new Request(new Request(upstream, request), { headers, redirect: 'manual', cache: 'no-store' });
      response = await fetch(forwarded);
    } catch {
      return errorResponse(503, unavailable);
    }
    if (response.status >= 500 || response.redirected || !response.headers.get('Content-Type')?.startsWith('application/json')) {
      return errorResponse(503, unavailable);
    }

    const responseHeaders = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    for (const name of ['Content-Type', 'Set-Cookie', 'Retry-After']) {
      if (response.headers.has(name)) responseHeaders.set(name, response.headers.get(name));
    }
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  },
};
