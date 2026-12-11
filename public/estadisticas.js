const count = new Intl.NumberFormat('es-PE');
const decimals = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat('es-PE', { notation: 'compact', maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 });
const difference = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'always' });
const dates = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const formatDate = day => dates.format(new Date(day + 'T00:00:00Z'));
const total = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
const minutes = seconds => decimals.format(seconds / 60) + ' min';
const share = (part, all) => all ? percent.format(part / all) : '—';
const ms = value => value === null ? '—' : count.format(value) + ' ms';
const titles = { pista: 'Pista', claro: 'Claro', explica: 'Explícalo tú', repaso: 'Repaso', speech: 'Audio en la nube' };
const modes = {
  lectura: { label: 'Lectura y escucha', lines: [['lectura', 'Lectura'], ['escucha', 'Escucha']], units: 'minutos', scale: 60 },
  actividad: { label: 'Lectores activos', lines: [['usuarios', 'Lectores activos']], units: 'cuentas', scale: 1 },
  importaciones: { label: 'Importaciones y repasos', lines: [['importaciones', 'Importaciones completadas'], ['repasos', 'Repasos completados']], units: 'registros', scale: 1 },
  servicios: { label: 'Solicitudes', lines: [['solicitudes', 'Solicitudes a proveedores']], units: 'solicitudes', scale: 1 },
  tokens: { label: 'Tokens', lines: [['tokens', 'Tokens informados']], units: 'tokens', scale: 1 }
};

function comparison(after, before) {
  if (before === after) return 'Sin variación';
  return before ? difference.format((after - before) / before) : 'Sin base previa';
}

