import { icon } from './data.js';

export const count = new Intl.NumberFormat('es-PE');
export const decimal = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const range = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const formatDate = value => value ? day.format(new Date(value)) : '—';
export const sum = (rows, key) => rows.reduce((acc, row) => acc + row[key], 0);
export const share = (part, base) => base ? percent.format(part / base) : '—';
export const minutes = seconds => seconds === null ? '—' : decimal.format(seconds / 60) + ' min';

export function duration(seconds) {
  if (!seconds) return '0 min';
  if (seconds < 60) return count.format(Math.round(seconds)) + ' s';
  const total = Math.round(seconds / 60);
  const hours = Math.floor(total / 60);
  return [hours && count.format(hours) + ' h', total % 60 && total % 60 + ' min'].filter(Boolean).join(' ');
}

export function table(label, columns, rows) {
  return `<div class="figures" tabindex="0" role="region" aria-label="${label}"><table aria-label="${label}">
    <thead><tr>${columns.map(column => `<th scope="col">${column}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map((value, i) => i ? `<td>${value}</td>` : `<th scope="row">${value}</th>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

function periodHeader(title, period, overview) {
  return `<header class="report-head">
    <div><h1>${title}</h1><p data-dates></p></div>
    <div class="report-actions"><label class="chart-select period">${icon('calendar')}
      <select aria-label="${overview ? 'Período de estadísticas' : 'Período del informe'}">
        ${[7, 30, 90].map(days => `<option value="${days}" ${days === period ? 'selected' : ''}>Últimos ${days} días</option>`).join('')}
      </select>${icon('down')}</label>
      ${overview ? `<a href="#estadisticas" class="btn primary">Ver estadísticas ${icon('up')}</a>` : ''}
    </div>
  </header><div data-report></div>`;
}

export function change(value, prior) {
  let trend = '';
  let text = 'Sin base previa';
  if (value === prior) text = 'Sin variación';
  else if (prior) {
    trend = value > prior ? 'rise' : 'fall';
    text = share(Math.abs(value - prior), prior);
  }
  const description = { rise: 'Aumento', fall: 'Descenso' }[trend] || '';
  const hint = `${description} ${text} frente al período anterior`.trim();
  return `<span class="delta" data-trend="${trend}" aria-label="${hint}" title="${hint}">${trend ? icon(trend) : ''}${text}</span>`;
}

// Horizontal tangents at local extrema keep the curve inside the observed range.
function curve(points) {
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangent = i => {
    if (i === 0) return slopes[0];
    if (i === slopes.length) return slopes.at(-1);
    const a = slopes[i - 1], b = slopes[i];
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  };
  const pair = (x, y) => x.toFixed(2) + ',' + y.toFixed(2);
  return 'M' + pair(...points[0]) + points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i];
    const step = (x - px) / 3;
    return `C${pair(px + step, py + step * tangent(i))} ${pair(x - step, y - step * tangent(i + 1))} ${pair(x, y)}`;
  }).join('');
}

function sparkline(days, key) {
  const values = days.map(row => row[key]);
  const low = Math.min(...values), high = Math.max(...values);
  const path = curve(values.map((value, i) => [i * 100 / (days.length - 1), high === low ? 17 : 30 - 26 * (value - low) / (high - low)]));
  return `<svg class="spark" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="spark-${key}" x2="0" y2="1">
      <stop stop-color="currentColor" stop-opacity=".23"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${path}V36H0Z" fill="url(#spark-${key})"/>
    <path d="${path}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
  </svg>`;
}

function headline(stats, overview) {
  const items = [
    ['Lectores activos', 'usuarios', 'estrella', stats.usuariosActivos, stats.anterior.usuariosActivos],
    ['Tiempo de lectura', 'lectura', 'libro', stats.lectura, stats.anterior.lectura],
    ['Tiempo de escucha', 'escucha', 'auriculares', stats.escucha, stats.anterior.escucha],
    ['Repasos completados', 'repasos', 'nota', stats.repasos.completados, stats.anterior.repasos]
  ];
  return `<section class="headline" aria-label="Indicadores frente al período anterior">
    ${items.map(([label, key, art, value, prior]) => {
      const isTime = key === 'lectura' || key === 'escucha';
      const display = isTime ? duration(value).replace(/ (h|min|s)/g, '<small>$1</small>') : count.format(value);
      const exact = isTime ? `title="${minutes(value)}"` : '';
      const body = `<h2>${label}</h2><img src="./art/${art}.svg" alt="">
        <strong ${exact}>${display}</strong><div>${change(value, prior)}${sparkline(stats.actividad, key)}</div>`;
      return overview || key === 'usuarios'
        ? `<a class="metric" data-key="${key}" href="${key === 'usuarios' ? '#usuarios' : '#estadisticas'}">${body}</a>`
        : `<article class="metric" data-key="${key}">${body}</article>`;
    }).join('')}
  </section>`;
}

const modes = {
  lectura: { name: 'Lectura y escucha', unit: 'min', lines: [['lectura', 'Lectura'], ['escucha', 'Escucha']] },
  actividad: { name: 'Lectores y aperturas', lines: [['usuarios', 'Lectores activos'], ['aperturas', 'Abrieron la app']] },
  importaciones: { name: 'Importaciones y repasos', lines: [['importaciones', 'Importaciones'], ['repasos', 'Repasos completados']] },
  eventos: { name: 'Eventos', lines: [['eventos', 'Eventos registrados']] },
  servicios: { name: 'Solicitudes', lines: [['solicitudes', 'Solicitudes a proveedores']] },
  tokens: { name: 'Tokens', lines: [['tokens', 'Tokens informados']] }
};
const palette = ['#7352ef', '#ff783c'];

export function chartPanel(title) {
  return `<section class="panel report-panel time-series">
    <div class="chart-heading"><h2>${title}</h2>
      <div class="chart-tools">
        <label class="chart-select"><select aria-label="Serie de evolución">
          ${Object.entries(modes).map(([id, mode]) => `<option value="${id}">${mode.name}</option>`).join('')}
        </select>${icon('down')}</label>
        <div class="view-buttons" role="group" aria-label="Vista de la serie">
          ${[['line', 'Líneas'], ['chart', 'Barras'], ['table', 'Tabla diaria']].map(([id, text]) =>
            `<button type="button" data-view="${id}" aria-label="${text}" title="${text}">${icon(id)}</button>`).join('')}
        </div>
      </div>
    </div>
    <div class="chart-key"></div>
    <div class="plot" tabindex="0" role="group" aria-label="Actividad por día. Usa las flechas izquierda y derecha para explorar las fechas."></div>
    <div class="plot-values" hidden></div>
  </section>`;
}

function axisStep(max, isTime) {
  const magnitude = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * magnitude >= max / 4);
  return isTime ? step * magnitude : Math.ceil(step * magnitude);
}

function drawPlot(plot, days, mode, view) {
  const width = plot.clientWidth;
  const height = plot.clientHeight;
  if (!width || !height) return;
  const { lines, unit } = mode;
  const values = lines.map(([key]) => days.map(day => day[key] / (unit ? 60 : 1)));
  const step = axisStep(Math.max(1, ...values.flat()), Boolean(unit));
  const tick = value => (value >= 10000 ? compact : decimal).format(value);
  const left = 10 + 7 * tick(4 * step).length;
  const right = width - 12, top = 12, bottom = height - 30;
  const bars = view === 'chart';
  const pitch = (right - left) / (days.length - (bars ? 0 : 1));
  const x = i => left + pitch * (i + (bars ? .5 : 0));
  const y = value => bottom - value / (4 * step) * (bottom - top);
  const axis = Array.from({ length: 5 }, (_, i) => {
    const level = y(step * i);
    return `<path d="M${left} ${level}H${right}" class="gridline"/>
      <text x="${left - 10}" y="${level + 4}" text-anchor="end">${tick(step * i)}</text>`;
  }).join('');
  const available = Math.max(3, Math.min(8, Math.floor((right - left) / 68) + 1));
  // With a seven-day series, skip whole days evenly to keep the last pair apart.
  const labels = days.length === 7 ? [7, 4, 3].find(n => n <= available) : available;
  const dates = Array.from({ length: labels }, (_, i) => {
    const index = Math.round((days.length - 1) * i / (labels - 1));
    const align = i === labels - 1 ? 'end' : i === 0 ? 'start' : 'middle';
    return `<text x="${x(index)}" y="${height - 4}" text-anchor="${align}">${formatDate(days[index].fecha).replace(/\.$/, '')}</text>`;
  }).join('');
  const plots = values.map((series, line) => {
    const color = palette[line];
    if (bars) {
      const bar = Math.min(33, .74 * pitch / lines.length);
      return series.map((v, i) => `<rect x="${x(i) + (line - lines.length / 2) * bar}" y="${y(v)}"
        width="${bar * .9}" height="${bottom - y(v)}" rx="${Math.min(5, bar / 4)}" fill="${color}"/>`).join('');
    }
    const path = curve(series.map((v, i) => [x(i), y(v)]));
    return `<defs><linearGradient id="line-${line}" x2="0" y2="1">
        <stop stop-color="${color}" stop-opacity=".23"/><stop offset="1" stop-color="${color}" stop-opacity=".015"/>
      </linearGradient></defs>
      <path d="${path}V${bottom}H${left}Z" fill="url(#line-${line})"/>
      <path d="${path}" fill="none" stroke="${color}" stroke-width="${days.length > 30 ? 2 : 3}" stroke-linecap="round"/>
      ${days.length === 7 ? series.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="white" stroke="${color}" stroke-width="2.5"/>`).join('') : ''}`;
  }).join('');
  plot.innerHTML = `<svg width="${width}" height="${height}" aria-hidden="true">${axis}${dates}${plots}<g data-cursor></g></svg>
    <div class="day-popup" role="status" hidden></div>`;
  const cursor = plot.querySelector('[data-cursor]');
  const popup = plot.querySelector('.day-popup');
  let index = days.length - 1;
  function show(i) {
    index = Math.max(0, Math.min(days.length - 1, i));
    const pos = x(index);
    cursor.innerHTML = `<path d="M${pos} ${top}V${bottom}" stroke="#9996ad" stroke-dasharray="4 4"/>` +
      values.map((series, line) => `<circle cx="${pos}" cy="${y(series[index])}" r="5" fill="${palette[line]}" stroke="white" stroke-width="2"/>`).join('');
    popup.innerHTML = `<strong>${formatDate(days[index].fecha)}</strong>` + lines.map(([, name], line) =>
      `<span>${name}<b>${decimal.format(values[line][index])} ${unit || ''}</b></span>`).join('');
    popup.hidden = false;
    const offset = pos + 14 + popup.offsetWidth <= width ? pos + 14 : pos - popup.offsetWidth - 14;
    popup.style.left = Math.max(0, offset) + 'px';
  }
  function hide() {
    popup.hidden = true;
    cursor.replaceChildren();
  }
  plot.onpointermove = plot.onpointerdown = event => show(Math.round((event.clientX - plot.getBoundingClientRect().left - x(0)) / pitch));
  plot.onpointerleave = event => { if (event.pointerType !== 'touch') hide(); };
  plot.onblur = hide;
  plot.onfocus = () => show(index);
  plot.onkeydown = event => {
    if (event.key === 'Escape') hide();
    if (event.key === 'ArrowLeft') show(index - 1);
    if (event.key === 'ArrowRight') show(index + 1);
  };
}

export function bindChart(panel, days, state = { series: 'lectura', view: 'line' }) {
  const selector = panel.querySelector('select');
  const buttons = panel.querySelectorAll('button');
  const plot = panel.querySelector('.plot');
  const data = panel.querySelector('.plot-values');
  selector.value = state.series;
  const draw = () => drawPlot(plot, days, modes[state.series], state.view);
  const observer = new ResizeObserver(draw);
  function update() {
    const { lines, unit } = modes[state.series];
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === state.view)));
    panel.querySelector('.chart-key').innerHTML = lines.map(([, name], i) =>
      `<span class="key-item" data-tone="${i ? 'orange' : 'purple'}">${name}${unit ? ' (min)' : ''}</span>`).join('');
    plot.hidden = state.view === 'table';
    data.hidden = !plot.hidden;
    if (plot.hidden) {
      data.innerHTML = table('Cifras por día', ['Fecha', ...lines.map(([, name]) => name)],
        days.map(day => [formatDate(day.fecha), ...lines.map(([key]) => unit ? minutes(day[key]) : count.format(day[key]))]));
    } else draw();
  }
  buttons.forEach(button => button.onclick = () => { state.view = button.dataset.view; update(); });
  selector.onchange = () => { state.series = selector.value; update(); };
  update();
  observer.observe(plot);
  return () => observer.disconnect();
}

