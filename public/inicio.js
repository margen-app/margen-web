const count = new Intl.NumberFormat('es-PE');
const percent = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const shortDay = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const dayLabel = iso => shortDay.format(new Date(`${iso}T00:00:00Z`));

export const bookLandscape = (extraClass = '') => `<div class="hero-landscape ${extraClass}" aria-hidden="true"><span class="landscape-sun"></span><span class="hill hill-far"></span><span class="hill hill-near"></span><span class="hill hill-peach"></span><span class="landscape-spark spark-top">✧</span><span class="landscape-spark spark-left">✧</span><span class="landscape-spark spark-right">✧</span><img src="./book.svg" alt="" width="170" height="150"></div>`;

const folders = [
  ['usuariosActivos', 'Lectores activos', 'apricot', 'users', '#usuarios'],
  ['importaciones', 'Importaciones manuales', 'lavender', 'library', '#estadisticas'],
  ['tokensInformados', 'Tokens informados', 'honey', 'code', '#estadisticas'],
  ['eventos', 'Eventos registrados', 'rose', 'chart', '#estadisticas']
];

const eventName = { app_active: 'Apertura de la app', import_finished: 'Importación registrada', reading_interval: 'Intervalo de lectura',
  listening_interval: 'Intervalo de escucha', review_started: 'Repaso iniciado', review_completed: 'Repaso completado' };

function changeLabel(current, previous) {
  if (current === previous) return 'Sin variación';
  if (!previous) return 'Sin base previa';
  return percent.format((current - previous) / previous);
}

function lineChart(days, metric) {
  const peak = Math.max(1, ...days.map(day => day[metric]));
  const scale = 10 ** Math.floor(Math.log10(peak));
  const max = Math.ceil(peak / scale) * scale;
  const left = 53, right = 687, top = 17, height = 113;
  const dots = days.map((day, i) => ({
    x: left + i * (right - left) / Math.max(1, days.length - 1),
    y: top + height - height * day[metric] / max,
    day
  }));
  const values = dots.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const guide = [0, .25, .5, .75, 1].map(factor => {
    const y = top + height * (1 - factor);
    return `<path d="M${left} ${y}H${right}" class="home-grid-line"/><text x="${left - 9}" y="${y + 4}" text-anchor="end">${count.format(Math.round(max * factor))}</text>`;
  }).join('');
  const labels = dots.filter((_, i) => i % Math.ceil((days.length - 1) / 6) === 0 || i === days.length - 1);
  if (labels.length > 7) labels.splice(-2, 1);
  return `<svg class="home-trend" viewBox="0 0 705 163" aria-hidden="true" focusable="false">
    <defs><linearGradient id="apricot-area" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#f6b499" stop-opacity=".62"/><stop offset="1" stop-color="#f9dbc7" stop-opacity=".1"/></linearGradient></defs>
    ${guide}<polygon points="${left},${top + height} ${values} ${right},${top + height}" fill="url(#apricot-area)"/>
    <polyline points="${values}" class="home-chart-line"/>${dots.length <= 14 ? dots.map(({ x, y }) => `<circle cx="${x}" cy="${y}" r="3.2" class="home-chart-dot"/>`).join('') : ''}
    ${labels.map(({ x, day }, i) => `<text x="${x}" y="153" text-anchor="${i === labels.length - 1 ? 'end' : 'middle'}">${dayLabel(day.fecha)}</text>`).join('')}
    </svg><details class="chart-data"><summary>Ver datos diarios</summary><ul>${days.map(day => `<li><time datetime="${day.fecha}">${dayLabel(day.fecha)}</time><strong>${count.format(day[metric])}</strong></li>`).join('')}</ul></details>`;
}

function ringChart(formats) {
  const palette = { PDF: '#e58059', EPUB: '#ac7acb', TXT: '#e5b465' };
  const rows = [...formats].sort((a, b) => b.completas - a.completas);
  const total = rows.reduce((sum, row) => sum + row.completas, 0);
  let offset = 0;
  const slices = rows.map(row => {
    const share = total ? row.completas * 100 / total : 0;
    const segment = share > 0 ? `<circle cx="70" cy="70" r="55" pathLength="100" stroke="${palette[row.formato]}" stroke-dasharray="${Math.max(0, share - .45)} 100" stroke-dashoffset="${-offset}"/>` : '';
    offset += share;
    return segment;
  }).join('');
  return `<div class="home-donut"><svg viewBox="0 0 140 140" aria-hidden="true" focusable="false"><circle cx="70" cy="70" r="55" stroke="#f1e4ec"/>${slices}</svg><div><strong>${count.format(total)}</strong><small>importaciones</small></div></div>
    <ul class="donut-legend" aria-label="Importaciones por formato">${rows.map(row => `<li data-format="${row.formato}"><span>${row.formato}</span><strong>${count.format(row.completas)}</strong><small>${total ? count.format(Math.round(row.completas * 100 / total)) : 0} %</small></li>`).join('')}</ul>`;
}

