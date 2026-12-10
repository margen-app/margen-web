import { connect, sqlFile } from './db.mjs';

if (!process.env.DATABASE_URL) throw Error('Configura DATABASE_URL para migrar PostgreSQL.');
const db = await connect();
try {
  const seed = process.argv.includes('--seed') ? sqlFile('seed') : '';
  await db.script('BEGIN;\n'+sqlFile('schema')+'\n'+seed+'\nCOMMIT;');
  console.log('Esquema de PostgreSQL aplicado.'+(seed ? ' Datos de ejemplo incluidos.' : ''));
} finally {
  await db.close();
}
