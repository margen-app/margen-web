import { estados, origenes, models, icon, navGroups } from './data.js';
import { createAccountPages } from './cuentas.js';
import { createHomePage } from './inicio.js';
import { createStatisticsPage } from './estadisticas.js';

const main=document.querySelector('main');
const nav=document.querySelector('#navigation');
const quickNav=document.querySelector('#nav-quick');
const apiShortcut=document.querySelector('.top-shortcut');
const accessPreview=document.querySelector('.portal-access');
const signout=document.querySelector('#signout');
const dialog=document.querySelector('#dialog');
const toastBox=document.querySelector('#toast');
const menu=document.querySelector('#menu');
const popover=document.querySelector('#nav-popover');
const shade=document.querySelector('.nav-shade');
let revision=0;
let requestContext;
let toastTimer;
let focusAfterDialog;
let token=sessionStorage.getItem('margen-admin-key')||'';
let production=false;
let operator=null;
const listingState=new Map();
const navigation=navGroups.flatMap(([,entries])=>entries);
const quickDestinations=['inicio','usuarios','estadisticas','documentos'];
const stamp=new Intl.DateTimeFormat('es-PE',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'America/Lima'});
const e=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const date=value=>value?stamp.format(new Date(value)):'—';
const href=(key,id='',mode='')=>'#'+key+(id?'/'+encodeURIComponent(id):'')+(mode?'/'+mode:'');
const badge=(value)=>'<span class="badge" data-tone="'+e(value)+'">'+e(estados[value]||origenes[value]||value)+'</span>';
const buttons={link:(label,to,kind='secondary',glyph='')=>'<a class="btn '+kind+'" href="'+to+'">'+(glyph?icon(glyph):'')+e(label)+'</a>',
  action:(label,action,kind='secondary',glyph='')=>'<button type="button" class="btn '+kind+'" data-action="'+action+'">'+(glyph?icon(glyph):'')+e(label)+'</button>'};

async function api(path, options={}) {
  const method=options.method||'GET';
  const response=await fetch('/api/v1/'+path,{
    method, signal:options.signal,
    headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(!production&&token?{Authorization:'Bearer '+token}:{})},
    body:options.body?JSON.stringify(options.body):undefined
  });
  const payload=await response.json();
  if(!response.ok){
    const error=new Error(payload.error?.mensaje||'No se pudo completar la operación.');
    error.status=response.status;
    error.fields=payload.error?.campos||{};
    throw error;
  }
  return payload;
}

const idOf=value=>encodeURIComponent(value);
const linkTo=(key,row)=>href(key,row.id);
const label=(row)=>row.titulo||row.seccion||row.documento_titulo||row.nombre||row.id;
const context=(row)=>row.fragmento_seccion||row.seccion||row.documento_titulo||'';
const valueCell=(row,key)=>{
  if(['estado','origen'].includes(key)) return badge(row[key]);
  if(key.endsWith('_en')) return row[key]?'<time datetime="'+e(row[key])+'">'+e(date(row[key]))+'</time>':'—';
  if(key==='aciertos') return e(row.aciertos)+' de 3';
  if(key==='texto') return e(row.texto.length>102?row.texto.slice(0,102)+'…':row.texto);
  return e(row[key]??'—');
};
const empty=(message,detail='')=>'<div class="empty"><span class="stat-icon">'+icon('library')+'</span><strong>'+e(message)+'</strong><p>'+e(detail)+'</p></div>';
const head=(title,desc,actions='',tag='')=>'<div class="pagehead"><div>'+(tag?'<p class="section-label">'+e(tag)+'</p>':'')+'<h1>'+e(title)+'</h1><p>'+e(desc)+'</p></div>'+actions+'</div>';
const notify=message=>{
  clearTimeout(toastTimer);
  toastBox.hidden=false;
  toastBox.textContent=message;
  toastTimer=setTimeout(()=>toastBox.hidden=true,4500);
};