function dailyChart(days, mode) {
  const { lines, units, scale } = modes[mode];
  const values = days.map(day => lines.map(([key]) => day[key] / scale));
  const max = Math.max(1, ...values.flat());
  const step = 10 ** Math.floor(Math.log10(max / 4));
  const cap = Math.ceil(max / (step * 4)) * step * 4;
  const left = 53, bottom = 191, top = 16, width = 739;
  const x = index => left + width * index / Math.max(1, days.length - 1);
  const y = value => bottom - (bottom - top) * value / cap;
  const guide = Array.from({length: 5}, (_, index) => {
    const amount = cap * index / 4;
    return `<path d="M${left} ${y(amount)}h${width}" class="analytics-guide"/><text x="${left - 8}" y="${y(amount) + 4}" text-anchor="end">${amount >= 1000 ? compact.format(amount) : decimals.format(amount)}</text>`;
  }).join('');
  const axes = Array.from({length: Math.min(days.length, 5)}, (_, index) => Math.round(index * (days.length - 1) / Math.max(1, Math.min(days.length, 5) - 1)));
  const series = lines.map(([, label], i) => {
    const coordinates = values.map((row, j) => `${x(j).toFixed(1)},${y(row[i]).toFixed(1)}`);
    return `<g data-series="${i}"><polygon class="analytics-fill" points="${left},${bottom} ${coordinates.join(' ')} ${left + width},${bottom}"/><polyline class="analytics-path" points="${coordinates.join(' ')}"/>${days.length <= 14 ? values.map((row, j) => `<circle cx="${x(j)}" cy="${y(row[i])}" r="3.5"><title>${formatDate(days[j].fecha)} · ${label} ${decimals.format(row[i])}</title></circle>`).join('') : ''}</g>`;
  }).join('');
  return `<div class="analytics-legend">${lines.map(([, label], i) => `<span data-series="${i}">${label}</span>`).join('')}<span class="analytics-units">${units}</span></div>
    <svg class="analytics-chart" viewBox="0 0 810 220" aria-hidden="true" focusable="false">${guide}${series}${axes.map((i, index) => `<text x="${x(i)}" y="212" text-anchor="${index === axes.length - 1 ? 'end' : 'middle'}">${formatDate(days[i].fecha)}</text>`).join('')}</svg>
    <details class="chart-data analytics-data"><summary>Ver cifras por día</summary><div class="analytics-table-wrap"><table><thead><tr><th scope="col">Fecha</th>${lines.map(([, label]) => `<th scope="col">${label} · ${units}</th>`).join('')}</tr></thead><tbody>${days.map((day, i) => `<tr><th scope="row">${formatDate(day.fecha)}</th>${values[i].map(value => `<td>${decimals.format(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}

export function createStatisticsPage({ main, api, e, icon, isProduction }) {
  const panel = (title, hint, body, modifier = '') => `<section class="panel analytics-panel ${modifier}"><div class="analytics-panel-title"><h2>${title}</h2><p>${hint}</p></div>${body}</section>`;
  const table = (label, columns, rows) => `<div class="analytics-table-wrap" tabindex="0" aria-label="${label}"><table aria-label="${label}"><thead><tr>${columns.map(column => `<th scope="col">${column}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map((cell,i) => i === 0 ? `<th scope="row">${cell}</th>` : `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const bars = (rows, suffix = '') => {
    if (!rows.some(row => row[1] > 0)) return '<p class="analytics-empty">Sin actividad registrada en este período.</p>';
    const max = Math.max(1, ...rows.map(row => row[1]));
    return `<ul class="analytics-bars">${rows.map(([label, value, kind]) => `<li><span>${label}</span><meter min="0" max="${max}" value="${value}" data-kind="${kind || 'lavender'}" aria-hidden="true"></meter><strong>${decimals.format(value)}${suffix}</strong></li>`).join('')}</ul>`;
  };
  const tile = ([label, value, display, before, tone, glyph]) => `<article class="analytics-kpi ${tone}"><div><span class="stat-icon">${icon(glyph)}</span><span class="analytics-delta" data-change="${Math.sign(value - before)}" aria-label="Variación frente al período anterior">${comparison(value, before)}</span></div><strong>${display}</strong><span>${label}</span></article>`;
  let period = 30;
  let mode = 'lectura';

  return async function statistics(signal) {
    main.innerHTML = `<div class="pagehead analytics-head"><div><p class="section-label">Actividad de Margen</p><h1>Estadísticas</h1><p>${isProduction() ? 'Actividad con consentimiento y uso de servicios del backend.' : 'Demostración con datos ficticios del contrato de Margen.'}</p></div><label class="home-period">${icon('clock')}<select aria-label="Período del informe"><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option></select></label></div><div data-report></div>`;
    const target = main.querySelector('[data-report]');
    const periodSelect = main.querySelector('select');
    periodSelect.value = String(period);
    let revision = 0;

    function render(stats) {
      const prior = stats.anterior;
      const attempts = total(stats.solicitudes,'total');
      const success = total(stats.solicitudes,'correctas');
      const measurement = attempts - total(stats.solicitudes,'sinMedicion');
      const imports = total(stats.formatos,'completas') + total(stats.formatos,'fallidas') + total(stats.formatos,'canceladas');
      const peak = stats.actividad.reduce((high, day) => day.usuarios > high.usuarios ? day : high);
      const metrics = [
        ['Lectores activos', stats.usuariosActivos, count.format(stats.usuariosActivos), prior.usuariosActivos, 'warm', 'users'],
        ['Sesiones de lectura', stats.sesionesLectura, count.format(stats.sesionesLectura), prior.sesionesLectura, 'lilac', 'bookmark'],
        ['Tiempo de lectura', stats.lectura, minutes(stats.lectura), prior.lectura, 'rose', 'library'],
        ['Tiempo de escucha', stats.escucha, minutes(stats.escucha), prior.escucha, 'neutral', 'phone'],
        ['Importaciones completadas', stats.importaciones, count.format(stats.importaciones), prior.importaciones, 'lilac', 'file'],
        ['Repasos completados', stats.repasos.completados, count.format(stats.repasos.completados), prior.repasos, 'rose', 'review'],
        ['Solicitudes a proveedores', attempts, count.format(attempts), prior.solicitudes, 'neutral', 'chart'],
        ['Tokens informados', stats.tokensInformados, count.format(stats.tokensInformados), prior.tokensInformados, 'warm', 'code']
      ];
      const importRows = stats.formatos.map(f => [e(f.formato), count.format(f.completas), count.format(f.fallidas), count.format(f.canceladas), minutes(f.lectura), minutes(f.escucha)]);
      const serviceRows = stats.solicitudes.map(r => [titles[r.accion] || e(r.accion), count.format(r.total), count.format(r.correctas), count.format(r.total-r.correctas), share(r.correctas,r.total), ms(r.latenciaMedia), ms(r.p95), r.tokens === null ? '—' : count.format(r.tokens), count.format(r.sinMedicion)]);
      target.innerHTML = `<div class="analytics-meta"><span>${formatDate(stats.desde)} – ${formatDate(stats.hasta)} · Hora de Lima</span><span>Variación frente al período anterior</span></div><div class="analytics-kpis" aria-label="Indicadores del período">${metrics.map(tile).join('')}</div>` +
        panel('Evolución diaria', 'Compara la actividad registrada a lo largo del período.', `<label class="metric-options">Serie <select aria-label="Serie de evolución">${Object.entries(modes).map(([key,item])=>`<option value="${key}">${item.label}</option>`).join('')}</select></label><div data-analytics-chart></div><div class="analytics-insights"><span><strong>${decimals.format(total(stats.actividad,'usuarios') / stats.actividad.length)}</strong> lectores activos por día en promedio</span><span><strong>${count.format(peak.usuarios)}</strong> ${peak.usuarios ? `lectores en el día de mayor actividad · ${formatDate(peak.fecha)}` : 'lectores registrados'}</span><span><strong>${count.format(stats.eventos)}</strong> eventos recibidos</span></div>`, 'analytics-trend') +
        `<div class="analytics-grid">${panel('Importaciones manuales', 'Resultados de archivos seleccionados por el lector.', bars([['Completadas',stats.importaciones,'green'],['Fallidas',total(stats.formatos,'fallidas'),'peach'],['Canceladas',total(stats.formatos,'canceladas'),'lavender']]) + `<p class="analytics-foot">Éxito de importación <strong>${share(stats.importaciones,imports)}</strong> · ${count.format(imports)} operaciones registradas · ${count.format(stats.ejemplos)} ejemplos completados aparte</p>`)}
        ${panel('Voces de lectura', 'Tiempo de reproducción efectivo por motor.', bars(stats.voces.map(row => [row.motor === 'native' ? 'Voz del iPhone' : 'Deepgram', Number((row.segundos/60).toFixed(1)), row.motor === 'native' ? 'lavender' : 'peach']), ' min') + `<p class="analytics-foot"><strong>${count.format(stats.sesionesEscucha)}</strong> sesiones de escucha. Los minutos de lectura y escucha pueden coincidir.</p>`)}
        ${panel('Repaso de secciones', 'Los inicios y cierres pueden ocurrir en períodos diferentes.', bars([['Iniciados',stats.repasos.iniciados,'lavender'],['Completados',stats.repasos.completados,'green']]) + `<p class="analytics-foot">Duración media al completar <strong>${stats.repasos.duracionMedia === null ? '—' : minutes(stats.repasos.duracionMedia)}</strong></p>`)}
        ${panel('Importaciones por lector', 'Hasta 10 lectores con importaciones manuales completadas.', bars(stats.importadores.map(row => [`<a href="#usuarios/${encodeURIComponent(row.id)}">${e(row.nombre)}</a>`,row.total,'peach'])))}</div>` +
        panel('Biblioteca y formatos', 'Operaciones de importación manual y tiempo de uso por formato.', table('Actividad por formato',['Formato','Completadas','Fallidas','Canceladas','Lectura','Escucha'],importRows)) +
        panel('Pista, Claro, Explícalo tú, Repaso y voz', 'Intentos de proveedor, incluidas solicitudes sin cuenta asociada.', `<div class="analytics-insights analytics-provider"><span><strong>${share(success,attempts)}</strong> solicitudes exitosas</span><span><strong>${count.format(stats.sinCuenta)}</strong> sin cuenta asociada</span><span><strong>${share(measurement,attempts)}</strong> con tokens reportados</span></div>` + table('Rendimiento por función',['Función','Solicitudes','Exitosas','Sin éxito','Éxito','Latencia media','P95','Tokens','Sin medición de tokens'],serviceRows) + '<p class="analytics-foot">El P95 indica el tiempo en el que se completó aproximadamente el 95 % de los intentos. Los reintentos cuentan como nuevas solicitudes.</p>');
      const series = target.querySelector('[aria-label="Serie de evolución"]');
      series.value = mode;
      const draw = () => { target.querySelector('[data-analytics-chart]').innerHTML = dailyChart(stats.actividad,mode); };
      series.onchange = () => { mode = series.value; draw(); };
      draw();
    }

    async function refresh() {
      const version = ++revision;
      target.innerHTML = '<p class="loading" role="status">Cargando estadísticas…</p>';
      try {
        const {datos} = await api('estadisticas?dias='+period,{signal});
        if(!signal.aborted && version === revision) render(datos);
      } catch(error) {
        if(signal.aborted || version !== revision) return;
        if(error.status === 401) throw error;
        target.innerHTML = `<p class="failure" role="alert">${e(error.message)}</p>`;
      }
    }
    periodSelect.onchange = () => { period = Number(periodSelect.value); refresh().catch(error => { target.textContent = error.message; }); };
    await refresh();
  };
}
