import postgres from 'postgres';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {connectionOptions,databaseUrl} from './connection.mjs';
const argv=process.argv.slice(2),file=argv.find(a=>!a.startsWith('--')),apply=argv.includes('--apply');
if(!file)throw Error('Uso: npm run db:import -- arquivo.json [--apply]');
const source=JSON.parse(await readFile(file,'utf8')),data=source.tables??source;
if(source.summary&&source.summary.complete!==true)throw Error('Exportação incompleta. Exporte novamente.');
const blocked=/^portal_(?:admins|admin_profiles|admin_sessions|admin_login_attempts|customer_sessions|registration_verifications|registration_delivery_limits|password_resets|social_.*|settings|import_jobs|import_queue|ai_review_jobs|ai_review_queue|store_import_staging|schema_migrations)$|^backup_history$/i;
const secret=/(password|passwd|senha|secret|token|credential|private.?key|api.?key|access.?key|service.?account|authorization|cookie|ciphertext|encrypted|smtp_username|card.?number|database.?url|connection.?string)/i;
const q=x=>'"'+String(x).replaceAll('"','""')+'"';
const sql=postgres(databaseUrl(),connectionOptions({migration:true}));
let total=0;
try{
 const columns=await sql.unsafe("SELECT table_name,column_name,data_type,is_identity,is_generated,is_nullable,column_default FROM information_schema.columns WHERE table_schema='balcao' ORDER BY ordinal_position");
 const names=[...new Set(columns.map(c=>c.table_name))];
 const valid=Object.keys(data).filter(t=>names.includes(t)&&t.startsWith('portal_')&&!blocked.test(t));
 for(const t of Object.keys(data))if(!valid.includes(t)&&Array.isArray(data[t]?.rows??data[t])&&(data[t]?.rows??data[t]).length)console.log('Ignorada por segurança ou incompatibilidade:',t);
 await sql.begin(async tx=>{
  await tx.unsafe("SELECT pg_advisory_xact_lock(27129028)");
  // Parent tables are restored before children.
  valid.sort((a,b)=>(a==='portal_users'?-1:0)-(b==='portal_users'?-1:0));
  for(const table of valid){
   const entry=data[table],rows=Array.isArray(entry)?entry:entry?.rows;
   if(!Array.isArray(rows))continue;
   if(typeof entry?.count==='number'&&entry.count!==rows.length)throw Error('Contagem inválida: '+table);
   const fields=columns.filter(c=>c.table_name===table&&c.is_generated!=='ALWAYS'&&!(c.is_identity==='YES'&&c.column_name==='rowid'));
   const identities=fields.filter(c=>c.is_identity==='YES');
   let inserted=0;
   for(const original of rows){
    if(!original||typeof original!=='object'||Array.isArray(original))throw Error('Registro inválido em '+table);
    const row=Object.fromEntries(Object.entries(original).filter(([k,v])=>!secret.test(k)&&v!==undefined&&fields.some(c=>c.column_name===k)));
    if(table==='portal_users'){
      // Exported accounts retain their IDs; existing credentials are deliberately NOT restored.
      row.password_salt=randomBytes(32).toString('hex');row.password_hash=randomBytes(32).toString('hex');
      if('is_admin' in row)row.is_admin=0;
    }
    // Required missing values cannot be silently fabricated.
    const missing=fields.filter(c=>c.is_nullable==='NO'&&!c.column_default&&c.is_identity!=='YES'&&(row[c.column_name]===null||row[c.column_name]===undefined));
    if(missing.length)throw Error('Campo obrigatório ausente em '+table+': '+missing.map(c=>c.column_name).join(', '));
    if(!Object.keys(row).length)continue;
    if(apply){
     const entries=Object.entries(row);
     const values=entries.map(([,v])=>v!==null&&typeof v==='object'?JSON.stringify(v):v);
     const res=await tx.unsafe('INSERT INTO balcao.'+q(table)+' ('+entries.map(([k])=>q(k)).join(',')+') VALUES ('+entries.map((_,i)=>'$'+(i+1)).join(',')+') ON CONFLICT DO NOTHING',values);
     inserted+=res.count||0;
    }
   }
   if(apply)for(const c of identities){
    const s=await tx.unsafe('SELECT pg_get_serial_sequence($1,$2) AS seq',['balcao.'+table,c.column_name]);
    if(s[0]?.seq)await tx.unsafe('SELECT setval($1,COALESCE(MAX('+q(c.column_name)+'),1),MAX('+q(c.column_name)+') IS NOT NULL) FROM balcao.'+q(table),[s[0].seq]);
   }
   console.log(table+': '+rows.length+' lidos'+(apply?' / '+inserted+' novos':' (prévia)'));total+=rows.length;
  }
 });
 console.log(total,'registros processados.',apply?'Importação concluída.':'Prévia; nenhuma linha gravada. Use --apply após conferir.');
}finally{await sql.end({timeout:5});}
