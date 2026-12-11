import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const email = 'demo@margen.local';
const sessionName = 'margen-demo-session';
const lifetime = 2 * 60 * 60;
const localHosts = ['localhost', '127.0.0.1', '[::1]'];
const digest = value => createHash('sha256').update(value).digest();
const safeEqual = (actual, expected) => typeof actual === 'string' && timingSafeEqual(digest(actual), digest(expected));

export function demoSecretPath(env, purpose) {
  const directory = env.MARGEN_DB && env.MARGEN_DB !== ':memory:' ? dirname(resolve(env.MARGEN_DB)) : fileURLToPath(new URL('./.data/', import.meta.url));
  return join(directory, purpose === 'android' ? 'clave-android.txt' : 'clave-local.txt');
}

async function localSecret(env, purpose) {
  const value = randomBytes(24).toString('base64url');
  if (env.MARGEN_DB === ':memory:') return value;
  const path = demoSecretPath(env, purpose);
  await mkdir(dirname(path), { recursive: true });
  try { await writeFile(path, value + '\n', { flag: 'wx', mode: 0o600 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const stored = (await readFile(path, 'utf8')).trim();
  if (!/^[A-Za-z0-9_-]{32}$/.test(stored)) throw new Error('La clave local del portal no tiene el formato esperado.');
  return stored;
}

export async function createDemoAccess(env, host) {
  const hosted = !localHosts.includes(host) && host !== '::1';
  const admin = env.MARGEN_ADMIN_TOKEN || await localSecret(env, 'portal');
  const mobile = env.MARGEN_MOBILE_TOKEN || await localSecret(env, 'android');
  const configuredOrigin = env.MARGEN_DEMO_ORIGIN || env.RENDER_EXTERNAL_URL;
  if (hosted && (!configuredOrigin || new URL(configuredOrigin).protocol !== 'https:')) throw new Error('Configura MARGEN_DEMO_ORIGIN con el origen HTTPS del portal.');
  const publicOrigin = hosted ? new URL(configuredOrigin).origin : null;
  const sessions = new Map();
  let lastWindow = 0;
  let attempts = 0;

  function cookie(value, seconds) {
    return `${sessionName}=${value}; Max-Age=${seconds}; Path=/; HttpOnly; SameSite=Strict${hosted ? '; Secure' : ''}`;
  }

  function sessionToken(req) {
    return req.headers.cookie?.match(/(?:^|;\s*)margen-demo-session=([A-Za-z0-9_-]{43})(?=;|$)/)?.[1];
  }

  function session(req) {
    const id = sessionToken(req);
    const expiry = sessions.get(id);
    if (expiry > Date.now()) return { id: 'operador-local' };
    if (expiry) sessions.delete(id);
    return null;
  }

  function sameOrigin(req) {
    try {
      const local = new URL(`http://${req.headers.host}`);
      return req.headers.origin === publicOrigin || !hosted && localHosts.includes(local.hostname) && req.headers.origin === local.origin;
    } catch { return false; }
  }

  function login(body) {
    const now = Date.now();
    if (now - lastWindow >= 60_000) { lastWindow = now; attempts = 0; }
    if (++attempts > 15) return { status: 429, message: 'Demasiados intentos. Vuelve a intentarlo en un minuto.' };
    if (typeof body.clave !== 'string' || body.clave.length > 1024 || typeof body.correo !== 'string' || body.correo.trim().toLowerCase() !== email || !safeEqual(body.clave, admin)) {
      return { status: 401, message: 'El correo o la contraseña de demostración no coinciden.' };
    }
    for (const [token, expiry] of sessions) if (expiry <= now) sessions.delete(token);
    if (sessions.size >= 40) sessions.delete(sessions.keys().next().value);
    const token = randomBytes(32).toString('base64url');
    sessions.set(token, now + lifetime * 1000);
    return { status: 200, user: { id: 'operador-local' }, cookie: cookie(token, lifetime) };
  }

  return { session, login, sameOrigin,
    logout(req) { sessions.delete(sessionToken(req)); return cookie('', 0); },
    adminBearer(header) { return Boolean(env.MARGEN_ADMIN_TOKEN && header?.startsWith('Bearer ') && safeEqual(header.slice(7), admin)); },
    mobileBearer(header) { return Boolean(header?.startsWith('Bearer ') && safeEqual(header.slice(7), mobile)); } };
}
