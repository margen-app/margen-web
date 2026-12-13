import { createHash, randomUUID } from 'node:crypto';
import { dashboardAnalytics, demoPreferences, demoUser, demoUsers, moderateDemo } from './analitica.mjs';

const resources = {
  formatos: {
    label:'Formato', fields:{codigo:['Código',12],nombre:['Nombre',80],descripcion:['Descripción',500,true]},
    links:{}, search:['r.codigo','r.nombre','r.descripcion'],
    references:'Hay documentos que utilizan este formato.'
  },
  documentos: {
    label:'Documento', fields:{titulo:['Título',180],formato_id:['Formato',80],estado:['Estado',['preparando','procesando','disponible','incompleto','error']]},
    links:{formato_id:'formatos'}, search:['r.titulo','f.codigo','r.estado'],
    join:'JOIN formatos f ON f.id=r.formato_id', select:', f.codigo AS formato_codigo, f.nombre AS formato_nombre',
    references:'Este documento tiene fragmentos o progresos asociados.'
  },
  fragmentos: {
    label:'Fragmento', fields:{documento_id:['Documento',80],seccion:['Sección',180],orden:['Orden',1,1000000],texto:['Texto',16000]},
    links:{documento_id:'documentos'}, search:['r.seccion','r.texto','d.titulo'],
    join:'JOIN documentos d ON d.id=r.documento_id', select:', d.titulo AS documento_titulo',
    references:'Este fragmento tiene progresos asociados.'
  },
  progresos: {
    label:'Progreso', fields:{documento_id:['Documento',80],fragmento_id:['Fragmento',80],estado:['Estado',['en_lectura','leido']]},
    links:{documento_id:'documentos',fragmento_id:'fragmentos'}, search:['d.titulo','f.seccion','r.estado','r.origen','r.id_cliente'],
    join:'JOIN documentos d ON d.id=r.documento_id JOIN fragmentos f ON f.id=r.fragmento_id',
    select:', d.titulo AS documento_titulo, f.seccion AS fragmento_seccion, f.orden AS fragmento_orden',
    references:'Hay repasos que dependen de este progreso.'
  },
  repasos: {
    label:'Repaso', fields:{progreso_id:['Progreso',80],aciertos:['Aciertos',0,3]},
    links:{progreso_id:'progresos'}, search:['d.titulo','f.seccion','r.id'],
    join:'JOIN progresos p ON p.id=r.progreso_id JOIN documentos d ON d.id=p.documento_id JOIN fragmentos f ON f.id=p.fragmento_id',
    select:', d.titulo AS documento_titulo, f.seccion AS fragmento_seccion, f.orden AS fragmento_orden',
    references:'Este repaso tiene registros relacionados.'
  }
};

class ApiError extends Error {
  constructor(status,message,fields) {
    super(message);
    this.status=status;
    this.fields=fields;
  }
}
export const fail=(...args)=>{throw new ApiError(...args);};

export function send(res,status,body,headers={}) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});
  res.end(JSON.stringify(body));
}

export async function bodyOf(req) {
  if (!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json')) {
    fail(415,'Envía el cuerpo como application/json.');
  }
  const parts=[];
  let size=0;
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size+=chunk.length;
    if(size>96*1024) {
      // Drain the remainder without retaining it so the client receives the 413 response.
      req.resume();
      fail(413,'El cuerpo supera el tamaño permitido.');
    }
    parts.push(chunk);
  }
  try {
    const body=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!body || typeof body!=='object' || Array.isArray(body)) throw Error();
    return body;
  } catch {
    fail(400,'Envía un objeto JSON válido.');
  }
}

const first=(rows)=>rows[0];
const now=()=>new Date().toISOString();
const publicRecord=({huella_envio,...row})=>row;
const statement=(name,meta)=>'SELECT r.*'+(meta.select||'')+' FROM '+name+' r '+(meta.join||'');

async function record(db,name,id) {
  const meta=resources[name];
  const row=first(await db.query(statement(name,meta)+' WHERE r.id=$1',[id]));
  if(!row) fail(404,'El registro no existe.');
  return publicRecord(row);
}

