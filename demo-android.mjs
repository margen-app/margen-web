import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { demoSecretPath } from './demo-auth.mjs';

const base=(process.env.MARGEN_API_URL||'http://localhost:4702').replace(/\/$/,'');
const local=['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname);
let token=process.env.MARGEN_MOBILE_TOKEN;
if(!token&&local){
  try { token=(await readFile(demoSecretPath(process.env,'android'),'utf8')).trim(); }
  catch { throw new Error('Inicia el portal local para generar la clave de Android o configura MARGEN_MOBILE_TOKEN.'); }
}
if(!token) throw new Error('Configura MARGEN_MOBILE_TOKEN para enviar registros de Android.');
const payload={id_cliente:process.argv[2]||randomUUID(),documento_id:process.argv[3]||'ideas',
  fragmento_id:process.argv[4]||'ideas-intro',estado:'en_lectura'};
for(let attempt=0;attempt<2;attempt++){
  const response=await fetch(base+'/api/v1/sincronizacion/progresos',{
    method:'POST',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(payload)
  });
  const json=await response.json();
  console.log(response.status,JSON.stringify(json,null,2));
  if(!response.ok||!json.datos?.sincronizado||json.datos.id_cliente!==payload.id_cliente){
    process.exitCode=1;
    break;
  }
  if(attempt===1)console.log('Abrir en el portal:',base+'/#progresos/'+json.datos.id);
}
