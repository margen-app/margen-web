import { adoption, createReport, formats, sum, totals } from './graficos.js';

const events = {
  app_active: ['Apertura de la app', 'phone'],
  import_finished: ['Importación registrada', 'library'],
  reading_interval: ['Intervalo de lectura', 'book'],
  listening_interval: ['Intervalo de escucha', 'headphones'],
  review_started: ['Repaso iniciado', 'bookmark'],
  review_completed: ['Repaso completado', 'review'],
  help_shown: ['Ayuda mostrada', 'hint']
};

export function createHomePage({ main, api, e, icon, date, empty, models, estados, origenes, linkTo, label, context }) {
  const report = createReport({ main, api, e, overview: true });

  function recentActivity(summary) {
    const live = summary.demo === false;
    const rows = summary.actividad.map(row => {
      if (live) {
        const [name, glyph] = events[row.tipo] || ['Actividad registrada', 'chart'];
        return `<div class="event"><span class="stat-icon">${icon(glyph)}</span>
          <strong class="event-title">${name}</strong><time datetime="${e(row.fecha)}">${e(date(row.fecha))}</time></div>`;
      }
      const key = row.coleccion;
      const kind = key === 'documentos' ? 'Documento' : key === 'progresos' ? 'Progreso de lectura' : 'Repaso';
      const info = key === 'documentos' ? estados[row.estado] : key === 'progresos' ? origenes[row.origen] : context(row);
      return `<a class="event" href="${linkTo(key, row)}"><span class="stat-icon">${icon(models[key].icon)}</span>
        <div><span class="event-title">${e(label(row))}</span><span class="event-note">${e(kind)}${info ? ' · ' + e(info) : ''}</span></div>
        <time datetime="${e(row.actualizado_en)}">${e(date(row.actualizado_en))}</time></a>`;
    }).join('');
    const destination = live ? '#usuarios' : '#sincronizacion';
    return `<section class="panel report-panel recent">
      <div class="chart-heading"><h2>Actividad reciente</h2>
        <a href="${destination}" class="text-link">${live ? 'Ver usuarios' : 'Ver sincronización'} ${icon('up')}</a>
      </div>${rows || empty('Todavía no hay actividad', 'Aquí aparecerán los registros más recientes.')}
    </section>`;
  }

  return async function home(signal) {
    const { datos: summary } = await api('resumen', { signal });
    if (signal.aborted) return;
    const recent = recentActivity(summary);
    await report(signal, (stats, chart) => {
      const prior = stats.anterior;
      return `<div class="report-grid lead">${chart}${formats(stats, true)}</div>
        <div class="report-grid">${adoption(stats)}${recent}</div>
        ${totals([
          ['Importaciones manuales', stats.importaciones, prior.importaciones, 'library'],
          ['Eventos registrados', stats.eventos, prior.eventos, 'chart'],
          ['Solicitudes a proveedores', sum(stats.solicitudes, 'total'), prior.solicitudes, 'arrows'],
          ['Tokens informados', stats.tokensInformados, prior.tokensInformados, 'code']
        ])}`;
    });
  };
}
