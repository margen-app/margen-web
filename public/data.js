export const estados={
  preparando:'En preparación',procesando:'Procesando',disponible:'Disponible',incompleto:'Incompleto',
  error:'Con error',en_lectura:'En lectura',leido:'Leído'
};
export const origenes={android:'Android',portal:'Portal',muestra:'Muestra'};
const field=(id,label,options={})=>({id,label,...options});
export const models={
  documentos:{name:'Biblioteca',entity:'Documento',count:'Documentos',icon:'library',description:'Administra los documentos importados y consulta su estado.',
    columns:[['titulo','Documento'],['formato_codigo','Formato'],['estado','Estado'],['actualizado_en','Actualización']],
    fields:[field('titulo','Título',{max:180}),field('formato_id','Formato',{relation:'formatos'}),field('estado','Estado',{options:['preparando','procesando','disponible','incompleto','error']})]},
  fragmentos:{name:'Fragmentos',entity:'Fragmento',count:'Fragmentos',icon:'file',description:'Gestiona los pasajes y su posición dentro de cada documento.',
    columns:[['seccion','Sección'],['documento_titulo','Documento'],['orden','Orden'],['texto','Texto']],
    fields:[field('documento_id','Documento',{relation:'documentos'}),field('seccion','Sección',{max:180}),field('orden','Orden',{min:1,max:1000000}),field('texto','Texto',{area:true,max:16000})]},
  progresos:{name:'Progreso de lectura',entity:'Progreso',count:'Progresos',icon:'bookmark',description:'Consulta el fragmento leído, su estado y los envíos recibidos desde Android.',
    columns:[['documento_titulo','Documento'],['fragmento_seccion','Fragmento'],['estado','Estado'],['origen','Origen'],['recibido_en','Recepción']],
    fields:[field('documento_id','Documento',{relation:'documentos'}),field('fragmento_id','Fragmento',{relation:'fragmentos'}),field('estado','Estado',{options:['en_lectura','leido']})]},
  repasos:{name:'Repasos',entity:'Repaso',count:'Repasos',icon:'review',description:'Consulta y administra los resultados de los repasos guardados.',
    columns:[['documento_titulo','Documento'],['fragmento_seccion','Fragmento'],['aciertos','Aciertos'],['creado_en','Registro']],
    fields:[field('progreso_id','Progreso leído',{relation:'progresos'}),field('aciertos','Aciertos',{min:0,max:3})]},
  formatos:{name:'Formatos',entity:'Formato',count:'Formatos',icon:'layers',description:'Mantén el catálogo de formatos de la biblioteca.',
    columns:[['codigo','Código'],['nombre','Formato'],['descripcion','Descripción'],['actualizado_en','Actualización']],
    fields:[field('codigo','Código',{max:12}),field('nombre','Nombre',{max:80}),field('descripcion','Descripción',{area:true,max:500,optional:true})]}
};

const paths={
  home:'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  users:'<circle cx="9" cy="7" r="3"/><path d="M3 21v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M16 4a3 3 0 0 1 0 6m1 4a5 5 0 0 1 4 5v2"/>',
  chart:'<path d="M3 3v17h18M8 16v-5m5 5V6m5 10V9"/>',
  library:'<path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l3-1 3 15-3 1z"/>',
  file:'<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10z"/><path d="M13 3v7h7M8 14h8M8 17h5"/>',
  bookmark:'<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z"/>',
  review:'<path d="M20 11a8 8 0 1 0-2 6m2-12v6h-6"/><path d="m8.5 12.5 2 2 4-4"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  code:'<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-2-14-4 18"/>',
  arrows:'<path d="M3 8h17m-5-5 5 5-5 5m6 3H4m5-5-5 5 5 5"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  up:'<path d="M7 17 17 7M7 7h10v10"/>',
  left:'<path d="M20 12H5m6-6-6 6 6 6"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  link:'<path d="M10 7 12 5a4 4 0 0 1 6 6l-2 2m-2 4-2 2a4 4 0 0 1-6-6l2-2m0 5 8-8"/>',
  edit:'<path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4"/>',
  trash:'<path d="M3 6h18M6 6l1 14h10l1-14M9 6V3h6v3m-5 4v6m4-6v6"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  phone:'<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17h2"/>'
};
export const icon=(key)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[key]||paths.file)+'</svg>';
export const navGroups=[
  ['General',[['inicio','Inicio','home']]],
  ['Administración',[['usuarios','Usuarios','users'],['estadisticas','Estadísticas','chart'],['preferencias','Géneros literarios','library']]],
  ['Colecciones',[['documentos','Biblioteca','library'],['fragmentos','Fragmentos','file'],['progresos','Progreso de lectura','bookmark'],['repasos','Repasos','review'],['formatos','Formatos','layers']]],
  ['Integración',[['sincronizacion','Sincronización','arrows'],['servicios','Servicios API','code']]]
];