async function validate(db,name,body) {
  const meta=resources[name], fields={}, values={};
  for(const [key,[label,rule,more]] of Object.entries(meta.fields)) {
    const value=body[key]===undefined&&more===true?'':body[key];
    if(Array.isArray(rule)) {
      if (!rule.includes(value)) fields[key]='Selecciona un estado válido.';
      else values[key]=value;
    } else if(typeof more==='number'){
      if(!Number.isInteger(value)||value<rule||value>more) fields[key]=label+' debe ser un entero entre '+rule+' y '+more+'.';
      else values[key]=value;
    } else if(typeof value!=='string' || (!more&&!value.trim()) || value.trim().length>rule || value.includes('\u0000')){
      fields[key]=more ? 'Usa hasta '+rule+' caracteres.' : 'Completa '+label.toLowerCase()+' con hasta '+rule+' caracteres.';
    } else {
      values[key]=key==='codigo'?value.trim().toUpperCase():value.trim();
    }
  }
  for(const [key,target] of Object.entries(meta.links)) {
    if(fields[key]) continue;
    let row;
    try {row=await record(db,target,values[key]);}
    catch(error){if(error.status!==404)throw error; fields[key]='Selecciona un registro existente.';}
    if(key==='fragmento_id' && row && row.documento_id!==values.documento_id) fields[key]='El fragmento debe pertenecer al documento seleccionado.';
    if(key==='progreso_id' && row && row.estado!=='leido') fields[key]='Selecciona un progreso marcado como leído.';
  }
  if(Object.keys(fields).length) fail(422,'Revisa los campos indicados.',fields);
  return values;
}

async function add(db,name,values,conflict='') {
  const keys=Object.keys(values);
  return first(await db.query('INSERT INTO '+name+' ('+keys.join(',')+') VALUES ('+
    keys.map((_,i)=>'$'+(i+1)).join(',')+') '+conflict+' RETURNING id',Object.values(values)));
}

async function sync(req,res,db) {
  const body=await bodyOf(req);
  const clientId=typeof body.id_cliente==='string'?body.id_cliente.trim().toLowerCase():'';
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(clientId)) {
    fail(422,'Envía un identificador válido generado en Android.',{id_cliente:'Usa un UUID y conserva el mismo valor en los reintentos.'});
  }
  const submission={
    documento_id:typeof body.documento_id==='string'?body.documento_id.trim():null,
    fragmento_id:typeof body.fragmento_id==='string'?body.fragmento_id.trim():null,
    estado:body.estado
  };
  const hash=createHash('sha256').update(JSON.stringify(submission)).digest('hex');
  const lookup=()=>db.query('SELECT id, id_cliente, huella_envio, recibido_en FROM progresos WHERE id_cliente=$1',[clientId]).then(first);
  let row=await lookup(), created=false;
  if(!row) {
    const values=await validate(db,'progresos',submission);
    const date=now();
    created=Boolean(await add(db,'progresos',{...values,id:randomUUID(),id_cliente:clientId,huella_envio:hash,
      origen:'android',recibido_en:date,creado_en:date,actualizado_en:date},'ON CONFLICT(id_cliente) DO NOTHING'));
    row=await lookup();
  }
  if(row.huella_envio!==hash) fail(409,'Ese identificador ya corresponde a otro envío. Verifica el registro original antes de volver a sincronizar.');
  send(res,created?201:200,{datos:{id:row.id,id_cliente:row.id_cliente,recibido_en:row.recibido_en,origen:'android',sincronizado:true,duplicado:!created}},
    {'Location':'/api/v1/progresos/'+row.id});
}

async function overview(db) {
  const counts=await Promise.all(Object.keys(resources).map(async name=>{
    const row=first(await db.query('SELECT COUNT(*) AS total FROM '+name));
    return [name,Number(row.total)];
  }));
  const sources=await db.query("SELECT origen, COUNT(*) AS total FROM progresos GROUP BY origen");
  const last=await db.query("SELECT MAX(recibido_en) AS ultimo FROM progresos WHERE origen='android'");
  const lists=await Promise.all(['documentos','progresos','repasos'].map(async name=>{
    const rows=await db.query(statement(name,resources[name])+' ORDER BY r.actualizado_en DESC, r.id LIMIT 6');
    return rows.map(row=>({...publicRecord(row),coleccion:name}));
  }));
  const activity=lists.flat().sort((a,b)=>b.actualizado_en.localeCompare(a.actualizado_en)).slice(0,6);
  return {totales:Object.fromEntries(counts),origenes:Object.fromEntries(sources.map(s=>[s.origen,Number(s.total)])),
    ultima_recepcion:last[0].ultimo,actividad:activity};
}