function toggleMenu(open){
  popover.hidden=!open;
  shade.hidden=!open;
  menu.setAttribute('aria-expanded',String(open));
  menu.setAttribute('aria-label',open?'Cerrar navegación':'Abrir navegación');
  if(open) (nav.querySelector('[aria-current]')||nav.querySelector('a'))?.focus();
}
menu.innerHTML=icon('menu')+'<span>Más</span>';
menu.onclick=()=>toggleMenu(shade.hidden);
shade.onclick=()=>{toggleMenu(false);menu.focus();};
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!shade.hidden){toggleMenu(false);menu.focus();}
});
document.querySelector('#external-icon').innerHTML=icon('up');
document.querySelector('.skip').addEventListener('click',event=>{event.preventDefault();main.focus();});
dialog.addEventListener('close',()=>focusAfterDialog?.isConnected&&focusAfterDialog.focus());
function openDialog(title,body){
  focusAfterDialog=document.activeElement;
  dialog.innerHTML='<div class="dialog-head"><h2 id="dialog-title">'+e(title)+'</h2><button class="icon-btn" type="button" data-close aria-label="Cerrar">'+icon('close')+'</button></div>'+body;
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.showModal();
}

const accountPages=createAccountPages({main,api,e,icon,buttons,head,date,empty,dialog,openDialog,notify,isProduction:()=>production});
const homePage=createHomePage({main,api,e,icon,buttons,date,empty,models,estados,origenes,linkTo,label,context});
const statisticsPage=createStatisticsPage({main,api,e,icon,isProduction:()=>production});

function frame(key){
  const visible=([id])=>!production||['inicio','usuarios','estadisticas','servicios'].includes(id);
  nav.innerHTML=navGroups.map(([name,links])=>[name,links.filter(visible)]).filter(([,links])=>links.length).map(([name,links])=>
    '<div class="nav-group"><p class="nav-label">'+e(name)+'</p>'+links.map(([id,text,glyph])=>'<a class="nav-link" href="#'+id+'" '+(key===id?'aria-current="page"':'')+'>'+icon(glyph)+e(text)+'<span class="nav-tail">'+icon('chevron')+'</span></a>').join('')+'</div>').join('');
  quickNav.innerHTML=quickDestinations.filter(id=>visible([id])).map(id=>{
    const [,label]=navigation.find(entry=>entry[0]===id);
    return '<a href="#'+id+'" '+(key===id?'aria-current="page"':'')+'>'+e(label)+'</a>';
  }).join('');
  if(key==='servicios')apiShortcut.setAttribute('aria-current','page');
  else apiShortcut.removeAttribute('aria-current');
  document.title=(navigation.find(([id])=>id===key)?.[1]||'Inicio')+' · Margen Administración';
  quickNav.hidden=menu.hidden=apiShortcut.hidden=production&&!operator;
  accessPreview.hidden=production||key==='acceso';
  signout.hidden=!production||!operator;
  toggleMenu(false);
}

function renderTable(rows,key){
  if(!rows.length)return empty('No encontramos registros','Prueba otra búsqueda o crea un registro.');
  const model=models[key], cols=model.columns;
  return '<div class="table-wrap"><table aria-label="'+e(model.name)+'"><thead><tr>'+cols.map(([,title])=>'<th scope="col">'+e(title)+'</th>').join('')+'<th scope="col">Abrir</th></tr></thead><tbody>'+
    rows.map(row=>'<tr>'+cols.map(([field,title],i)=>'<td data-label="'+e(title)+'">'+(i===0?'<a class="tr-link" href="'+linkTo(key,row)+'">'+valueCell(row,field)+'</a>':valueCell(row,field))+'</td>').join('')+
      '<td><a class="table-action icon-btn" href="'+linkTo(key,row)+'" aria-label="Abrir '+e(label(row))+'">'+icon('up')+'</a></td></tr>').join('')+'</tbody></table></div>';
}

