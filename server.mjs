import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { connect } from './db.mjs';
import { createAPI, bodyOf, fail, send } from './api.mjs';
import { productionConfig } from './portal-auth.mjs';
import { createProductionAPI } from './production-api.mjs';
import { openProductionData } from './production-data.mjs';
import { createDemoAccess } from './demo-auth.mjs';

const production=process.argv.includes('--production') || process.env.MARGEN_PORTAL_MODE==='production';
const host=process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1');
const port=Number(process.env.PORT || 4702);
if(!production && !['127.0.0.1','localhost','::1'].includes(host)){
  if(!process.env.DATABASE_URL || !process.env.MARGEN_ADMIN_TOKEN || !process.env.MARGEN_MOBILE_TOKEN){
    throw Error('Configura DATABASE_URL, MARGEN_ADMIN_TOKEN y MARGEN_MOBILE_TOKEN antes de publicar.');
  }
  if(process.env.MARGEN_ADMIN_TOKEN===process.env.MARGEN_MOBILE_TOKEN){
    throw Error('Usa claves distintas para administración y Android.');
  }
}
const config=production ? productionConfig(process.env) : null;
const db=production ? await openProductionData(config.databaseUrl) : await connect();
if(production){
  try { await db.health(); }
  catch { await db.close(); throw new Error('Comprueba la conexión y los permisos de solo lectura de PostgreSQL antes de iniciar el portal.'); }
}
const api=production ? createProductionAPI(db,config,{send,fail,bodyOf}) : createAPI(db,await createDemoAccess(process.env,host));
const files=new Set([
  '/index.html','/styles.css','/app.js','/data.js','/cuentas.js','/cuentas.css','/inicio.js','/estadisticas.js',
  '/graficos.js','/graficos.css','/portal.css','/margen-logo.png','/icon.svg','/book.svg','/font.woff2','/font-license.txt',
  '/art/libro.svg','/art/auriculares.svg','/art/estrella.svg','/art/nota.svg','/art/trazo.avif','/art/margen.svg'
]);
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.avif':'image/avif','.woff2':'font/woff2','.txt':'text/plain'};
const server=createServer(async (req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"+(production?"; frame-ancestors 'none'":""));
  if(production)res.setHeader('Strict-Transport-Security','max-age=31536000');
  if(url.pathname.startsWith('/api/')){
    try { return await api(req,res,url); }
    catch(error){
      if(error.status) return send(res,error.status,{error:{mensaje:error.message}});
      console.error('Error del portal',error.code||error.name);
      return send(res,503,{error:{mensaje:'El servicio de datos no está disponible. Intenta nuevamente.'}});
    }
  }
  const pathname=url.pathname==='/'?'/index.html':url.pathname;
  if(!['GET','HEAD'].includes(req.method) || !files.has(pathname)){
    res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Página no encontrada.');
    return;
  }
  try {
    const file=await readFile(new URL('./public'+pathname,import.meta.url));
    res.writeHead(200,{'Content-Type':types[extname(pathname)],'Cache-Control':'no-cache'});
    res.end(req.method==='HEAD'?undefined:file);
  } catch {
    res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Recurso no encontrado.');
  }
});
server.listen(port,host,()=>console.log('Margen Administración disponible en http://'+host+':'+server.address().port+' ('+(production?'producción':db.mode)+')'));
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(async ()=>{ await db.close(); }));
