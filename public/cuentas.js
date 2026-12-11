const statuses = { activo: 'Activa', suspendido: 'Suspendida', bloqueado: 'Bloqueada' };
const actions = { pista: 'Pista', claro: 'Claro', explica: 'Explícalo tú', repaso: 'Repaso', speech: 'Audio en la nube' };
const number = new Intl.NumberFormat('es-PE');
const day = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const shortDate = value => value ? day.format(new Date(value + 'T00:00:00Z')) : '—';
const minutes = seconds => number.format(Math.round(seconds / 60)) + ' min';
const badge = status => `<span class="badge" data-tone="${status}">${statuses[status]}</span>`;
const demoNote = text => `<p class="demo-note"><strong>Demostración</strong> ${text}</p>`;

export function createAccountPages({ main, api, e, icon, buttons, head, date, empty, dialog, openDialog, notify, isProduction }) {
  const accountLink = id => '#usuarios/' + encodeURIComponent(id);
  const table = (title, columns, rows) => `<div class="table-wrap"><table class="account-table${columns.at(-1) === 'Abrir' ? ' with-actions' : ''}" aria-label="${e(title)}"><thead><tr>${columns.map(column => `<th scope="col">${e(column)}</th>`).join('')}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map((cell, index) => `<td data-label="${e(columns[index])}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const panel = (title, body, subtitle = '') => `<section class="panel account-panel"><h2>${e(title)}</h2>${subtitle ? `<p class="chart-caption">${e(subtitle)}</p>` : ''}${body}</section>`;
  const stat = (title, value, tone) => `<div class="stat ${tone}"><strong>${e(value)}</strong><span>${e(title)}</span></div>`;
  const totals = items => `<div class="stats account-stats">${items.map(item => stat(...item)).join('')}</div>`;

  function bars(rows, label, measure, suffix = '', links = false) {
    const max = Math.max(1, ...rows.map(measure));
    return `<ul class="chart-bars">${rows.map(row => {
      const title = label(row);
      const value = measure(row);
      return `<li><span>${links ? `<a class="tr-link" href="${accountLink(row.id)}">${e(title)}</a>` : e(title)}</span><meter min="0" max="${max}" value="${value}" aria-hidden="true"></meter><strong>${number.format(value)}${suffix}</strong></li>`;
    }).join('')}</ul>`;
  }

  function sparkline(rows) {
    const max = Math.max(1, ...rows.map(item => item.usuarios));
    const coordinates = rows.map((item, index) => `${(8 + index * 584 / Math.max(1, rows.length - 1)).toFixed(1)},${(114 - item.usuarios * 98 / max).toFixed(1)}`).join(' ');
    return `<svg class="activity-chart" viewBox="0 0 600 125" aria-hidden="true" role="presentation"><path d="M8 16h584M8 65h584M8 114h584" class="chart-gridlines"/><polygon points="8,114 ${coordinates} 592,114" class="chart-area"/><polyline points="${coordinates}" class="chart-line"/></svg>` +
      `<div class="chart-endpoints"><span>${e(shortDate(rows[0].fecha))}</span><span>${e(shortDate(rows.at(-1).fecha))}</span></div>` +
      `<details class="chart-data"><summary>Ver actividad diaria</summary><ul>${rows.map(row => `<li><time datetime="${row.fecha}">${e(shortDate(row.fecha))}</time> <strong>${row.usuarios}</strong></li>`).join('')}</ul></details>`;
  }

  async function users(signal) {
    if (isProduction()) return liveUsers(signal);
    const { datos: rows } = await api('usuarios', { signal });
    if (signal.aborted) return;
    main.innerHTML = head('Usuarios', 'Busca una cuenta, revisa su actividad o cambia su estado de acceso.') +
      demoNote('Las cuentas y las acciones de moderación son ficticias. Los cambios se guardan en este portal.') +
      totals([['Cuentas de muestra', rows.length, 'warm'], ['Activas', rows.filter(r => r.estado === 'activo').length, 'lilac'],
        ['Suspendidas', rows.filter(r => r.estado === 'suspendido').length, 'rose'], ['Bloqueadas', rows.filter(r => r.estado === 'bloqueado').length, 'neutral']]) +
      `<section class="panel"><div class="toolbar"><label class="search">${icon('search')}<input type="search" aria-label="Buscar por nombre o correo" placeholder="Buscar nombre o correo"></label><div class="filters"><select aria-label="Filtrar por estado"><option value="">Todos los estados</option>${Object.entries(statuses).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></div></div><div data-users></div></section>`;
    const query = main.querySelector('input'), filter = main.querySelector('select'), target = main.querySelector('[data-users]');
    function render() {
      const term = query.value.trim().toLocaleLowerCase('es');
      const result = rows.filter(row => (!filter.value || row.estado === filter.value) && `${row.nombre} ${row.correo}`.toLocaleLowerCase('es').includes(term));
      target.innerHTML = result.length ? table('Usuarios', ['Cuenta', 'Acceso', 'Estadísticas', 'Último día observado', 'Importaciones · 30 días', 'Abrir'],
        result.map(row => [`<a class="tr-link" href="${accountLink(row.id)}">${e(row.nombre)}</a><small class="table-sub">${e(row.correo)}</small>`,
          badge(row.estado), row.consentimiento ? 'Con permiso' : 'Sin permiso', e(shortDate(row.ultima)), e(row.importaciones ?? '—'),
          `<a class="table-action icon-btn" href="${accountLink(row.id)}" aria-label="Abrir ${e(row.nombre)}">${icon('up')}</a>`])) : empty('No encontramos cuentas', 'Prueba con otro nombre, correo o estado.');
    }
    query.addEventListener('input', render);
    filter.addEventListener('change', render);
    render();
  }

  async function liveUsers(signal) {
    main.innerHTML = head('Usuarios', 'Consulta las cuentas registradas en el backend de Margen y administra su acceso.') +
      `<div data-accounts-totals></div><section class="panel"><div class="toolbar"><label class="search">${icon('search')}<input type="search" aria-label="Buscar por nombre o UUID" placeholder="Buscar por nombre o UUID" maxlength="120"></label><div class="filters"><select aria-label="Filtrar por estado"><option value="">Todos los estados</option>${Object.entries(statuses).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></div></div><div data-users></div></section>`;
    const query = main.querySelector('input'), filter = main.querySelector('select'), target = main.querySelector('[data-users]');
    const totalArea = main.querySelector('[data-accounts-totals]');
    let page = 1, revision = 0, debounce;
    async function refresh() {
      const version = ++revision;
      const params = new URLSearchParams({q:query.value,estado:filter.value,pagina:page});
      const result = await api('usuarios?' + params, { signal });
      if (signal.aborted || version !== revision) return;
      const counts = result.totales;
      const pages = Math.max(1, Math.ceil(result.total / result.limite));
      if (page > pages) { page = pages; return refresh(); }
      totalArea.innerHTML = totals([['Cuentas registradas', counts.total, 'warm'], ['Activas', counts.activo, 'lilac'], ['Suspendidas', counts.suspendido, 'rose'], ['Bloqueadas', counts.bloqueado, 'neutral']]);
      target.innerHTML = result.datos.length ? table('Usuarios', ['Cuenta', 'Acceso', 'Estadísticas', 'Último día observado', 'Importaciones · 30 días', 'Abrir'],
        result.datos.map(row => [`<a class="tr-link" href="${accountLink(row.id)}">${e(row.nombre)}</a><small class="table-sub">${e(row.id)}</small>`,
          badge(row.estado), row.consentimiento ? 'Con permiso' : 'Sin permiso', e(shortDate(row.ultima)), e(row.importaciones ?? '—'),
          `<a class="table-action icon-btn" href="${accountLink(row.id)}" aria-label="Abrir ${e(row.nombre)}">${icon('up')}</a>`])) : empty('No encontramos cuentas', 'Prueba con otro nombre, identificador o estado.');
      if (pages > 1) target.insertAdjacentHTML('beforeend', `<div class="pagination"><button type="button" data-step="-1" class="btn secondary" ${page === 1 ? 'disabled' : ''}>Anterior</button><span>Página ${page} de ${pages}</span><button type="button" data-step="1" class="btn secondary" ${page === pages ? 'disabled' : ''}>Siguiente</button></div>`);
      target.querySelectorAll('[data-step]').forEach(button=>button.onclick=()=>{page+=Number(button.dataset.step);refresh().catch(report);});
    }
    function report(error) { if (!signal.aborted) target.innerHTML = `<p class="failure" role="alert">${e(error.message)}</p>`; }
    query.oninput=()=>{page=1;revision++;clearTimeout(debounce);debounce=setTimeout(()=>refresh().catch(report),250);};
    filter.onchange=()=>{page=1;clearTimeout(debounce);refresh().catch(report);};
    signal.addEventListener('abort',()=>clearTimeout(debounce),{once:true});
    await refresh();
  }

  async function profile(id, signal) {
    const { datos: user, protegida } = await api('usuarios/' + encodeURIComponent(id), { signal });
    if (signal.aborted) return;
    renderProfile({ ...user, protegida }, signal);
  }

  function renderProfile(user, signal) {
    const available = user.estado === 'activo';
    const action = user.protegida ? '<p class="note">Esta cuenta pertenece al equipo administrador.</p>' : available ? buttons.action('Suspender', 'suspendido', 'secondary') + buttons.action('Bloquear', 'bloqueado', 'danger') :
      buttons.action('Reactivar', 'activo', 'primary') + (user.estado === 'suspendido' ? buttons.action('Bloquear', 'bloqueado', 'danger') : '');
    const streak = user.rachaDetalle;
    const activity = user.actividad;
    const actionNames = { ban: 'Suspensión o bloqueo', unban: 'Reactivación', delete: 'Eliminación', delete_retry: 'Reintento de eliminación' };
    const actionOutcomes = { applied: 'Aplicada', unchanged: 'Sin cambio', pending: 'Pendiente', failed: 'Fallida' };
    const history = user.demo ? table('Historial de moderación', ['Fecha', 'Estado', 'Motivo', 'Hasta'], user.historial.map(row => [e(date(row.fecha)), badge(row.estado), e(row.motivo), e(date(row.hasta))])) :
      table('Historial de moderación', ['Fecha', 'Operación', 'Motivo', 'Resultado'], user.historial.map(row => [e(date(row.fecha)), e(actionNames[row.accion] || row.accion), e(row.motivo || '—'), e(actionOutcomes[row.resultado] || row.resultado)]));
    main.innerHTML = buttons.link('Volver a Usuarios', '#usuarios', 'link back', 'left') + head(user.nombre, user.correo || user.id) +
      (user.demo ? demoNote('El estado solo se aplica a esta cuenta ficticia.') : user.aviso ? `<p class="demo-note" role="status">${e(user.aviso)}</p>` : '') +
      panel('Acceso y consentimiento', `<dl class="account-meta"><div><dt>Estado</dt><dd>${badge(user.estado)}</dd></div><div><dt>Consentimiento de estadísticas</dt><dd>${user.consentimiento ? 'Otorgado' : 'Sin permiso'}</dd></div>${user.hasta ? `<div><dt>Suspensión hasta</dt><dd>${e(date(user.hasta))}</dd></div>` : ''}</dl><div class="account-actions">${action}</div>`) +
      (activity ? totals([['Importaciones manuales', activity.importaciones, 'warm'], ['Lectura', minutes(activity.lectura), 'lilac'], ['Escucha', minutes(activity.escucha), 'rose'], ['Repasos completados', activity.repasos.completados, 'neutral']]) +
        `<div class="account-charts">${panel('Racha observada', `<div class="streak-summary"><span><strong>${streak.actual}</strong> días actuales</span><span><strong>${streak.record}</strong> días de récord</span></div><div class="streak-map" aria-hidden="true">${streak.calendario.map(item => `<span${item.activo ? ' class="opened"' : ''} title="${item.fecha}${item.activo ? ' · Abrió la app' : ''}"></span>`).join('')}</div><p class="chart-caption">${streak.calendario.filter(item => item.activo).length} días activos en 13 semanas. Última apertura observada ${e(shortDate(streak.ultima))}.</p><details class="chart-data"><summary>Ver fechas activas</summary><p>${streak.calendario.filter(item => item.activo).map(item => e(shortDate(item.fecha))).join(', ') || 'Sin aperturas registradas.'}</p></details>`, 'Calculada a partir de aperturas recibidas. Una apertura cuenta como un día.')}` +
        `${panel('Importaciones por formato', bars(activity.formatos, row => row.formato, row => row.completas), 'Operaciones manuales completadas en los últimos 30 días.')}</div>` :
        panel('Actividad de lectura', empty('Sin permiso de estadísticas', 'Esta cuenta no comparte aperturas, importaciones, tiempos ni repasos.'))) +
      panel('Historial de moderación', user.historial.length ? history : empty('Todavía no hay cambios', 'Las suspensiones, bloqueos y reactivaciones se registran aquí.'));
    main.querySelectorAll('.account-actions [data-action]').forEach(button => button.addEventListener('click', () => confirm(user, button.dataset.action, signal)));
  }

  function confirm(user, estado, signal) {
    const title = { activo: 'Reactivar cuenta', suspendido: 'Suspender cuenta', bloqueado: 'Bloquear cuenta' }[estado];
    const isDemo=user.demo;
    const reasonField=isDemo||estado!=='activo' ? `<div class="field"><label for="demo-reason">Motivo</label><textarea id="demo-reason" name="motivo" required minlength="3" maxlength="${isDemo ? 240 : 200}" rows="3"></textarea></div>` : '';
    openDialog(title, `<form class="account-dialog"><p class="note">${e(user.nombre)} · ${isDemo ? 'Cuenta de demostración' : 'Cuenta de Margen'}</p>${estado === 'suspendido' ? '<div class="field"><label for="demo-days">Duración</label><select id="demo-days" name="dias"><option value="1">1 día</option><option value="7">7 días</option><option value="30">30 días</option></select></div>' : ''}${reasonField}<p class="form-error" role="alert"></p><div class="dialog-actions"><button type="button" class="btn secondary" data-cancel>Cancelar</button><button class="btn ${estado === 'bloqueado' ? 'danger' : 'primary'}">${title}</button></div></form>`);
    dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
    const form = dialog.querySelector('form'), submit = form.querySelector('button[type="submit"], button:not([type])');
    (form.elements.motivo || submit).focus();
    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = true;
      const body = { estado, motivo: form.elements.motivo?.value.trim(), ...(isDemo ? {version:user.version} : {observado:user.estado}) };
      if (estado === 'suspendido') body.dias = Number(form.elements.dias.value);
      try {
        const { datos } = await api('usuarios/' + encodeURIComponent(user.id) + '/moderacion', { method: 'POST', body, signal });
        if (signal.aborted) return;
        dialog.close();
        renderProfile(datos, signal);
        main.querySelector('.account-actions button')?.focus();
        notify(isDemo ? 'Estado de la cuenta de demostración actualizado.' : 'Estado actualizado en Margen.');
      } catch (error) {
        if (!signal.aborted) form.querySelector('.form-error').textContent = error.message;
      } finally { submit.disabled = false; }
    };
  }

  async function statistics(signal) {
    main.innerHTML = head('Estadísticas', 'Consulta la actividad de lectura, escucha, importaciones y uso de servicios.') +
      (isProduction() ? '<p class="demo-note">Los eventos de lectura provienen de cuentas con consentimiento. El uso de servicios también incluye solicitudes sin cuenta asociada.</p>' : demoNote('Datos ficticios con las mismas categorías que registra el backend de Margen.')) +
      '<div class="metric-options"><label for="metric-period">Período</label><select id="metric-period"><option value="7">Últimos 7 días</option><option selected value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option></select></div><div data-stats></div>';
    const select = main.querySelector('select'), target = main.querySelector('[data-stats]');
    let request = 0;
    async function refresh() {
      const serial = ++request;
      target.innerHTML = '<p class="loading" role="status">Calculando estadísticas…</p>';
      try {
        const { datos: stats } = await api('estadisticas?dias=' + select.value, { signal });
        if (signal.aborted || serial !== request) return;
        const formats = table('Importaciones por formato', ['Formato', 'Completadas', 'Fallidas', 'Canceladas', 'Lectura'], stats.formatos.map(f => [e(f.formato), f.completas, f.fallidas, f.canceladas, minutes(f.lectura)]));
        const providers = table('Uso de servicios', ['Función', 'Solicitudes', 'Con éxito', 'Latencia media', 'Tokens informados', 'Sin medición'], stats.solicitudes.map(r => [actions[r.accion], r.total, r.correctas, r.latenciaMedia === null ? '—' : number.format(r.latenciaMedia) + ' ms', r.tokens === null ? '—' : number.format(r.tokens), r.sinMedicion]));
        target.innerHTML = totals([['Usuarios activos', stats.usuariosActivos, 'warm'], ['Importaciones manuales', stats.importaciones, 'lilac'], ['Tiempo de lectura', minutes(stats.lectura), 'rose'], ['Tiempo de escucha', minutes(stats.escucha), 'neutral']]) +
          `<div class="account-charts">${panel('Aperturas por día', sparkline(stats.actividad), 'Cuentas distintas con una apertura registrada cada día.')}${panel('Importaciones por usuario', bars(stats.importadores, row => row.nombre, row => row.total, '', true), 'Operaciones manuales completadas. Los ejemplos de Margen se cuentan por separado.')}` +
          `${panel('Importación y lectura', formats + `<p class="chart-caption">${stats.ejemplos} importaciones de textos de ejemplo completadas.</p>`)}${panel('Minutos de escucha por voz', bars(stats.voces, row => row.motor === 'native' ? 'Voz del iPhone' : 'Deepgram', row => Math.round(row.segundos / 60), ' min'), 'Los tiempos de lectura y escucha se muestran por separado.')}` +
          `${panel('Actividad de Repaso', bars([{ titulo: 'Iniciados', n: stats.repasos.iniciados }, { titulo: 'Completados', n: stats.repasos.completados }], row => row.titulo, row => row.n) + `<p class="chart-caption">Duración media al completar ${stats.repasos.duracionMedia ?? '—'} s.</p>`, 'Son conteos del período. Un repaso puede empezar en un período y terminar en otro.')}${stats.demo ? panel('Géneros literarios', '<p class="chart-caption">Explora cómo se vería un informe de preferencias declaradas por género literario, con respuestas de muestra.</p>' + buttons.link('Ver preferencias','#preferencias','link back','arrow')) : ''}</div>` +
          panel('Ayuda, Repaso y audio en la nube', providers + `<p class="chart-caption">${stats.sinCuenta} solicitudes sin cuenta asociada. Un intento puede volver a contarse si llega al proveedor por un reintento.</p>`);
      } catch (error) {
        if (signal.aborted || serial !== request) return;
        if (error.status === 401) throw error;
        target.innerHTML = `<p class="failure" role="alert">${e(error.message)}</p>`;
      }
    }
    select.addEventListener('change', () => refresh().catch(error => { target.textContent = error.message; }));
    await refresh();
  }

  async function preferences(signal) {
    const { datos } = await api('preferencias', { signal });
    if (signal.aborted) return;
    const all = datos.generos;
    const groups = { femenino: 'Femenino', masculino: 'Masculino', otra: 'Otra respuesta', noIndica: 'Prefiere no indicar' };
    const votes = row => Object.keys(groups).reduce((sum, group) => sum + row[group], 0);
    const sorted = [...all].sort((a, b) => votes(b) - votes(a));
    main.innerHTML = head('Géneros literarios', 'Compara las preferencias declaradas en una encuesta de muestra.') +
      demoNote('Margen todavía no registra géneros literarios, valoraciones ni un perfil demográfico. Estas respuestas son ficticias.') +
      totals([['Respuestas', all.reduce((sum, row) => sum + votes(row), 0), 'warm'], ['Más elegido', sorted[0].genero, 'lilac'], ['Menos elegido', sorted.at(-1).genero, 'rose'], ['Géneros literarios', all.length, 'neutral']]) +
      `<div class="account-charts">${panel('Preferencias generales', bars(sorted, row => row.genero, votes), 'Cada respuesta indica un género literario favorito.')}${panel('Preferencias por grupo', `<div class="metric-options"><label for="preference-group">Grupo</label><select id="preference-group">${Object.entries(groups).map(([id, name]) => `<option value="${id}">${e(name)}</option>`).join('')}</select></div><div data-preferences></div>`, 'La proporción se calcula sobre las respuestas del grupo elegido.')}</div>` +
      panel('Cruce de respuestas', table('Preferencias por grupo', ['Género literario', ...Object.values(groups), 'Total'], sorted.map(row => [e(row.genero), ...Object.keys(groups).map(group => row[group]), votes(row)])));
    const select = main.querySelector('select');
    const target = main.querySelector('[data-preferences]');
    function renderGroup() {
      const key = select.value;
      const count = all.reduce((sum, row) => sum + row[key], 0);
      target.innerHTML = `<p class="chart-caption">${count} respuestas en este grupo.</p>` + bars([...all].sort((a,b) => b[key] - a[key]), row => row.genero, row => Math.round(row[key] * 100 / count), ' %');
    }
    select.addEventListener('change', renderGroup);
    renderGroup();
  }

  return { users, profile, statistics, preferences };
}
