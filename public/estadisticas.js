import { icon } from './data.js';
import {
  adoption, bar, change, count, createReport, decimal, formatDate, formats,
  minutes, share, sum, table, totals, voicePanel
} from './graficos.js';

const titles = { pista: 'Pista', claro: 'Claro', explica: 'Explícalo tú', repaso: 'Repaso', speech: 'Audio en la nube' };
const ms = value => value === null ? '—' : count.format(value) + ' ms';

function readingStats(stats) {
  const peak = stats.actividad.reduce((high, day) => day.usuarios > high.usuarios ? day : high);
  const average = sum(stats.actividad, 'usuarios') / stats.actividad.length;
  return `<section class="panel report-panel habits">
    <div class="chart-heading"><h2>Hábitos de lectura</h2></div>
    <p class="caption">Los lectores activos registraron tiempo de lectura o escucha. Ambos tiempos pueden coincidir.</p>
    <dl class="fact-grid">
      <div><dt>Días con actividad</dt><dd>${stats.diasLectura} de ${stats.actividad.length}</dd></div>
      <div><dt>Última lectura o escucha</dt><dd>${formatDate(stats.ultimaLectura)}</dd></div>
      <div><dt>Lectores por día</dt><dd>${decimal.format(average)}</dd></div>
      <div><dt>Máximo diario</dt><dd>${count.format(peak.usuarios)}${peak.usuarios ? ` <small>· ${formatDate(peak.fecha)}</small>` : ''}</dd></div>
    </dl>
  </section>`;
}

function cohortPanel(cohorts) {
  const rows = [
    ['Primera lectura o escucha', cohorts.primeraLectura, 'purple'],
    ['Retorno en la segunda semana', cohorts.segundaSemana, 'orange'],
    ['Documentos retomados', cohorts.documentosRetomados, 'mint'],
    ['Repasos completados', cohorts.finalizacionRepaso, 'blue']
  ];
  return `<section class="panel report-panel cohorts">
    <div class="chart-heading"><h2>Retención y progreso</h2></div>
    <p class="caption">Resultados agrupados por fecha de inicio.</p>
    <div class="gauges">${rows.map(([label, { total, base }, tone]) =>
      `<div><div class="gauge"><svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="43"/>
        ${total ? `<circle cx="50" cy="50" r="43" data-tone="${tone}" pathLength="100" stroke-dasharray="${100 * total / base} 100"/>` : ''}
      </svg><strong>${share(total, base)}</strong></div>
      <span>${label}</span><small>${base ? count.format(total) + ' de ' + count.format(base) : 'Sin datos suficientes'}</small></div>`
    ).join('')}</div>
    <details class="metric-notes"><summary>Cómo se calculan las tasas</summary>
      <p>La primera lectura o escucha se mide durante los 7 días desde el primer consentimiento observado. El retorno se mide entre los días 7 y 13 desde la primera actividad. Ambas tasas requieren la ventana completa.</p>
      <p>Un documento se retoma si vuelve a usarse en otro día durante los 7 días siguientes. Un repaso se completa si el mismo intento registra un cierre posterior. Ambos usan referencias vinculables y el seguimiento disponible hasta hoy.</p>
    </details>
  </section>`;
}

function reviews(stats) {
  const { iniciados, completados, duracionMedia } = stats.repasos;
  const max = Math.max(iniciados, completados);
  return `<section class="panel report-panel reviews">
    <div class="chart-heading"><h2>Repasos de secciones</h2>${icon('review')}</div>
    <p class="caption">Inicios y cierres registrados en el período.</p>
    <ul class="measure-list">
      <li>Iniciados ${bar(iniciados, max, 'purple')}<b>${count.format(iniciados)}</b></li>
      <li>Completados ${bar(completados, max, 'mint')}<b>${count.format(completados)}</b></li>
    </ul>
    <p class="caption">Duración media al completar <b>${minutes(duracionMedia)}</b></p>
  </section>`;
}