async function listing(route,key,signal) {
  const model=models[key];
  const onlySync=route==='sincronizacion';
  const saved=listingState.get(route)||{q:'',page:1,origin:''};
  listingState.set(route,saved);
  main.innerHTML=(onlySync?head('Sincronización','Consulta los progresos de lectura que el servidor recibió desde Android.',buttons.action('Simular envío Android','demo','orange','phone'),'Integración'):
    head(model.name,model.description,buttons.link(key==='progresos'?'Nuevo progreso':'Nuevo '+model.entity.toLowerCase(),href(key,'nuevo'),'orange','plus'),'Colecciones'))+
    (onlySync?'<div class="sync-info"><p>La recepción se registra al aceptar el envío. El botón de demostración envía un progreso de muestra a la misma API que usa Android.</p>'+buttons.link('Ver contrato','#servicios','secondary','code')+'</div>':'')+
    '<section class="panel"><div class="toolbar"><label class="search">'+icon('search')+'<input type="search" aria-label="Buscar registros" placeholder="Buscar registros" maxlength="180" value="'+e(saved.q)+'"></label><div class="filters">'+
    (key==='progresos'&&!onlySync?'<select id="origin-filter" aria-label="Filtrar por origen"><option value="">Todos los orígenes</option>'+Object.entries(origenes).map(([id,text])=>'<option value="'+id+'"'+(saved.origin===id?' selected':'')+'>'+e(text)+'</option>').join('')+'</select>':'')+
    '<span class="rowcount" role="status"></span></div></div><div id="records"><p class="loading" role="status">Cargando registros…</p></div></section>';
  const input=main.querySelector('input'), count=main.querySelector('.rowcount'), records=main.querySelector('#records');
  let serial=0, debounce;
  async function refresh(){
    const version=++serial;
    const params=new URLSearchParams({q:saved.q,pagina:saved.page,limite:'10'});
    if(onlySync||saved.origin)params.set('origen',onlySync?'android':saved.origin);
    try {
      const result=await api(key+'?'+params,{signal});
      if(version!==serial||signal.aborted)return;
      const max=Math.max(1,Math.ceil(result.total/result.limite));
      if(saved.page>max){saved.page=max;return refresh();}
      count.textContent=result.total===1?'1 registro':result.total+' registros';
      records.innerHTML=renderTable(result.datos,key)+(max>1?'<div class="pagination"><button type="button" class="btn secondary" data-step="-1" '+(saved.page===1?'disabled':'')+'>Anterior</button><span>Página '+saved.page+' de '+max+
        '</span><button type="button" class="btn secondary" data-step="1" '+(saved.page===max?'disabled':'')+'>Siguiente</button></div>':'');
      records.querySelectorAll('[data-step]').forEach(btn=>btn.onclick=()=>{saved.page+=Number(btn.dataset.step);refresh();});
    } catch(error){
      if(signal.aborted||version!==serial)return;
      if(error.status===401) return credentials();
      records.innerHTML='<p class="failure" role="alert">'+e(error.message)+'</p>';
    }
  }
  input.addEventListener('input',()=>{
    saved.q=input.value;
    saved.page=1;
    serial++;
    clearTimeout(debounce);
    debounce=setTimeout(refresh,180);
  });
  const origin=main.querySelector('#origin-filter');
  if(origin)origin.onchange=()=>{saved.origin=origin.value;saved.page=1;refresh();};
  if(onlySync) main.querySelector('[data-action="demo"]').onclick=demo;
  await refresh();
}