export function createReport({ main, api, e, overview = false }) {
  const state = { period: overview ? 7 : 30, series: 'lectura', view: 'line' };
  return async function report(signal, render) {
    main.innerHTML = periodHeader(overview ? 'Resumen general' : 'Estadísticas', state.period, overview);
    const target = main.querySelector('[data-report]');
    const dates = main.querySelector('[data-dates]');
    const select = main.querySelector('select');
    let revision = 0, disconnect;
    signal.addEventListener('abort', () => disconnect?.(), { once: true });
    async function refresh() {
      const current = ++revision;
      disconnect?.();
      dates.textContent = '';
      target.innerHTML = '<p class="loading" role="status">Cargando estadísticas…</p>';
      try {
        const { datos } = await api(`estadisticas?dias=${state.period}${overview ? '&vista=resumen' : ''}`, { signal });
        if (signal.aborted || current !== revision) return;
        dates.textContent = range.formatRange(new Date(datos.desde), new Date(datos.hasta)) +
          ' · Lima' + (datos.demo ? ' · Demostración' : '');
        target.innerHTML = headline(datos, overview) + render(datos, chartPanel(overview ? 'Actividad diaria' : 'Evolución diaria'));
        disconnect = bindChart(target.querySelector('.time-series'), datos.actividad, state);
      } catch (error) {
        if (signal.aborted || current !== revision) return;
        target.innerHTML = `<p class="failure" role="alert">${e(error.message)}</p>`;
      }
    }
    select.onchange = () => { state.period = Number(select.value); refresh(); };
    await refresh();
  };
}

