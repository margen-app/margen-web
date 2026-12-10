import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const sqlFile = (name) => readFileSync(new URL('./sql/'+name+'.sql', import.meta.url), 'utf8');

export async function connect(env=process.env) {
  if (env.DATABASE_URL) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 5 });
    return {
      mode:'PostgreSQL',
      query:async (sql,args=[]) => (await pool.query(sql,args)).rows,
      script:async (sql) => { await pool.query(sql); },
      close:() => pool.end()
    };
  }
  const { DatabaseSync } = await import('node:sqlite');
  const file = env.MARGEN_DB || resolve(import.meta.dirname,'.data','margen.sqlite');
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive:true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  // Seed only once. A restart must never restore a record that an administrator deleted.
  db.exec('BEGIN IMMEDIATE');
  try {
    const firstRun = !db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='formatos'").get();
    db.exec(sqlFile('schema'));
    if (firstRun && env.MARGEN_SEED !== '0') db.exec(sqlFile('seed'));
    db.exec('COMMIT');
  } catch(error) {
    db.exec('ROLLBACK');
    db.close();
    throw error;
  }
  return {
    mode:'SQLite',
    query:async (sql,args=[]) => {
      const binds=[];
      const statement=sql.replace(/\$(\d+)/g,(_,index)=>{
        binds.push(args[Number(index)-1]);
        return '?';
      });
      return db.prepare(statement).all(...binds);
    },
    script:async sql => db.exec(sql),
    close:() => db.close()
  };
}
