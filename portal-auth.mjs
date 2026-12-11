export const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const cookieName = '__Host-margen-admin';
const tokenPattern = /^[A-Za-z0-9_.-]{20,3500}$/;

function httpsOrigin(value, name) {
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error(`Configura ${name} con una URL HTTPS.`); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error(`Configura ${name} con un origen HTTPS sin ruta.`);
  }
  return parsed.origin;
}

export function productionConfig(env) {
  const adminIds = new Set((env.MARGEN_PORTAL_ADMIN_IDS ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean));
  if (!adminIds.size || [...adminIds].some(id => !uuidPattern.test(id))) throw new Error('Configura los UUID autorizados en MARGEN_PORTAL_ADMIN_IDS.');
  const supabase = httpsOrigin(env.SUPABASE_URL, 'SUPABASE_URL');
  const publicOrigin = httpsOrigin(env.MARGEN_PUBLIC_ORIGIN || (env.RAILWAY_PUBLIC_DOMAIN && `https://${env.RAILWAY_PUBLIC_DOMAIN}`), 'MARGEN_PUBLIC_ORIGIN');
  const nativeOrigin = httpsOrigin(env.MARGEN_NATIVE_API_URL, 'MARGEN_NATIVE_API_URL');
  const authKey = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!authKey || authKey.startsWith('sb_secret_')) throw new Error('Configura la clave publicable de Supabase.');
  if (!authKey.startsWith('sb_publishable_')) {
    let role;
    try { role = JSON.parse(Buffer.from(authKey.split('.')[1], 'base64url').toString()).role; } catch {}
    if (role !== 'anon') throw new Error('SUPABASE_PUBLISHABLE_KEY debe ser una clave publicable o anon.');
  }
  const adminToken = env.MARGEN_NATIVE_ADMIN_TOKEN?.trim();
  if (!adminToken || adminToken.length < 32) throw new Error('Configura MARGEN_NATIVE_ADMIN_TOKEN con el secreto del backend.');
  if (!env.MARGEN_READ_DATABASE_URL) throw new Error('Configura MARGEN_READ_DATABASE_URL con el acceso PostgreSQL de lectura.');
  return { supabase, publicOrigin, nativeOrigin, authKey, adminToken, adminIds, databaseUrl: env.MARGEN_READ_DATABASE_URL };
}

export function portalAuth(config, { fail, fetchImpl = fetch }) {
  let windowStart = Date.now();
  let attempts = 0;

  function sameOrigin(req) {
    if (req.headers.origin !== config.publicOrigin) fail(403, 'Abre el portal desde su URL oficial.');
  }

  function currentToken(req) {
    const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`));
    const value = cookie?.slice(cookieName.length + 1);
    return tokenPattern.test(value ?? '') ? value : null;
  }

  function cookie(value, seconds) {
    return `${cookieName}=${value}; Max-Age=${seconds}; Path=/; Secure; HttpOnly; SameSite=Strict`;
  }

  async function request(path, { method = 'GET', body, token } = {}) {
    try {
      return await fetchImpl(config.supabase + '/auth/v1/' + path, { method, redirect: 'error',
        headers: { apikey: config.authKey, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(6500) });
    } catch { fail(503, 'El servicio de acceso no está disponible. Intenta nuevamente.'); }
  }

  async function identity(token) {
    if (!token) return null;
    const response = await request('user', { token });
    if ([400, 401, 403].includes(response.status)) return null;
    if (!response.ok) fail(503, 'El servicio de acceso no está disponible.');
    const user = await response.json();
    const id = typeof user.id === 'string' ? user.id.toLowerCase() : '';
    if (!config.adminIds.has(id) || user.is_anonymous || !user.email_confirmed_at ||
        (user.banned_until && Date.parse(user.banned_until) > Date.now())) return null;
    return { id };
  }

  async function login(body) {
    if (Date.now() - windowStart >= 60_000) { windowStart = Date.now(); attempts = 0; }
    if (++attempts > 30) fail(429, 'Demasiados intentos. Vuelve a intentarlo en un minuto.');
    if (typeof body.correo !== 'string' || body.correo.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(body.correo.trim()) ||
        typeof body.clave !== 'string' || !body.clave || body.clave.length > 1024) fail(422, 'Ingresa un correo y una contraseña válidos.');
    const response = await request('token?grant_type=password', { method: 'POST', body: { email: body.correo.trim(), password: body.clave } });
    if (response.status === 429) fail(429, 'Demasiados intentos. Vuelve a intentarlo más tarde.');
    if ([400, 401, 403, 422].includes(response.status)) fail(401, 'El correo o la contraseña no son válidos para este portal.');
    if (!response.ok) fail(503, 'El servicio de acceso no está disponible.');
    const session = await response.json();
    const seconds = Math.min(3600, Number(session.expires_in));
    if (typeof session.access_token !== 'string' || !tokenPattern.test(session.access_token) || !Number.isSafeInteger(seconds) || seconds <= 0) fail(503, 'No se pudo iniciar la sesión.');
    const user = await identity(session.access_token);
    if (!user) fail(403, 'Esta cuenta no tiene acceso al panel de administración.');
    return { user, cookie: cookie(session.access_token, seconds) };
  }

  async function logout(req) {
    const token = currentToken(req);
    if (token) {
      try { await request('logout?scope=local', { method: 'POST', token }); } catch {}
    }
    return cookie('', 0);
  }

  return { sameOrigin, login, session: req => identity(currentToken(req)), logout };
}
