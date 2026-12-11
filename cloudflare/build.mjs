import { copyFile, cp, mkdir } from 'node:fs/promises';

const output = new URL('../.cloudflare-dist/', import.meta.url);
await mkdir(output, { recursive: true });
await cp(new URL('../public/', import.meta.url), output, { recursive: true });

for (const name of ['_worker.js', '_routes.json', '_headers']) {
  await copyFile(new URL(name, import.meta.url), new URL(name, output));
}

console.log('Portal preparado en .cloudflare-dist para Cloudflare Pages.');
