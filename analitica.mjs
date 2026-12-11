const dayMs = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' });
const calendarDay = () => dayFormat.format(new Date());
const shift = (day, offset) => new Date(Date.parse(day + 'T00:00:00Z') + offset * dayMs).toISOString().slice(0, 10);
const formats = ['TXT', 'EPUB', 'PDF'];
const actions = ['pista', 'claro', 'explica', 'repaso', 'speech'];
const accounts = [
  ['lucia', 'Lucía Paredes', 0, true], ['diego', 'Diego Rojas', 1, true],
  ['camila', 'Camila León', 0, true], ['mateo', 'Mateo Gil', 2, true],
  ['sofia', 'Sofía Torres', 0, true], ['valeria', 'Valeria Cruz', 3, true],
  ['nicolas', 'Nicolás Rivas', 1, true], ['elena', 'Elena Flores', 0, true],
  ['renata', 'Renata Ruiz', 0, false], ['adrian', 'Adrián Paz', 0, false],
  ['paula', 'Paula Vera', 0, false], ['tomas', 'Tomás Medina', 0, false]
].map(([id, nombre, interrupcion, consentimiento], index) => ({ id, nombre,
  correo: `${id}.${nombre.split(' ').at(-1).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}@margen.example`,
  consentimiento, interrupcion, index }));

function sample(today) {
  const events = [];
  const usage = [];
  const emit = (user_id, event_type, day, fields) => events.push({ user_id, event_type, day, fields });
  for (const account of accounts.filter(item => item.consentimiento)) {
    const { id, index, interrupcion } = account;
    for (let i = interrupcion; i < 180; i++) {
      if ((i + index * 2) % (4 + index % 3) === 2 || (i + index) % 11 === 7) continue;
      const day = shift(today, -i);
      const format = formats[(i + index) % formats.length];
      emit(id, 'app_active', day, { localDate: day, timeZone: 'America/Lima' });
      emit(id, 'reading_interval', day, { format, sessionId: `${id}-r-${i}`, seconds: 420 + (i * 79 + index * 173) % 1900 });
      if ((i + index) % 3 === 0) emit(id, 'listening_interval', day, { format, sessionId: `${id}-a-${i}`, voiceEngine: i % 2 ? 'native' : 'deepgram', seconds: 230 + (i * 59) % 1000 });
      if ((i + index) % (3 + index % 4) === 0) {
        emit(id, 'import_finished', day, { operationId: `${id}-${i}`, format,
          origin: i % 9 === 0 ? 'bundled_example' : 'manual', result: i % 17 === 0 ? 'failed' : i % 13 === 0 ? 'cancelled' : 'completed' });
      }
      if ((i + index) % 4 === 0) {
        emit(id, 'review_started', day, { questionCount: 3 });
        if (i % 5 !== 0) emit(id, 'review_completed', day, { questionCount: 3, durationSeconds: 65 + (i * 19 + index * 41) % 200 });
      }
      if ((i + index) % 2 === 0) {
        const action = actions[(i + index * 3) % actions.length];
        usage.push({ day, action, user_id: id, outcome: i % 9 === 0 ? 'provider_error' : 'ok',
          latency_ms: 550 + (i * 112 + index * 171) % 4200,
          total_tokens: action === 'speech' || i % 9 === 0 ? null : 280 + (i * 17 + index * 43) % 1040 });
      }
    }
  }
  for (let i = 0; i < 180; i += 2) {
    const action = actions[i % actions.length];
    usage.push({ day: shift(today, -i), action, user_id: null,
      outcome: i % 13 === 0 ? 'timeout' : 'ok', latency_ms: 890 + i * 33, total_tokens: action !== 'speech' && i % 13 ? 521 + i : null });
  }
  return { events, usage };
}

function streak(events, today) {
  const days = [...new Set(events.filter(event => event.event_type === 'app_active').map(event => event.fields.localDate))].sort();
  const openDays = new Set(days);
  let current = 0;
  for (let day = openDays.has(today) ? today : shift(today, -1); openDays.has(day); day = shift(day, -1)) current++;
  let best = 0, run = 0, previous;
  for (const day of days) {
    run = previous === shift(day, -1) ? run + 1 : 1;
    best = Math.max(run, best);
    previous = day;
  }
  return { actual: current, record: best, ultima: days.at(-1) ?? null,
    calendario: Array.from({ length: 91 }, (_, i) => {
      const fecha = shift(today, i - 90);
      return { fecha, activo: openDays.has(fecha) };
    }) };
}