const dependencies = {
  formatos:[['documentos','formato_id']],
  documentos:[['fragmentos','documento_id'],['progresos','documento_id']],
  fragmentos:[['progresos','fragmento_id']],
  progresos:[['repasos','progreso_id']]
};

export function createAPI(db,access) {
  return async (req,res,url)=>{
    let collection = '';
    try {
      if(url.pathname==='/api/v1/sesion' && req.method==='GET'){
        return send(res,200,{modo:'demostracion',usuario:access.session(req)});
      }
      if(url.pathname==='/api/v1/sesion'){
        if(!access.sameOrigin(req)) fail(403,'Abre el portal desde su URL oficial.');
        if(req.method==='POST'){
          const session=access.login(await bodyOf(req));
          if(session.status!==200) fail(session.status,session.message);
          return send(res,200,{modo:'demostracion',usuario:session.user},{'Set-Cookie':session.cookie});
        }
        if(req.method==='DELETE') return send(res,200,{modo:'demostracion',usuario:null},{'Set-Cookie':access.logout(req)});
        fail(405,'Método no disponible.');
      }
      if(url.pathname==='/api/v1/salud' && req.method==='GET'){
        await db.query('SELECT 1');
        return send(res,200,{estado:'disponible',base:db.mode});
      }
      const auth=req.headers.authorization;
      const syncPath=url.pathname==='/api/v1/sincronizacion/progresos';
      const mobileRead=req.method==='GET' && /^\/api\/v1\/(formatos|documentos|fragmentos)(\/[^/]+)?$/.test(url.pathname);
      const machine=access.adminBearer(auth)||((syncPath||mobileRead)&&access.mobileBearer(auth));
      if(!machine&&!access.session(req)) fail(401,'Inicia sesión para acceder al portal.');
      if(!machine&&req.method!=='GET'&&!access.sameOrigin(req)) fail(403,'Abre el portal desde su URL oficial.');
      if(syncPath) {
        if(req.method!=='POST') fail(405,'Usa POST para sincronizar el progreso.');
        return await sync(req,res,db);
      }
      if(url.pathname==='/api/v1/resumen' && req.method==='GET'){
        return send(res,200,{datos:await overview(db)});
      }
      if(url.pathname==='/api/v1/estadisticas' && req.method==='GET'){
        const period = Number(url.searchParams.get('dias') ?? 30);
        if (![7, 30, 90].includes(period)) fail(422,'Selecciona un período de 7, 30 o 90 días.');
        return send(res,200,{datos:dashboardAnalytics(period, { includeCohorts: url.searchParams.get('vista') !== 'resumen' })});
      }
      if(url.pathname==='/api/v1/preferencias' && req.method==='GET'){
        return send(res,200,{datos:demoPreferences()});
      }
      if(url.pathname==='/api/v1/usuarios' && req.method==='GET'){
        return send(res,200,{demo:true,datos:await demoUsers(db)});
      }
      const userRoute=url.pathname.match(/^\/api\/v1\/usuarios\/([a-z]+)(\/moderacion)?$/);
      if(userRoute){
        const [,id,moderation]=userRoute;
        if (!moderation && req.method==='GET') {
          const user=await demoUser(db,id);
          if (!user) fail(404,'No se encontró el usuario de demostración.');
          return send(res,200,{datos:user});
        }
        if (moderation && req.method==='POST') {
          const result=await moderateDemo(db,id,await bodyOf(req));
          if (result.message) fail(result.status,result.message);
          return send(res,200,{datos:result.data});
        }
        fail(405,'Método no disponible para esta operación.');
      }
      const route=url.pathname.match(/^\/api\/v1\/([a-z]+)(?:\/([a-zA-Z0-9_-]+))?$/);
      if(!route || !Object.hasOwn(resources,route[1])) fail(404,'No se encontró este recurso.');
      collection=route[1];
      const [,name,id]=route;
      const meta=resources[name];
      if(req.method==='GET' && id) return send(res,200,{datos:await record(db,name,id)});
      if(req.method==='GET'){
        const q=(url.searchParams.get('q')||'').trim().toLowerCase().slice(0,180);
        const args=[];
        const clauses=[];
        if(q){
          args.push('%'+q.replace(/[!%_]/g,'!$&')+'%');
          clauses.push('('+meta.search.map(col=>"LOWER("+col+") LIKE $1 ESCAPE '!'").join(' OR ')+')');
        }
        const origin=url.searchParams.get('origen');
        if(name==='progresos' && ['android','portal','muestra'].includes(origin)){
          args.push(origin);clauses.push('r.origen=$'+args.length);
        }
        const where=clauses.length?' WHERE '+clauses.join(' AND '):'';
        const count=first(await db.query(statement(name,meta).replace(/^SELECT .*? FROM /,'SELECT COUNT(*) AS total FROM ')+where,args));
        const limit=Math.max(1,Math.min(250,parseInt(url.searchParams.get('limite'),10)||25));
        const page=Math.max(1,Math.min(100000,parseInt(url.searchParams.get('pagina'),10)||1));
        args.push(limit,(page-1)*limit);
        const rows=await db.query(statement(name,meta)+where+' ORDER BY r.actualizado_en DESC,r.id LIMIT $'+(args.length-1)+' OFFSET $'+args.length,args);
        return send(res,200,{datos:rows.map(publicRecord),total:Number(count.total),pagina:page,limite:limit});
      }
      if(req.method==='POST' && !id){
        const date=now(), fields=await validate(db,name,await bodyOf(req));
        const key=randomUUID();
        await add(db,name,{id:key,...fields,...(name==='progresos'?{origen:'portal'}:{}),creado_en:date,actualizado_en:date});
        return send(res,201,{datos:await record(db,name,key)},{Location:'/api/v1/'+name+'/'+key});
      }
      if(req.method==='PATCH' && id){
        const existing=await record(db,name,id);
        const patch=await bodyOf(req);
        if(!Object.keys(patch).length || Object.keys(patch).some(key=>!Object.hasOwn(meta.fields,key))){
          fail(422,'Solo se pueden editar los campos del formulario. El origen y la recepción se conservan.');
        }
        const fields=await validate(db,name,{...existing,...patch});
        if(name==='progresos' && existing.origen==='android' &&
          (fields.documento_id!==existing.documento_id || fields.fragmento_id!==existing.fragmento_id)){
          fail(409,'Un progreso sincronizado conserva el documento y el fragmento del envío original.');
        }
        if(name==='progresos' && await hasReference(db,'repasos','progreso_id',id) &&
          (fields.estado!=='leido' || fields.fragmento_id!==existing.fragmento_id || fields.documento_id!==existing.documento_id)){
          fail(409,'Este progreso ya tiene repasos. Conserva el fragmento y el estado Leído.');
        }
        const keys=Object.keys(fields), args=Object.values(fields);
        args.push(now(),id);
        const changed=await db.query('UPDATE '+name+' SET '+keys.map((key,i)=>key+'=$'+(i+1)).join(',')+
          ', actualizado_en=$'+(args.length-1)+' WHERE id=$'+args.length+' RETURNING id',args);
        if(!changed.length) fail(404,'El registro no existe.');
        return send(res,200,{datos:await record(db,name,id)});
      }
      if(req.method==='DELETE' && id){
        const row=await record(db,name,id);
        if(name==='progresos' && row.origen==='android'){
          fail(409,'Este progreso conserva el acuse de Android para que un reintento no cree un duplicado.');
        }
        for(const [table,field] of dependencies[name]||[]){
          if(await hasReference(db,table,field,id)) fail(409,meta.references);
        }
        const removed=await db.query('DELETE FROM '+name+' WHERE id=$1 RETURNING id',[id]);
        if(!removed.length) fail(404,'El registro no existe.');
        return send(res,200,{datos:{id,eliminado:true}});
      }
      fail(405,'Método no disponible. Consulta Servicios API.');
    } catch(error){
      if(error.status) return send(res,error.status,{error:{mensaje:error.message,...(error.fields?{campos:error.fields}:{})}});
      if(error.code==='23503'||/FOREIGN KEY constraint/i.test(error.message)) {
        return send(res,409,{error:{mensaje:resources[collection]?.references||'La relación indicada ya no está disponible.'}});
      }
      if(error.code==='23505'||/UNIQUE constraint/i.test(error.message)) {
        return send(res,409,{error:{mensaje:collection==='fragmentos'?'Ese documento ya tiene un fragmento con el mismo orden.':'Ya existe un registro con el mismo código.'}});
      }
      console.error('Error de base de datos',error.code||error.name);
      return send(res,500,{error:{mensaje:'No se pudo completar la operación. Inténtalo otra vez.'}});
    }
  };
}

async function hasReference(db,table,field,id){
  return (await db.query('SELECT id FROM '+table+' WHERE '+field+'=$1 LIMIT 1',[id])).length>0;
}