async function all(key,signal){
  const rows=[];
  for(let p=1;;p++){
    const result=await api(key+'?limite=250&pagina='+p,{signal});
    rows.push(...result.datos);
    if(rows.length>=result.total || !result.datos.length)return rows;
  }
}
function optionName(field,row){
  if(field.relation==='formatos')return row.codigo+' · '+row.nombre;
  if(field.relation==='documentos')return row.titulo;
  if(field.relation==='fragmentos')return row.orden+' · '+row.seccion;
  return row.documento_titulo+' · '+row.fragmento_seccion+' · '+origenes[row.origen]+' · '+date(row.creado_en);
}
function optionsFor(field,options,current,documentId){
  const allowed=options.filter(row=>field.relation!=='fragmentos'||row.documento_id===documentId)
    .filter(row=>field.relation!=='progresos'||row.estado==='leido'||row.id===current);
  return '<option value="">Selecciona '+e(field.label.toLowerCase())+'</option>'+allowed.map(row=>
    '<option value="'+e(row.id)+'"'+(row.id===current?' selected':'')+'>'+e(optionName(field,row))+'</option>').join('');
}

async function formView(key,row,signal){
  const editing=Boolean(row), model=models[key], data=row||{};
  const relationPairs=await Promise.all(model.fields.filter(field=>field.relation).map(async field=>[field.id,await all(field.relation,signal)]));
  if(signal.aborted)return;
  const relations=Object.fromEntries(relationPairs);
  const locked=key==='progresos'&&data.origen==='android';
  main.innerHTML=buttons.link('Volver',editing?linkTo(key,row):href(key),'link back','left')+
    head((editing?'Editar ':'Nuevo ')+model.entity.toLowerCase(),editing?e(label(row)):'Completa los datos del registro.')+
    '<form class="panel form" id="editor"><div class="form-grid">'+model.fields.map(field=>{
      const id=field.id,val=data[id]??'', lockedRelation=locked&&field.relation;
      const attrs=' id="'+id+'" name="'+id+'" '+(!field.optional?'required ':'')+'aria-describedby="error-'+id+'" '+(lockedRelation?'disabled':'');
      let control;
      if(field.relation)control='<select'+attrs+'>'+optionsFor(field,relations[id],val,data.documento_id)+'</select>';
      else if(field.options)control='<select'+attrs+'><option value="">Selecciona un estado</option>'+field.options.map(value=>'<option value="'+value+'"'+(value===val?' selected':'')+'>'+e(estados[value])+'</option>').join('')+'</select>';
      else if(field.area)control='<textarea'+attrs+' maxlength="'+field.max+'">'+e(val)+'</textarea>';
      else if(Number.isInteger(field.min))control='<input'+attrs+' type="number" min="'+field.min+'" max="'+field.max+'" step="1" value="'+e(val)+'">';
      else control='<input'+attrs+' maxlength="'+field.max+'" value="'+e(val)+'">';
      return '<div class="field '+(field.area?'wide':'')+'"><label for="'+id+'">'+e(field.label)+(field.optional?' (opcional)':'')+'</label>'+control+'<span class="field-error" id="error-'+id+'"></span></div>';
    }).join('')+'</div>'+(locked?'<p class="note">El documento y el fragmento provienen del envío original de Android.</p>':'')+
    '<p class="form-error" role="alert"></p><div class="form-actions"><button type="submit" class="btn primary">Guardar cambios</button>'+
    buttons.link('Cancelar',editing?linkTo(key,row):href(key))+'</div></form>';
  const form=main.querySelector('form');
  const documentField=form.elements.documento_id;
  const fragmentField=form.elements.fragmento_id;
  if(fragmentField&&documentField&&!locked)documentField.onchange=()=>{
    fragmentField.innerHTML=optionsFor(model.fields.find(field=>field.id==='fragmento_id'),relations.fragmento_id,fragmentField.value,documentField.value);
  };
  for(const input of form.querySelectorAll('input, select, textarea')){
    input.addEventListener('invalid',()=>input.setCustomValidity(input.validity.valueMissing?'Completa este campo.':input.validity.rangeOverflow||input.validity.rangeUnderflow?'Usa un número dentro del rango indicado.':'Ingresa un valor válido.'));
    input.addEventListener('input',()=>input.setCustomValidity(''));
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    const errorText=form.querySelector('.form-error'), submit=form.querySelector('[type="submit"]');
    const body={};
    for(const field of model.fields){
      const control=form.elements[field.id];
      if(control.disabled)continue;
      control.removeAttribute('aria-invalid');
      form.querySelector('#error-'+field.id).textContent='';
      body[field.id]=Number.isInteger(field.min)?Number(control.value):control.value;
    }
    errorText.textContent='';
    submit.disabled=true;
    try{
      const saved=await api(key+(editing?'/'+idOf(row.id):''),{method:editing?'PATCH':'POST',body});
      if(signal.aborted)return;
      notify('Cambios guardados.');
      location.hash=linkTo(key,saved.datos);
    }catch(error){
      if(signal.aborted)return;
      for(const [field,message] of Object.entries(error.fields||{})){
        form.elements[field]?.setAttribute('aria-invalid','true');
        const slot=form.querySelector('#error-'+field);
        if(slot)slot.textContent=message;
      }
      errorText.textContent=error.message;
      form.querySelector('[aria-invalid]')?.focus();
    }finally{submit.disabled=false;}
  };
}