function metrics(events, usage, dayList) {
  const active = events.filter(e => e.event_type === 'app_active');
  const imports = events.filter(e => e.event_type === 'import_finished' && e.fields.origin === 'manual');
  const readings = events.filter(e => e.event_type === 'reading_interval');
  const listening = events.filter(e => e.event_type === 'listening_interval');
  const started = events.filter(e => e.event_type === 'review_started');
  const completed = events.filter(e => e.event_type === 'review_completed');
  const sum = (rows, pick) => rows.reduce((total, row) => total + (pick(row) ?? 0), 0);
  const seconds = rows => sum(rows, row => row.fields.seconds);
  const sessions = rows => new Set(rows.filter(row => row.fields.sessionId).map(row => `${row.user_id}/${row.fields.sessionId}`)).size;
  return {
    usuariosActivos: new Set(active.map(event => event.user_id)).size,
    eventos: events.length,
    tokensInformados: sum(usage, row => row.total_tokens),
    sesionesLectura: sessions(readings), sesionesEscucha: sessions(listening),
    actividad: dayList.map(fecha => {
      const traffic = usage.filter(e => e.day === fecha);
      const ofDay = rows => rows.filter(e => e.day === fecha);
      return { fecha, usuarios: new Set(ofDay(active).map(e => e.user_id)).size,
        eventos: ofDay(events).length, tokens: sum(traffic, row => row.total_tokens), solicitudes: traffic.length,
        lectura: seconds(ofDay(readings)), escucha: seconds(ofDay(listening)),
        importaciones: ofDay(imports).filter(e => e.fields.result === 'completed').length,
        repasos: ofDay(completed).length };
    }),
    importaciones: imports.filter(e => e.fields.result === 'completed').length,
    ejemplos: events.filter(e => e.event_type === 'import_finished' && e.fields.origin === 'bundled_example' && e.fields.result === 'completed').length,
    formatos: formats.map(formato => {
      const byFormat = result => imports.filter(e => e.fields.format === formato && e.fields.result === result).length;
      return { formato, completas: byFormat('completed'), fallidas: byFormat('failed'), canceladas: byFormat('cancelled'),
        lectura: seconds(readings.filter(e => e.fields.format === formato)),
        escucha: seconds(listening.filter(e => e.fields.format === formato)) };
    }),
    lectura: seconds(readings), escucha: seconds(listening),
    voces: ['native', 'deepgram'].map(motor => ({ motor, segundos: seconds(listening.filter(e => e.fields.voiceEngine === motor)) })),
    repasos: { iniciados: started.length, completados: completed.length,
      duracionMedia: completed.length ? Math.round(sum(completed, e => e.fields.durationSeconds) / completed.length) : null },
    solicitudes: actions.map(accion => {
      const rows = usage.filter(e => e.action === accion);
      const known = rows.filter(e => e.total_tokens !== null);
      const delays = rows.map(row => row.latency_ms).sort((a, b) => a - b);
      return { accion, total: rows.length, correctas: rows.filter(e => e.outcome === 'ok').length,
        latenciaMedia: rows.length ? Math.round(sum(rows, e => e.latency_ms) / rows.length) : null,
        p95: delays.length ? delays[Math.ceil(delays.length * .95) - 1] : null,
        tokens: known.length ? sum(known, e => e.total_tokens) : null, sinMedicion: rows.length - known.length };
    }),
    sinCuenta: usage.filter(e => e.user_id === null).length
  };
}

const genres = [
  ['Fantasía', 18, 12, 5, 4], ['Misterio', 13, 15, 4, 3], ['Ciencia ficción', 10, 17, 4, 2],
  ['Historia', 8, 9, 2, 2], ['Romance', 14, 5, 3, 2], ['Ensayo', 5, 6, 2, 1]
].map(([genero, femenino, masculino, otra, noIndica]) => ({ genero, femenino, masculino, otra, noIndica }));

export function dashboardAnalytics(period) {
  const today = calendarDay();
  const days = Array.from({ length: period }, (_, i) => shift(today, i + 1 - period));
  const { events, usage } = sample(today);
  const inside = event => event.day >= days[0];
  const previousStart = shift(days[0], -period);
  const previous = event => event.day >= previousStart && event.day < days[0];
  const recent = events.filter(inside);
  const manual = recent.filter(e => e.event_type === 'import_finished' && e.fields.origin === 'manual' && e.fields.result === 'completed');
  const importadores = accounts.filter(e => e.consentimiento).map(({ id, nombre }) => ({
    id, nombre, total: manual.filter(e => e.user_id === id).length
  })).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
  const { usuariosActivos, importaciones, tokensInformados, eventos, lectura, escucha, sesionesLectura, sesionesEscucha, repasos, solicitudes } = metrics(events.filter(previous), usage.filter(previous), []);
  return { demo: true, desde: days[0], hasta: today, importadores,
    anterior: { usuariosActivos, importaciones, tokensInformados, eventos, lectura, escucha, sesionesLectura, sesionesEscucha,
      repasos: repasos.completados, solicitudes: solicitudes.reduce((total, row) => total + row.total, 0) },
    ...metrics(recent, usage.filter(inside), days) };
}

