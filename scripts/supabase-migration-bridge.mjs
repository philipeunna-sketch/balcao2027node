/** Standalone VPS bridge. Dedicated role/database only; no arbitrary SQL endpoint. */
import http from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';
import postgres from 'postgres';
const token=process.env.MIGRATION_TOKEN||'';
if(token.length<32||!process.env.DATABASE_URL)throw new Error('Set MIGRATION_TOKEN (32+ characters) and DATABASE_URL in the private VPS environment.');
const sql=postgres(process.env.DATABASE_URL,{max:4,idle_timeout:10,connect_timeout:10,prepare:false});
const ident=s=>{if(typeof s!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(s))throw new Error('Invalid identifier');return '"'+s+'"';};
const schemaFor=id=>{if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw new Error('Invalid job ID');return 'balcao_copia_'+id.replaceAll('-','').toLowerCase();};
const type=t=>{t=String(t||'').toUpperCase();if(t.includes('INT'))return 'bigint';if(/REAL|FLOA|DOUB/.test(t))return 'double precision';if(t.includes('BLOB'))return 'bytea';if(/DEC|NUMERIC/.test(t))return 'numeric';return 'text';};
const val=(v,t)=>v===null||v===undefined?null:t==='bytea'?Buffer.from(Array.isArray(v)?v:v?.data||[]):t==='text'&&typeof v!=='string'?JSON.stringify(v):v;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const qualified=(s,t)=>ident(s)+'.'+ident(t);
function validateInventory(inv){if(!inv||!Array.isArray(inv.tables)||inv.tables.length>128)throw new Error('Invalid manifest');const names=new Set();for(const t of inv.tables){ident(t.name);if(names.has(t.name)||t.name.startsWith('_copy_')||!Number.isSafeInteger(t.count)||t.count<0||!Array.isArray(t.columns)||!t.columns.length||t.columns.length>250)throw new Error('Invalid table');names.add(t.name);const cols=new Set();for(const c of t.columns){ident(c.name);if(cols.has(c.name))throw new Error('Duplicate column');cols.add(c.name);}if(!Array.isArray(t.primaryKey)||t.primaryKey.some(x=>!cols.has(x))||!Array.isArray(t.foreignKeys))throw new Error('Invalid keys');}return inv;}
async function handle(action,b){
 if(action==='test'){const [p]=await sql`SELECT current_database() AS db, has_database_privilege(current_user,current_database(),'CREATE') AS can_create`;return {ok:true,read:!!p,write:p.can_create===true,create:p.can_create===true};}
 const schema=schemaFor(b.id),state=qualified(schema,'_copy_state'),receipts=qualified(schema,'_copy_batches');
 if(action==='prepare'){
  const inv=validateInventory(b.inventory);return sql.begin(async tx=>{await tx`SELECT pg_advisory_xact_lock(hashtext(${schema}))`;const [exist]=await tx`SELECT 1 AS present FROM pg_namespace WHERE nspname=${schema}`;if(exist){const [saved]=await tx.unsafe(`SELECT manifest_hash FROM ${state}`);if(saved?.manifest_hash!==hash(inv))throw new Error('Existing job mismatch');return {ok:true,schema};}
   await tx.unsafe(`CREATE SCHEMA ${ident(schema)}`);await tx.unsafe(`REVOKE ALL ON SCHEMA ${ident(schema)} FROM PUBLIC`);
   await tx.unsafe(`CREATE TABLE ${state}(manifest jsonb NOT NULL,manifest_hash text NOT NULL,finished boolean DEFAULT false,warnings jsonb DEFAULT '[]')`);await tx.unsafe(`INSERT INTO ${state}(manifest,manifest_hash) VALUES($1::jsonb,$2)`,[JSON.stringify(inv),hash(inv)]);
   await tx.unsafe(`CREATE TABLE ${receipts}(table_name text NOT NULL,offset_n bigint NOT NULL,processed bigint NOT NULL,copied bigint NOT NULL,body_hash text NOT NULL,PRIMARY KEY(table_name,offset_n))`);
   for(const t of inv.tables){let cols=t.columns.map(c=>`${ident(c.name)} ${type(c.type)}`);if(t.primaryKey.length)cols.push(`PRIMARY KEY(${t.primaryKey.map(ident).join(',')})`);await tx.unsafe(`CREATE TABLE ${qualified(schema,t.name)} (${cols.join(',')})`);}
   return {ok:true,schema};});
 }
 return sql.begin(async tx=>{await tx`SELECT pg_advisory_xact_lock(hashtext(${schema}))`;const [st]=await tx.unsafe(`SELECT manifest,finished,warnings FROM ${state}`);if(!st)throw new Error('Job missing');const inv=st.manifest;
  if(action==='batch'){
   const table=inv.tables.find(x=>x.name===b.table);if(!table||!Number.isSafeInteger(b.offset)||b.offset<0||!Number.isSafeInteger(b.processed)||b.processed<0||b.processed>200||!Array.isArray(b.rows)||b.rows.length>b.processed||b.offset+b.processed>table.count||(!b.processed&&table.count!==0))throw new Error('Invalid batch');
   const digest=hash(b);const [previous]=await tx.unsafe(`SELECT body_hash,copied FROM ${receipts} WHERE table_name=$1 AND offset_n=$2`,[table.name,b.offset]);if(previous){if(previous.body_hash!==digest)throw new Error('Source changed for previously committed batch');return {ok:true,copied:Number(previous.copied)};}if(st.finished)throw new Error('Job already finalized');
   const [progress]=await tx.unsafe(`SELECT COALESCE(SUM(processed),0) AS n FROM ${receipts} WHERE table_name=$1`,[table.name]);if(Number(progress.n)!==b.offset)throw new Error('Out-of-order batch');
   const names=table.columns.map(c=>c.name),marks=names.map((_,i)=>'$'+(i+1));for(const row of b.rows){if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(k=>!names.includes(k)))throw new Error('Unknown column');await tx.unsafe(`INSERT INTO ${qualified(schema,table.name)} (${names.map(ident).join(',')}) VALUES (${marks.join(',')})`,table.columns.map(c=>val(row[c.name],type(c.type))));}
   await tx.unsafe(`INSERT INTO ${receipts}(table_name,offset_n,processed,copied,body_hash) VALUES($1,$2,$3,$4,$5)`,[table.name,b.offset,b.processed,b.rows.length,digest]);return {ok:true,copied:b.rows.length};
  }
  if(action==='finish'){
   if(st.finished)return {ok:true,schema,warnings:st.warnings};const warnings=['Cópia de portabilidade: tipos SQLite convertidos; defaults, índices não primários e credenciais precisam de validação antes de uso como banco de produção.'];
   for(const t of inv.tables){const [p]=await tx.unsafe(`SELECT COALESCE(SUM(processed),0) AS processed,COALESCE(SUM(copied),0) AS copied FROM ${receipts} WHERE table_name=$1`,[t.name]);const [d]=await tx.unsafe(`SELECT count(*) AS n FROM ${qualified(schema,t.name)}`);if(Number(p.processed)!==t.count||Number(p.copied)!==Number(d.n))throw new Error('Count mismatch: '+t.name);if(Number(d.n)!==t.count)warnings.push(`${t.name}: ${t.count-Number(d.n)} registros excluídos por segurança.`);}
   for(const t of inv.tables){const groups=new Map();for(const f of t.foreignKeys){if(!groups.has(f.id))groups.set(f.id,[]);groups.get(f.id).push(f);}for(const list of groups.values()){list.sort((a,b)=>Number(a.seq)-Number(b.seq));const ref=inv.tables.find(x=>x.name===list[0].table);const from=list.map(f=>f.from),to=list.map((f,i)=>f.to||ref?.primaryKey[i]);if(!ref||from.some(x=>!t.columns.some(c=>c.name===x))||to.some(x=>!ref.columns.some(c=>c.name===x))){warnings.push('Relação não restaurada: '+t.name+' → '+list[0].table);continue;}try{await tx.savepoint(async sp=>{const rn='fk_'+hash([t.name,from,ref.name,to]).slice(0,24);await sp.unsafe(`ALTER TABLE ${qualified(schema,t.name)} ADD CONSTRAINT ${ident(rn)} FOREIGN KEY (${from.map(ident).join(',')}) REFERENCES ${qualified(schema,ref.name)} (${to.map(ident).join(',')})`);});}catch{warnings.push('Relação exige revisão: '+t.name+' → '+ref.name);}}}
   await tx.unsafe(`UPDATE ${state} SET finished=true,warnings=$1::jsonb`,[JSON.stringify(warnings)]);return {ok:true,schema,warnings};
  }throw new Error('Unsupported operation');});
}
function respond(res,status,body){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));}
const server=http.createServer(async(req,res)=>{try{const offered=Buffer.from(req.headers.authorization||'');const expected=Buffer.from('Bearer '+token);if(offered.length!==expected.length||!timingSafeEqual(offered,expected))return respond(res,401,{ok:false});const m=req.url?.match(/^\/balcao-migration\/(test|prepare|batch|finish)$/);if(!m||req.method!=='POST')return respond(res,404,{ok:false});let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>8*1024*1024){return respond(res,413,{ok:false});}chunks.push(chunk);}const b=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');respond(res,200,await handle(m[1],b));}catch(e){console.error('Migration operation failed:',e?.code||'VALIDATION_ERROR');respond(res,400,{ok:false});}});
server.listen(Number(process.env.PORT||8787),process.env.BIND_HOST||'127.0.0.1',()=>console.log('Balcão migration bridge ready'));
