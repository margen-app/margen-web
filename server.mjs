import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { connect } from './db.mjs';
import { createAPI } from './api.mjs';

const host=process.env.HOST || '127.0.0.1';
const port=Number(process.env.PORT || 4702);
if(!['127.0.0.1','localhost','::1'].includes(host)){
  if(!process.env.DATABASE_URL || !process.env.MARGEN_ADMIN_TOKEN || !process.env.MARGEN_MOBILE_TOKEN){
    throw Error('Configura DATABASE_URL, MARGEN_ADMIN_TOKEN y MARGEN_MOBILE_TOKEN antes de publicar.');
  }
  if(process.env.MARGEN_ADMIN_TOKEN===process.env.MARGEN_MOBILE_TOKEN){
    throw Error('Usa claves distintas para administración y Android.');
  }
}
const db=await connect();
const api=createAPI(db,process.env);
const files=new Set(['/index.html','/styles.css','/app.js','/data.js','/cuentas.js','/cuentas.css','/inicio.js','/portal.css','/margen-logo.png','/icon.svg','/book.svg','/font.woff2','/font-license.txt']);
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain'};
const server=createServer(async (req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
  if(url.pathname.startsWith('/api/')) return api(req,res,url);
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
server.listen(port,host,()=>console.log('Margen Administración disponible en http://'+host+':'+server.address().port+' ('+db.mode+')'));
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(async ()=>{ await db.close(); }));