export function createHomePage({ main, api, e, icon, buttons, date, empty, models, estados, origenes, linkTo, label, context }) {
  let period = 7;
  let metric = 'eventos';

  return async function home(signal) {
    const { datos: summary } = await api('resumen', { signal });
    if (signal.aborted) return;
    const live = summary.demo === false;
    const recent = summary.actividad.map(row => {
      if(live) return `<div class="event home-event"><span class="stat-icon">${icon('chart')}</span><strong class="event-title">${e(eventName[row.tipo] || 'Actividad registrada')}</strong><time datetime="${e(row.fecha)}">${e(date(row.fecha))}</time></div>`;
      const key = row.coleccion;
      const kind = key === 'documentos' ? 'Documento' : key === 'progresos' ? 'Progreso de lectura' : 'Repaso';
      const info = key === 'documentos' ? estados[row.estado] : key === 'progresos' ? origenes[row.origen] : context(row);
      return `<a class="event home-event" href="${linkTo(key, row)}"><span class="stat-icon" data-collection="${key}">${icon(models[key].icon)}</span>
        <div><span class="event-title">${e(label(row))}</span><span class="event-note">${e(kind)}${info ? ' · ' + e(info) : ''}</span></div>
        <time datetime="${e(row.actualizado_en)}">${e(date(row.actualizado_en))}</time></a>`;
    }).join('');
    main.innerHTML = `<section class="portal-hero" aria-labelledby="home-title">
      ${bookLandscape()}
      <div class="hero-message"><span class="hero-caption">${icon('library')} Margen · Administración</span><h1 id="home-title">Resumen del<br><em>portal</em></h1>
      <p>Lectores, libros y actividad de Margen en un solo lugar.</p>
      <div class="hero-cta">${buttons.link('Ver actividad', '#estadisticas', 'primary', 'chart')}${buttons.link('Ver usuarios', '#usuarios', 'secondary', 'users')}</div></div>
    </section>
    <section class="home-stats" aria-labelledby="stats-title"><div class="home-section-head"><div><h2 id="stats-title">Estadísticas</h2><p>${live ? 'Datos de Margen comparados con el período anterior' : 'Muestra comparada con el período anterior'}</p></div>
      <label class="home-period">${icon('clock')}<select aria-label="Período de estadísticas"><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option></select></label></div>
      <div data-home-data aria-live="polite"></div>
    </section>
    <section class="panel home-recent"><div class="panel-head"><div><h2>Actividad reciente</h2><p>${live ? 'Eventos de lectura recibidos con consentimiento' : 'Últimos registros guardados en el portal'}</p></div>${live ? '' : buttons.link('Ver sincronización', '#sincronizacion', 'secondary', 'arrows')}</div><div class="activity">${recent || empty('Todavía no hay actividad', live ? 'Aquí aparecerán los eventos recibidos.' : 'Los cambios guardados aparecerán aquí.')}</div></section>`;

    const target = main.querySelector('[data-home-data]');
    const select = main.querySelector('select');
    select.value = String(period);
    let current;
    let serial = 0;

    function renderTrend() {
      target.querySelector('[data-trend]').innerHTML = lineChart(current.actividad, metric);
      target.querySelectorAll('[data-metric]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.metric === metric)));
    }

    function render() {
      target.innerHTML = `<div class="home-folders">${folders.map(([field, title, tone, glyph, href]) => `<a href="${href}" class="folder-card ${tone}">
        <div class="folder-top"><span class="stat-icon">${icon(glyph)}</span><span class="folder-change" data-change="${Math.sign(current[field] - current.anterior[field])}">${changeLabel(current[field], current.anterior[field])}</span></div>
        <span class="folder-title">${title}</span><strong>${count.format(current[field])}</strong></a>`).join('')}</div>
        <div class="home-charts"><section class="panel home-chart-panel"><div class="home-chart-head"><div><h3>Actividad diaria</h3><p>Distribución de los últimos ${period} días</p></div><div class="home-chart-toggle" aria-label="Métrica de actividad" role="group"><button type="button" data-metric="eventos">Eventos</button><button type="button" data-metric="tokens">Tokens</button></div></div><div data-trend></div></section>
        <section class="panel home-chart-panel home-format-panel"><div class="home-chart-head"><div><h3>Formatos importados</h3><p>Importaciones manuales completadas</p></div></div>${ringChart(current.formatos)}</section></div>`;
      target.querySelectorAll('[data-metric]').forEach(button => button.addEventListener('click', () => {
        metric = button.dataset.metric;
        renderTrend();
      }));
      renderTrend();
    }

    async function refresh() {
      const version = ++serial;
      target.innerHTML = '<p class="loading" role="status">Cargando estadísticas…</p>';
      try {
        const { datos } = await api('estadisticas?dias=' + period, { signal });
        if (signal.aborted || version !== serial) return;
        current = datos;
        render();
      } catch (error) {
        if (signal.aborted || version !== serial) return;
        target.innerHTML = `<p class="failure" role="alert">${e(error.message)}</p>`;
      }
    }

    select.addEventListener('change', () => {
      period = Number(select.value);
      refresh();
    });
    await refresh();
  };
}