const itemDetail=(name,value,wide=false)=>'<div class="detail-item'+(wide?' wide':'')+'"><dt>'+e(name)+'</dt><dd>'+value+'</dd></div>';
function detailView(key,row){
  const model=models[key], fields=model.fields.map(field=>{
    const val=field.relation?{
      formatos:[row.formato_id,row.formato_codigo+' · '+row.formato_nombre],
      documentos:[row.documento_id,row.documento_titulo],
      fragmentos:[row.fragmento_id,row.fragmento_seccion],
      progresos:[row.progreso_id,row.documento_titulo+' · '+row.fragmento_seccion]
    }[field.relation]:null;
    const value=val?buttons.link(val[1],href(field.relation,val[0]),'link'):field.id==='texto'?e(row.texto):valueCell(row,field.id);
    return itemDetail(field.label,value,field.id==='texto');
  });
  if(key==='progresos'){
    fields.push(itemDetail('Origen',valueCell(row,'origen')),itemDetail('Recibido por el servidor',valueCell(row,'recibido_en')),
      itemDetail('Identificador Android',e(row.id_cliente||'—')));
  }
  fields.push(itemDetail('Identificador',e(row.id)),itemDetail('Última actualización',valueCell(row,'actualizado_en')));
  main.innerHTML=buttons.link(key==='progresos'&&row.origen==='android'?'Volver a Sincronización':'Volver a '+model.name,
    key==='progresos'&&row.origen==='android'?'#sincronizacion':href(key),'link back','left')+
    head(label(row),model.entity,buttons.link('Editar',href(key,row.id,'editar'),'orange','edit'))+
    '<section class="panel detail" aria-label="Detalle del registro"><dl class="details-grid">'+fields.join('')+'</dl><div class="detail-actions">'+buttons.action('Eliminar registro','delete','secondary','trash')+'</div></section>';
  main.querySelector('[data-action="delete"]').onclick=()=>{
    openDialog('¿Eliminar este registro?','<p class="note">'+e(label(row))+'. Esta acción es permanente.</p><p class="form-error" role="alert"></p><div class="dialog-actions">'+
      buttons.action('Cancelar','cancel')+buttons.action('Eliminar','confirm','danger','trash')+'</div>');
    const cancel=dialog.querySelector('[data-action="cancel"]'), confirm=dialog.querySelector('[data-action="confirm"]');
    cancel.onclick=()=>dialog.close();
    cancel.focus();
    confirm.onclick=async ()=>{
      confirm.disabled=true;
      try {await api(key+'/'+idOf(row.id),{method:'DELETE'});dialog.close();notify('Registro eliminado.');location.hash=href(key);}
      catch(error){dialog.querySelector('.form-error').textContent=error.message;}
      finally{confirm.disabled=false;}
    };
  };
}

