import postgres from 'postgres';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {connectionOptions,databaseUrl} from './connection.mjs';
const sql=postgres(databaseUrl(),connectionOptions({migration:true}));
try{
 await sql.begin(async tx=>{
   await tx.unsafe("SELECT pg_advisory_xact_lock(27129027)");
   await tx.unsafe("CREATE SCHEMA IF NOT EXISTS balcao");
   await tx.unsafe("REVOKE ALL ON SCHEMA balcao FROM PUBLIC");
   await tx.unsafe("SET LOCAL search_path TO balcao, pg_catalog");
   await tx.unsafe("CREATE TABLE IF NOT EXISTS portal_schema_migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())");
   for(const name of (await readdir('database')).filter(x=>/^\d+.*\.sql$/.test(x)).sort()){
     const source=await readFile('database/'+name,'utf8'),checksum=createHash('sha256').update(source).digest('hex');
     const prev=await tx.unsafe("SELECT checksum FROM portal_schema_migrations WHERE name=$1",[name]);
     if(prev.length){if(prev[0].checksum!==checksum)throw Error('Migração modificada: '+name);continue;}
     await tx.unsafe(source);
     await tx.unsafe("INSERT INTO portal_schema_migrations(name,checksum) VALUES($1,$2)",[name,checksum]);
     console.log('Aplicada:',name);
   }
 });
 const [{total}]=await sql.unsafe("SELECT count(*) total FROM information_schema.tables WHERE table_schema='balcao' AND table_type='BASE TABLE'");
 console.log('Banco preparado:',total,'tabelas.');
}finally{await sql.end({timeout:5});}