export function demoPreferences() {
  return { demo: true, generos: genres };
}

function moderation(row, now) {
  return row?.estado === 'suspendido' && row.hasta <= now ? 'activo' : row?.estado ?? 'activo';
}

async function summaries(db) {
  const now = new Date().toISOString();
  const today = calendarDay();
  const rows = await db.query('SELECT a.* FROM demo_moderacion a WHERE a.version = (SELECT MAX(b.version) FROM demo_moderacion b WHERE b.usuario_id = a.usuario_id)');
  const latest = new Map(rows.map(row => [row.usuario_id, row]));
  const { events, usage } = sample(today);
  const userEvents = new Map();
  return { now, today, latest, usage, users: accounts.map(({ index, interrupcion, ...account }) => {
    const own = events.filter(e => e.user_id === account.id);
    userEvents.set(account.id, own);
    const activity = account.consentimiento ? streak(own, today) : null;
    const row = latest.get(account.id);
    const estado = moderation(row, now);
    const imports = own.filter(e => e.day >= shift(today, -29) && e.event_type === 'import_finished' && e.fields.origin === 'manual' && e.fields.result === 'completed');
    return { ...account, estado, hasta: estado === 'suspendido' ? row.hasta : null, version: row?.version ?? 0,
      ultima: activity?.ultima ?? null, racha: activity?.actual ?? null, importaciones: account.consentimiento ? imports.length : null };
  }), userEvents };
}

export async function demoUsers(db) {
  return (await summaries(db)).users;
}

export async function demoUser(db, id) {
  const { today, users, userEvents, usage } = await summaries(db);
  const user = users.find(row => row.id === id);
  if (!user) return null;
  const own = userEvents.get(id);
  const days = Array.from({ length: 30 }, (_, i) => shift(today, i - 29));
  const recent = event => event.day >= days[0];
  const historial = await db.query('SELECT version, estado, motivo, hasta, fecha FROM demo_moderacion WHERE usuario_id=$1 ORDER BY version DESC', [id]);
  return { ...user, demo: true, historial,
    rachaDetalle: user.consentimiento ? streak(own, today) : null,
    actividad: user.consentimiento ? metrics(own.filter(recent), usage.filter(e => e.user_id === id && recent(e)), days) : null };
}

export async function moderateDemo(db, id, patch) {
  if (!accounts.some(account => account.id === id)) return { status: 404, message: 'No se encontró el usuario de demostración.' };
  const { estado, motivo, dias, version } = patch;
  if (Object.keys(patch).some(key => !['estado', 'motivo', 'dias', 'version'].includes(key)) ||
      !['activo', 'suspendido', 'bloqueado'].includes(estado) || typeof motivo !== 'string' || motivo.trim().length < 3 || motivo.trim().length > 240 ||
      !Number.isSafeInteger(version) || version < 0 || (estado === 'suspendido' ? ![1, 7, 30].includes(dias) : dias !== undefined)) {
    return { status: 422, message: 'Indica un estado válido, un motivo de 3 a 240 caracteres y, si suspendes, un plazo de 1, 7 o 30 días.' };
  }
  const date = new Date();
  const now = date.toISOString();
  const [last] = await db.query('SELECT version, estado, hasta FROM demo_moderacion WHERE usuario_id=$1 ORDER BY version DESC LIMIT 1', [id]);
  if ((last?.version ?? 0) !== version) return { status: 409, message: 'El estado cambió. Vuelve a abrir el perfil antes de continuar.' };
  if (moderation(last, now) === estado) return { status: 409, message: 'La cuenta ya tiene ese estado.' };
  const until = estado === 'suspendido' ? new Date(date.getTime() + dias * dayMs).toISOString() : null;
  const changed = await db.query(`INSERT INTO demo_moderacion (usuario_id,version,estado,motivo,hasta,fecha)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (usuario_id,version) DO NOTHING RETURNING version`,
  [id, version + 1, estado, motivo.trim(), until, now]);
  if (!changed.length) return { status: 409, message: 'El estado cambió. Vuelve a abrir el perfil antes de continuar.' };
  return { status: 200, data: await demoUser(db, id) };
}