async function demo(){
  openDialog('Simular un envío de Android','<p class="note">Se enviará un progreso de lectura de muestra con un identificador nuevo. Puedes abrir el registro al recibir el acuse del servidor.</p><p class="form-error" role="alert"></p><div class="dialog-actions">'+
    buttons.action('Cancelar','cancel')+buttons.action('Enviar progreso','submit-demo','orange','phone')+'</div>');
  const cancel=dialog.querySelector('[data-action="cancel"]'), submit=dialog.querySelector('[data-action="submit-demo"]');
  cancel.onclick=()=>dialog.close();
  cancel.focus();
  let submission;
  submit.onclick=async ()=>{
    submit.disabled=true;
    const feedback=dialog.querySelector('.form-error');
    feedback.textContent='';
    try{
      if(!submission){
        const fragments=await all('fragmentos');
        const part=fragments.find(row=>row.id==='ideas-intro')||fragments[0];
        if(!part)throw new Error('Crea un documento y un fragmento antes de simular un envío.');
        submission={id_cliente:crypto.randomUUID(),documento_id:part.documento_id,fragmento_id:part.id,estado:'en_lectura'};
      }
      const saved=await api('sincronizacion/progresos',{method:'POST',body:submission});
      if(!dialog.open)return;
      dialog.close();
      notify('El servidor recibió el progreso.');
      location.hash=href('progresos',saved.datos.id);
    } catch(error){feedback.textContent=error.message;}
    finally{submit.disabled=false;}
  };
}