export function ring(rows, center, caption) {
  const total = rows.reduce((acc, [, value]) => acc + value, 0);
  const split = rows.filter(([, value]) => value > 0).length > 1;
  let offset = 0;
  const arcs = rows.map(([name, value, tone]) => {
    if (!value) return '';
    const portion = value * 100 / total;
    const gap = split ? Math.min(.7, portion / 3) : 0;
    const arc = `<circle cx="100" cy="100" r="83" pathLength="100" data-tone="${tone}"
      stroke-dasharray="${portion - gap} 100" stroke-dashoffset="${-offset - gap / 2}">
      <title>${name} · ${share(value, total)}</title></circle>`;
    offset += portion;
    return arc;
  }).join('');
  return `<div class="distribution">
    <div class="ring">
      <svg viewBox="0 0 200 200" aria-hidden="true">${arcs || '<circle cx="100" cy="100" r="83"/>'}</svg>
      <div><strong class="${center.length > 5 ? 'long-value' : ''}">${center}</strong><span>${caption}</span></div>
    </div>
    <ul class="ring-key">${rows.map(([label, value, tone, display]) =>
      `<li><span class="key-item" data-tone="${tone}">${label}</span><b>${display ?? count.format(value)}</b><span>${share(value, total)}</span></li>`).join('')}
    </ul></div>`;
}

