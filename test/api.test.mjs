import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

const folder=await mkdtemp(join(tmpdir(),'margen-api-'));
let child;
let base;
let browserCookie;
async function launch(auth=false) {
  browserCookie=undefined;
  const env={...process.env, HOST:'127.0.0.1', PORT:'0', DATABASE_URL:'',
    MARGEN_DB:join(folder,'portal.sqlite'), MARGEN_SEED:'1',
    MARGEN_ADMIN_TOKEN:auth?'clave-test-admin':'',MARGEN_MOBILE_TOKEN:auth?'clave-test-android':''};
  child=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url),env,stdio:['ignore','pipe','pipe'],windowsHide:true});
  const [chunk]=await once(child.stdout,'data');
  base=chunk.toString().match(/http:\/\/\S+?(?=\s)/)[0];
}
async function close(){
  if(child&&child.exitCode===null){const finished=once(child,'exit');child.kill();await finished;}
}
async function call(path,method='GET',body,key){
  const response=await fetch(base+'/api/v1/'+path,{method,
    headers:{Origin:base,...(body?{'Content-Type':'application/json'}:{}),...(key?{Authorization:'Bearer '+key}:browserCookie?{Cookie:browserCookie}:{})},
    body:body?JSON.stringify(body):undefined});
  return [response.status,await response.json()];
}
const expect=async (status,...args)=>{
  const [received,body]=await call(...args);
  assert.equal(received,status,JSON.stringify(body));
  return body.datos??body;
};
await test('REST CRUD, dependencias y persistencia Android', async t=>{
  try{
    await launch();
    let mobile;
    await t.test('La demo bloquea las rutas hasta iniciar sesión y revoca la cookie al salir',async()=>{
      const key=(await readFile(join(folder,'clave-local.txt'),'utf8')).trim();
      assert.equal((await expect(200,'sesion')).usuario,null);
      for(const path of ['resumen','usuarios','estadisticas','documentos','sincronizacion/progresos']){
        await expect(401,path);
      }
      await expect(401,'sesion','POST',{correo:'demo@margen.local',clave:'incorrecta'});
      const request=origin=>fetch(base+'/api/v1/sesion',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
        body:JSON.stringify({correo:'demo@margen.local',clave:key})});
      assert.equal((await request('https://otro.example')).status,403);
      const login=await request(base);
      assert.equal(login.status,200);
      assert.doesNotMatch(await login.text(),new RegExp(key));
      assert.match(login.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
      browserCookie=login.headers.get('set-cookie').split(';')[0];
      await expect(200,'usuarios');
      const csrf=await fetch(base+'/api/v1/formatos',{method:'POST',headers:{Origin:'https://otro.example',Cookie:browserCookie}});
      assert.equal(csrf.status,403);
      await expect(200,'sesion','DELETE');
      await expect(401,'resumen');
      const second=await request(base);
      browserCookie=second.headers.get('set-cookie').split(';')[0];
    });
    await t.test('Alta, búsqueda, consulta, edición y baja en las cinco tablas',async()=>{
      const format=await expect(201,'formatos','POST',{codigo:'md',nombre:'Prueba Markdown'});
      const doc=await expect(201,'documentos','POST',{titulo:'Observaciones de prueba',formato_id:format.id,estado:'procesando'});
      const part=await expect(201,'fragmentos','POST',{documento_id:doc.id,seccion:'Observación de prueba',orden:1,texto:'El sendero pasa junto a la orilla.'});
      const progress=await expect(201,'progresos','POST',{documento_id:doc.id,fragmento_id:part.id,estado:'leido'});
      const review=await expect(201,'repasos','POST',{progreso_id:progress.id,aciertos:2});
      assert.equal((await expect(200,'documentos?q=observaciones')).length,1);
      assert.equal((await expect(200,'fragmentos?q=El+sendero')).length,1);
      for(const [name,row,patch] of [
        ['formatos',format,{nombre:'Markdown'}],['documentos',doc,{estado:'disponible'}],['fragmentos',part,{orden:2}],
        ['progresos',progress,{estado:'leido'}],['repasos',review,{aciertos:3}]
      ]){
        assert.equal((await expect(200,name+'/'+row.id)).id,row.id);
        const edit=await expect(200,name+'/'+row.id,'PATCH',patch);
        for(const key of Object.keys(patch))assert.equal(edit[key],patch[key]);
      }
      await expect(409,'formatos/'+format.id,'DELETE');
      await expect(409,'documentos/'+doc.id,'DELETE');
      await expect(409,'fragmentos/'+part.id,'DELETE');
      await expect(409,'progresos/'+progress.id,'DELETE');
      await expect(409,'progresos/'+progress.id,'PATCH',{estado:'en_lectura'});
      for(const [name,row] of [['repasos',review],['progresos',progress],['fragmentos',part],['documentos',doc],['formatos',format]]){
        await expect(200,name+'/'+row.id,'DELETE');
        await expect(404,name+'/'+row.id);
      }
    });
    await t.test('Validación e integridad de documento y fragmento',async()=>{
      const invalid=await expect(422,'progresos','POST',{documento_id:'cuaderno',fragmento_id:'ideas-intro',estado:'en_lectura'});
      assert.ok(invalid.error.campos.fragmento_id);
      await expect(422,'repasos','POST',{progreso_id:'avance-cuaderno',aciertos:2});
      await expect(422,'repasos','POST',{progreso_id:'avance-ideas-intro',aciertos:5});
      await expect(409,'fragmentos','POST',{documento_id:'ideas',seccion:'Repetido',orden:1,texto:'Prueba.'});
    });
    await t.test('Sincronización concurrente, idempotencia y edición administrativa',async()=>{
      const sample={id_cliente:randomUUID(),documento_id:'ideas',fragmento_id:'ideas-intro',estado:'en_lectura'};
      const responses=await Promise.all([call('sincronizacion/progresos','POST',sample),call('sincronizacion/progresos','POST',sample)]);
      assert.deepEqual(responses.map(([status])=>status).sort(),[200,201]);
      const [a,b]=responses.map(([,body])=>body.datos);
      assert.equal(a.id,b.id);
      assert.equal(a.recibido_en,b.recibido_en);
      assert.equal(a.origen,'android');
      assert.equal(a.sincronizado,true);
      mobile={...sample,id:a.id,recibido_en:a.recibido_en};
      await expect(200,'progresos/'+a.id,'PATCH',{estado:'leido'});
      assert.equal((await expect(200,'sincronizacion/progresos','POST',sample)).duplicado,true);
      await expect(409,'sincronizacion/progresos','POST',{...sample,estado:'leido'});
      await expect(409,'progresos/'+a.id,'DELETE');
      assert.equal((await expect(200,'progresos?origen=android')).length,1);
      assert.equal((await expect(200,'progresos/'+a.id)).estado,'leido');
    });
    await t.test('Reinicio de SQLite, credenciales y permisos de Android',async()=>{
      await close();await launch(true);
      await expect(401,'resumen');
      await expect(401,'progresos/'+mobile.id,'GET',undefined,'clave-test-android');
      await expect(200,'documentos?limite=1','GET',undefined,'clave-test-android');
      const row=await expect(200,'progresos/'+mobile.id,'GET',undefined,'clave-test-admin');
      assert.equal(row.estado,'leido');
      assert.equal(row.recibido_en,mobile.recibido_en);
      const {id,recibido_en,...original}=mobile;
      const ack=await expect(200,'sincronizacion/progresos','POST',original,'clave-test-android');
      assert.equal(ack.id,id);
      assert.equal(ack.recibido_en,recibido_en);
    });
    await t.test('Moderación de demostración, autorización y persistencia',async()=>{
      const admin='clave-test-admin';
      const path='usuarios/lucia/moderacion';
      const suspend={estado:'suspendido',motivo:'Prueba de moderación',dias:7,version:0};
      await expect(401,path,'POST',suspend,'clave-test-android');
      await expect(422,path,'POST',{...suspend,dias:90},admin);
      const race=await Promise.all([call(path,'POST',suspend,admin),call(path,'POST',suspend,admin)]);
      assert.deepEqual(race.map(([status])=>status).sort(),[200,409]);
      await close();await launch(true);
      const found=await expect(200,'usuarios/lucia','GET',undefined,admin);
      assert.equal(found.estado,'suspendido');
      assert.ok(Date.parse(found.hasta)>Date.now());
      assert.equal(found.historial.length,1);
      await expect(200,path,'POST',{estado:'bloqueado',motivo:'Bloqueo de prueba',version:1},admin);
      const restored=await expect(200,path,'POST',{estado:'activo',motivo:'Reactivación de prueba',version:2},admin);
      assert.deepEqual(restored.historial.map(row=>row.estado),['activo','bloqueado','suspendido']);
      assert.equal((await expect(200,'usuarios/renata','GET',undefined,admin)).actividad,null);
    });
    await t.test('Estadísticas por período y preferencias ficticias',async()=>{
      const admin='clave-test-admin';
      await expect(401,'estadisticas?dias=7','GET',undefined,'clave-test-android');
      await expect(422,'estadisticas?dias=100','GET',undefined,admin);
      const week=await expect(200,'estadisticas?dias=7','GET',undefined,admin);
      const month=await expect(200,'estadisticas?dias=30','GET',undefined,admin);
      assert.equal(week.actividad.length,7);
      assert.equal(month.actividad.length,30);
      assert.ok(month.importaciones>=week.importaciones);
      assert.equal(month.demo,true);
      assert.equal(month.importadores.reduce((sum,row)=>sum+row.total,0),month.importaciones);
      assert.equal(month.formatos.reduce((sum,row)=>sum+row.completas,0),month.importaciones);
      assert.equal(month.solicitudes.find(row=>row.accion==='speech').tokens,null);
      assert.ok(month.sesionesLectura>0);
      assert.ok(month.solicitudes.every(row=>row.total===0||row.p95>=0));
      assert.equal(month.actividad.reduce((total,row)=>total+row.lectura,0),month.lectura);
      assert.equal(month.actividad.reduce((total,row)=>total+row.escucha,0),month.escucha);
      assert.equal(month.actividad.reduce((total,row)=>total+row.solicitudes,0),month.solicitudes.reduce((total,row)=>total+row.total,0));
      assert.equal(month.diasLectura,month.actividad.filter(row=>row.usuarios>0).length);
      assert.ok(month.actividad.some(row=>row.aperturas>row.usuarios));
      assert.ok(month.adopcion.pista>0 && month.adopcion.pista<=month.usuariosActivos);
      assert.equal(week.cohortes.segundaSemana.base,0);
      assert.ok(month.cohortes.segundaSemana.base>0);
      assert.ok(month.cohortes.finalizacionRepaso.total<=month.cohortes.finalizacionRepaso.base);
      assert.equal((await expect(200,'preferencias','GET',undefined,admin)).demo,true);
    });
  } finally {
    await close();
    await rm(folder,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
});