function docs(){
  if(production){
    const paths=[['GET','/sesion','Consultar la sesión del operador.'],['POST','/sesion','Ingresar con Supabase Auth.'],['DELETE','/sesion','Cerrar la sesión web.'],
      ['GET','/resumen','Consultar actividad con consentimiento.'],['GET','/estadisticas','Obtener métricas agregadas.'],['GET','/usuarios','Buscar cuentas registradas en Margen.'],
      ['GET','/usuarios/{id}','Consultar una cuenta y su estado.'],['POST','/usuarios/{id}/moderacion','Cambiar el acceso a través del backend de Margen.']];
    main.innerHTML=head('Servicios API','El panel usa Supabase Auth, el backend de Margen y PostgreSQL en Railway.')+
      '<section class="panel copy-panel"><h2>Rutas del panel</h2><div class="table-wrap"><table class="api-table"><thead><tr><th>Método</th><th>Ruta</th><th>Operación</th></tr></thead><tbody>'+
      paths.map(([method,path,usage])=>`<tr><td class="method">${e(method)}</td><td data-label="Ruta"><code>/api/v1${e(path)}</code></td><td>${e(usage)}</td></tr>`).join('')+'</tbody></table></div></section>';
    return;
  }
  const payload={id_cliente:'8b6856c1-b623-453b-8afd-1cca91c70b3c',documento_id:'ideas',fragmento_id:'ideas-intro',estado:'en_lectura'};
  const ack={datos:{id:'fb7a6240-a423-4dd8-8517-ce34ab403e15',id_cliente:payload.id_cliente,recibido_en:'2026-12-07T16:24:17.051Z',origen:'android',sincronizado:true,duplicado:false}};
  const rows=[
    ['GET','/{colección}','Listar con q, pagina, limite y, para progresos, origen.'],
    ['GET','/{colección}/{id}','Consultar un registro.'],
    ['POST','/{colección}','Crear un registro desde el portal.'],
    ['PATCH','/{colección}/{id}','Editar campos del registro.'],
    ['DELETE','/{colección}/{id}','Eliminar si las relaciones lo permiten.'],
    ['GET','/resumen','Leer totales y actividad reciente.'],
    ['GET','/salud','Comprobar el servidor y la base de datos.'],
    ['POST','/sincronizacion/progresos','Recibir un progreso guardado en Android.'],
    ['GET','/usuarios','Listar cuentas de demostración.'],
    ['GET','/usuarios/{id}','Consultar el perfil, la actividad y el historial ficticios.'],
    ['POST','/usuarios/{id}/moderacion','Suspender, bloquear o reactivar una cuenta de demostración.'],
    ['GET','/estadisticas?dias=30','Consultar métricas de muestra para 7, 30 o 90 días.'],
    ['GET','/preferencias','Consultar géneros literarios de una encuesta ficticia.']
  ];
  main.innerHTML=head('Servicios API','Portal y Android comparten el servicio REST JSON bajo /api/v1.',buttons.link('Ir a Sincronización','#sincronizacion','secondary','arrows'),'Integración')+
    '<section class="panel copy-panel"><h2>Recursos y operaciones</h2><p>Colecciones: formatos, documentos, fragmentos, progresos y repasos.</p></section>'+
    '<section class="panel table-wrap"><table class="api-table" aria-label="Endpoints"><thead><tr><th>Método</th><th>Ruta</th><th>Operación</th></tr></thead><tbody>'+
    rows.map(([method,path,note])=>'<tr><td class="method">'+method+'</td><td data-label="Ruta"><code>/api/v1'+e(path)+'</code></td><td>'+e(note)+'</td></tr>').join('')+'</tbody></table></section>'+
    '<div class="docs-grid"><article class="panel copy-panel"><h2>Solicitud de Android</h2><p>Conserva este UUID junto al progreso local. En un despliegue, añade la autorización asignada al dispositivo.</p><pre><code>'+
      e('POST /api/v1/sincronizacion/progresos\nContent-Type: application/json\n\n'+JSON.stringify(payload,null,2))+'</code></pre></article><article class="panel copy-panel"><h2>Acuse del servidor</h2>'+
      '<p>El primer envío devuelve 201. Repetir la misma solicitud devuelve 200 con el mismo acuse y duplicado en true.</p><pre><code>'+
      e('201 Creado\n\n'+JSON.stringify(ack,null,2))+'</code></pre></article></div>'+
      '<section class="panel copy-panel"><h2>Cómo confirmar la sincronización</h2><p>Marca el progreso local como sincronizado solo al recibir 200 o 201, con sincronizado en true y el mismo id_cliente. Guarda id y recibido_en. Un 409 indica conflicto o dependencia. Un 422 incluye campos por corregir. Los estados 400, 401, 404 y 405 indican solicitud, autorización, recurso o método inválidos.</p></section>';
}

function credentials(){
  if(production){
    operator=null;
    dialog.close();
    frame('inicio');
    showLogin(false);
    const form=main.querySelector('form');
    form.onsubmit=async event=>{
      event.preventDefault();
      const button=form.querySelector('button');
      button.disabled=true;
      const feedback=form.querySelector('.form-error');
      try{
        const result=await api('sesion',{method:'POST',body:{correo:form.elements.correo.value,clave:form.elements.clave.value}});
        operator=result.usuario;
        if(location.hash==='#acceso')location.hash='#inicio';
        else route();
      }catch(error){feedback.textContent=error.message;}
      finally{form.elements.clave.value='';button.disabled=false;}
    };
    return;
  }
  main.innerHTML=head('Acceso al portal','Ingresa la clave administrativa configurada en el servidor.')+
    '<form class="panel form"><div class="field"><label for="key">Clave administrativa</label><input id="key" type="password" required autocomplete="current-password"></div><div class="form-actions"><button class="btn primary">Acceder</button></div></form>';
  main.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    token=main.querySelector('input').value.trim();
    sessionStorage.setItem('margen-admin-key',token);
    route();
  };
}