export function voicePanel(stats) {
  const voices = stats.voces.map(({ motor, segundos }) => [
    motor === 'native' ? 'Voz del iPhone' : 'Deepgram', segundos, motor === 'native' ? 'purple' : 'orange', duration(segundos)
  ]);
  return `<section class="panel report-panel voices">
    <div class="chart-heading"><h2>Voces de lectura</h2>${icon('headphones')}</div>
    ${ring(voices, decimal.format(stats.escucha / 60), 'Minutos')}
    <p class="caption">Tiempo de escucha por motor de voz.</p>
  </section>`;
}

export function formats(stats, link = false) {
  const colors = { PDF: 'purple', EPUB: 'orange', TXT: 'mint' };
  const rows = Object.entries(colors).map(([name, tone]) => [
    name, stats.formatos.find(row => row.formato === name)?.completas ?? 0, tone
  ]);
  return `<section class="panel report-panel">
    <div class="chart-heading"><h2>Formatos importados</h2>
      ${link ? `<a class="round-link" href="#estadisticas" aria-label="Ver estadísticas de importación">${icon('up')}</a>` :
        stats.anterior ? change(stats.importaciones, stats.anterior.importaciones) : ''}
    </div>${ring(rows, count.format(stats.importaciones), 'Completadas')}
  </section>`;
}

export function bar(value, base, tone) {
  return `<svg class="amount-bar" data-tone="${tone}" width="100%" height="10" aria-hidden="true">
    <rect width="100%" height="100%" rx="5"/>
    <rect width="${base ? value * 100 / base : 0}%" height="100%" rx="5"/>
  </svg>`;
}

const features = [
  ['native', 'Voz del iPhone', 'headphones', 'purple'], ['deepgram', 'Deepgram', 'audio', 'purple'],
  ['review_started', 'Repaso iniciado', 'bookmark', 'mint'], ['review_completed', 'Repaso completado', 'review', 'mint'],
  ['pista', 'Pista', 'hint', 'orange'], ['claro', 'Claro', 'book', 'orange'], ['explica', 'Explícalo tú', 'message', 'orange']
];

export function adoption(stats) {
  return `<section class="panel report-panel adoption">
    <div class="chart-heading"><h2>Uso de funciones</h2></div>
    <p class="caption">Lectores activos que usaron cada función o vieron una ayuda.</p>
    <ul class="feature-bars">${features.map(([key, label, glyph, tone]) => {
      const readers = stats.adopcion[key];
      return `<li><span>${icon(glyph)}${label}</span>${bar(readers, stats.usuariosActivos, tone)}
        <b>${count.format(readers)}</b><span>${share(readers, stats.usuariosActivos)}</span></li>`;
    }).join('')}</ul>
  </section>`;
}

export function totals(rows) {
  return `<dl class="totals">${rows.map(([label, value, prior, glyph]) =>
    `<div><dt>${icon(glyph)}${label}</dt><dd>${count.format(value)}${change(value, prior)}</dd></div>`).join('')}</dl>`;
}
