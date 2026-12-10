import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

const folder=await mkdtemp(join(tmpdir(),'margen-api-'));
let child;
let base;
async function launch(auth=false) {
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
    headers:{...(body?{'Content-Type':'application/json'}:{}),...(key?{Authorization:'Bearer '+key}:{})},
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
  } finally {
    await close();
    await rm(folder,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
});
