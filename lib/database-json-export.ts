/** Read-only, paginated export. No runtime initialization or writes are allowed here. */
export const EXPORT_FORMAT = 'jornal-balcao/database-json/1';
export const PAGE_SIZE = 200;
const secret = /(password|passwd|senha|secret|token|credential|private.?key|api.?key|access.?key|service.?account|authorization|cookie|ciphertext|encrypted|smtp_username|cvv|cvc|card.?number|google_maps_api|public.?key|connection.?string|database.?url|dsn)/i;
const internal = /^(sqlite_|_cf_|__cf_|d1_migrations$|__drizzle_migrations$|portal_social_(?:auth_flows|auth_grants|link_attempts|identities)$|portal_registration_delivery_limits$|portal_admin_profiles$)/i;
const quote = (name:string) => '"'+name.replaceAll('"','""')+'"';
export const sensitiveColumn = (name:string,table='') => secret.test(name) || (name.startsWith('_private_')&&!name.startsWith('_private_email_template_')) || (/session|password|verification|saved_cards|admin_login/i.test(table) && /(^|_)(code|hash|salt|key|pin|number)(_|$)/i.test(name));

function redact(value:unknown):unknown {
 if(Array.isArray(value))return value.map(redact);
 if(value && typeof value==='object'){
  const obj=value as Record<string,unknown>;
  const descriptor=String(obj.setting_key??obj.key??obj.name??'');
  return Object.fromEntries(Object.entries(obj).filter(([k])=>!sensitiveColumn(k)).map(([k,v])=>[k,
   (sensitiveColumn(descriptor)&&/^(setting_value|value|before|after|payload|content)$/i.test(k))?null:redact(v)]));
 }
 if(typeof value==='string'){
  const trimmed=value.trim();
  if(/^[\[{]/.test(trimmed)){try{return JSON.stringify(redact(JSON.parse(value)));}catch{}}
  if(/-----BEGIN [\w ]*PRIVATE KEY-----|\bBearer\s+[\w.\-/+=]+|\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}/.test(value))return null;
  // Credentials embedded in service URLs must not escape through otherwise public fields.
  if(/^[a-z][a-z0-9+.-]*:\/\//i.test(value)){
   try{const u=new URL(value);let changed=false;if(u.username||u.password){u.username='';u.password='';changed=true;}
    for(const k of [...u.searchParams.keys()])if(sensitiveColumn(k)){u.searchParams.delete(k);changed=true;}
    return changed?u.toString():value;
   }catch{}
  }
 }
 return value;
}
export function exportRow(table:string,row:Record<string,unknown>){
 if(table==='backup_history')row={...row,metadata:null,lock_token:null};
 const safe=Object.fromEntries(Object.entries(row).filter(([k])=>!sensitiveColumn(k,table)));
 return redact(safe) as Record<string,unknown>;
}
export type ExportTable={name:string;count:number;columns:Array<{name:string;type:string;notnull:number;pk:number;dflt_value?:unknown}>;primaryKey:string[];foreignKeys:unknown[];redactedColumns:string[]};
export type ExportManifest={format:string;startedAt:string;tables:ExportTable[];notes:string[]};
export async function exportManifest(db:D1Database):Promise<ExportManifest>{
 const tables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all<{name:string}>()).results.filter(t=>!internal.test(t.name));
 const result:ExportTable[]=[];
 for(const {name} of tables){
  const columns=(await db.prepare(`PRAGMA table_info(${quote(name)})`).all<{name:string;type:string;notnull:number;pk:number;dflt_value?:unknown}>()).results;
  const foreignKeys=(await db.prepare(`PRAGMA foreign_key_list(${quote(name)})`).all()).results;
  const count=(await db.prepare(`SELECT COUNT(*) AS n FROM ${quote(name)}`).first<{n:number}>())?.n;
  if(count===undefined)throw new Error('Falha ao contar registros: '+name);
  result.push({name,count,columns:columns.filter(c=>!sensitiveColumn(c.name,name)).map(({name,type,notnull,pk,dflt_value})=>({name,type,notnull,pk,dflt_value:sensitiveColumn(name)?null:dflt_value})),primaryKey:columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name),foreignKeys,redactedColumns:columns.filter(c=>sensitiveColumn(c.name,name)).map(c=>c.name)});
 }
 return {format:EXPORT_FORMAT,startedAt:new Date().toISOString(),tables:result,notes:['Todas as tabelas da aplicação, inclusive vazias; tabelas internas do SQLite, do provedor e autenticação social são excluídas.','IDs e relacionamentos mantidos. Colunas de credenciais são omitidas; valores de configurações secretas são nulos. Chaves de autenticação não são transportadas.','Somente leitura. Exportação em lotes durante o intervalo informado; não é um snapshot transacional.','Inclui referências de mídia; os arquivos binários não são incorporados ao JSON.']};
}
export async function exportPage(db:D1Database,name:string,offset:number,expected:number){
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(expected)||expected<0)throw new Error('Paginação inválida.');
 const found=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").bind(name).first<{name:string}>();
 if(!found||internal.test(name))throw new Error('Tabela inválida.');
 const count=(await db.prepare(`SELECT COUNT(*) AS n FROM ${quote(name)}`).first<{n:number}>())!.n;
 if(count!==expected)throw new Error('A quantidade de registros mudou em '+name+'. Gere novamente a exportação.');
 const cols=(await db.prepare(`PRAGMA table_info(${quote(name)})`).all<{name:string;pk:number}>()).results;
 const pk=cols.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>quote(c.name));
 const rows=(await db.prepare(`SELECT * FROM ${quote(name)} ORDER BY ${pk.length?pk.join(','):'rowid'} LIMIT ? OFFSET ?`).bind(PAGE_SIZE,offset).all<Record<string,unknown>>()).results;
 if(offset>count||(!rows.length&&offset<count))throw new Error('Lote incompleto: '+name);
 return {table:name,offset,rows:rows.map(r=>exportRow(name,r)),nextOffset:offset+rows.length<count?offset+rows.length:null,total:count};
}