function showLogin(preview){
  document.title='Acceso · Margen Administración';
  const fields='<div class="field"><label for="correo">Correo electrónico</label><input type="email" id="correo" name="correo" autocomplete="username" required maxlength="254" placeholder="tu@correo.com"'+(preview?' disabled':'')+'></div>'+
    '<div class="field"><label for="clave">Contraseña</label><input type="password" id="clave" name="clave" required maxlength="1024" autocomplete="current-password"'+(preview?' disabled':'')+'></div>';
  main.innerHTML='<section class="portal-access-view" aria-labelledby="access-title"><div class="access-art" aria-hidden="true"><span></span><img src="./margen-logo.png" alt="" width="360" height="360"></div>'+
    '<div class="access-content"><p class="section-label">'+(preview?'Vista previa del acceso':'Margen · Administración')+'</p><h1 id="access-title">Iniciar sesión</h1><p>'+ (preview?'Así se ve el acceso con Supabase en producción. El panel de demostración abre sin credenciales.':'Usa la cuenta de Supabase que el equipo autorizó para administrar Margen.')+'</p>'+
    (preview?'<div class="access-form">'+fields+buttons.link('Volver al panel de demostración','#inicio','primary','arrow')+'</div>':'<form class="access-form">'+fields+'<p class="form-error" role="alert"></p><button class="btn primary">Entrar al panel</button></form>')+'</div></section>';
  main.focus({preventScroll:true});
  window.scrollTo(0,0);
}

async function route(){
  requestContext?.abort();
  requestContext=new AbortController();
  const signal=requestContext.signal;
  const version=++revision;
  const [key='inicio',raw='',mode='']=location.hash.slice(1).split('/');
  if(production&&!operator)return credentials();
  if(!production&&key==='acceso'){frame('acceso');showLogin(true);return;}
  const allowed=!production||['inicio','usuarios','estadisticas','servicios'].includes(key);
  const active=allowed&&navigation.some(([id])=>id===key)?key:'inicio';
  frame(active);
  main.innerHTML='<p class="loading" role="status">Cargando…</p>';
  main.focus({preventScroll:true});
  window.scrollTo(0,0);
  try {
    if(active==='inicio'){
      await homePage(signal);
    }else if(active==='usuarios'){
      if(raw)await accountPages.profile(decodeURIComponent(raw),signal);
      else await accountPages.users(signal);
    }else if(active==='estadisticas')await statisticsPage(signal);
    else if(active==='preferencias')await accountPages.preferences(signal);
    else if(active==='servicios')docs();
    else if(active==='sincronizacion')await listing(active,'progresos',signal);
    else if(!raw)await listing(active,active,signal);
    else if(raw==='nuevo')await formView(active,null,signal);
    else {
      const found=await api(active+'/'+idOf(decodeURIComponent(raw)),{signal});
      if(version!==revision)return;
      if(mode==='editar')await formView(active,found.datos,signal);
      else detailView(active,found.datos);
    }
  }catch(error){
    if(signal.aborted)return;
    if(error.status===401)return credentials();
    main.innerHTML=head('No se pudo abrir esta página',error.message,buttons.link('Volver a Inicio','#inicio'));
  }
}

signout.onclick=async()=>{
  signout.disabled=true;
  try{await api('sesion',{method:'DELETE'});operator=null;route();}
  catch(error){notify(error.message);}
  finally{signout.disabled=false;}
};
async function initialize(){
  try{
    const session=await api('sesion');
    production=session.modo==='produccion';
    operator=session.usuario;
    window.addEventListener('hashchange',route);
    route();
  }catch(error){main.innerHTML=head('No se pudo abrir el panel',error.message);}
}
nav.addEventListener('click',event=>{
  if(event.target.closest('a')){toggleMenu(false);menu.focus();}
});
const serviceState=document.querySelector('#service-state');
api('salud').then(()=>{
  serviceState.textContent='Conexión activa';
  serviceState.parentElement.dataset.online='true';
}).catch(()=>serviceState.textContent='Conexión no disponible');
initialize();