function library(stats, e) {
  const failed = sum(stats.formatos, 'fallidas');
  const cancelled = sum(stats.formatos, 'canceladas');
  const imports = stats.importaciones + failed + cancelled;
  const breakdown = stats.formatos.map(row => [
    e(row.formato), count.format(row.completas), count.format(row.fallidas), count.format(row.canceladas),
    minutes(row.lectura), minutes(row.escucha)
  ]);
  const mostImports = Math.max(1, ...stats.importadores.map(row => row.total));
  const rankings = stats.importadores.map(row =>
    `<li><a href="#usuarios/${encodeURIComponent(row.id)}">${e(row.nombre)} ${icon('up')}</a>
      ${bar(row.total, mostImports, 'purple')}<b>${count.format(row.total)}</b></li>`).join('');
  return `<div class="report-grid lead">
    <section class="panel report-panel">
      <div class="chart-heading"><h2>Biblioteca y formatos</h2></div>
      <dl class="facts">
        <div><dt>Importaciones manuales</dt><dd>${count.format(imports)}</dd></div>
        <div><dt>Éxito de importación</dt><dd>${share(stats.importaciones, imports)}</dd></div>
        <div><dt>Ejemplos completados</dt><dd>${count.format(stats.ejemplos)}</dd></div>
      </dl>
      ${table('Operaciones manuales y tiempos por formato', ['Formato', 'Completadas', 'Fallidas', 'Canceladas', 'Lectura', 'Escucha'], breakdown)}
    </section>${formats(stats)}
  </div>
  <div class="report-grid">
    <section class="panel report-panel">
      <div class="chart-heading"><h2>De la importación a la lectura</h2></div>
      <p class="caption">Documentos importados con actividad de lectura o escucha, incluidos los ejemplos.</p>
      <ul class="conversion">${stats.cohortes.conversion.map(({ formato, total, base }) =>
        `<li><b>${e(formato)}</b><span>${count.format(total)} de ${count.format(base)}</span>
          <b>${share(total, base)}</b>${bar(total, base, 'mint')}</li>`).join('')}</ul>
      <p class="caption">Incluye documentos con referencia y lecturas iniciadas mientras terminaba la importación.</p>
    </section>
    <section class="panel report-panel rankings">
      <div class="chart-heading"><h2>Importaciones por lector</h2></div>
      <p class="caption">Hasta 10 lectores con más importaciones manuales completadas.</p>
      ${rankings ? `<ol class="measure-list">${rankings}</ol>` : '<p class="empty">Sin importaciones en este período.</p>'}
    </section>
  </div>`;
}

function providerPanel(stats, e) {
  const attempts = sum(stats.solicitudes, 'total');
  const success = sum(stats.solicitudes, 'correctas');
  const measurement = attempts - sum(stats.solicitudes, 'sinMedicion');
  const rows = stats.solicitudes.map(row => [
    titles[row.accion] || e(row.accion), count.format(row.total), count.format(row.correctas), count.format(row.total - row.correctas),
    `<div class="success-rate">${bar(row.correctas, row.total, 'mint')}${share(row.correctas, row.total)}</div>`,
    ms(row.latenciaMedia), ms(row.p95), row.tokens === null ? '—' : count.format(row.tokens), count.format(row.sinMedicion)
  ]);
  return `<section class="panel report-panel providers">
    <div class="chart-heading"><h2>Servicios de IA y voz</h2>
      <a class="text-link" href="#servicios">Servicios API ${icon('up')}</a>
    </div>
    <dl class="facts">
      <div><dt>Solicitudes</dt><dd>${count.format(attempts)} ${change(attempts, stats.anterior.solicitudes)}</dd></div>
      <div><dt>Exitosas</dt><dd>${share(success, attempts)}</dd></div>
      <div><dt>Sin cuenta asociada</dt><dd>${count.format(stats.sinCuenta)}</dd></div>
      <div><dt>Con tokens reportados</dt><dd>${share(measurement, attempts)}</dd></div>
    </dl>
    ${table('Rendimiento por función', ['Función','Solicitudes','Exitosas','Sin éxito','Éxito','Latencia media','P95','Tokens','Sin medición de tokens'], rows)}
    <p class="caption">El P95 indica el tiempo en el que terminó el 95 % de los intentos. Cada reintento cuenta como una solicitud.</p>
  </section>`;
}

export function createStatisticsPage({ main, api, e }) {
  const report = createReport({ main, api, e });
  return signal => report(signal, (stats, chart) => {
    const prior = stats.anterior;
    return `<div class="report-grid lead">${chart}${voicePanel(stats)}</div>
      ${totals([
        ['Sesiones de lectura', stats.sesionesLectura, prior.sesionesLectura, 'book'],
        ['Sesiones de escucha', stats.sesionesEscucha, prior.sesionesEscucha, 'headphones'],
        ['Eventos registrados', stats.eventos, prior.eventos, 'chart'],
        ['Tokens informados', stats.tokensInformados, prior.tokensInformados, 'code']
      ])}
      <div class="report-grid">${readingStats(stats)}${reviews(stats)}</div>
      <div class="report-grid">${adoption(stats)}${cohortPanel(stats.cohortes)}</div>
      ${library(stats, e)}
      ${providerPanel(stats, e)}`;
  });
}
