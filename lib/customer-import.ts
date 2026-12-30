// Contact previews never contain passwords or arbitrary source metadata.
export const IMPORT_MAX_BYTES = 50_000_000; // Browser-side file safety limit, not a contact limit.
export const IMPORT_BATCH_SIZE = 100;
export const IMPORT_REQUEST_MAX_BYTES = 2_000_000;
export const fields = ["name", "email", "whatsapp", "taxId", "accountType"] as const;
export type ImportField = typeof fields[number];
export type ImportInput = Record<ImportField, string> & {sourceCreatedAt?:string};
export type ImportRow = ImportInput & { missing: string[]; invalid: string[]; duplicate?: string; pendingId?: string };
export const INTERNAL_DOCUMENT_PREFIX="IMPORTADO:";
export function isInternalDocument(value:string){return value.startsWith(INTERNAL_DOCUMENT_PREFIX);}
export function usableImportEmail(value:string){
 if(value.length>254||value.includes(" "))return false;
 const [local,domain,...extra]=value.split("@");
 if(extra.length||!local||!domain||local.length>64||local.startsWith(".")||local.endsWith(".")||local.includes("..")||! /^[\p{L}\p{N}.!#$%&'*+/=?^_`{|}~-]+$/u.test(local))return false;
 const labels=domain.split(".");return labels.length>1&&labels.every(part=>part.length>0&&part.length<=63&&/^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u.test(part));
}
export function hasImportEmail(row:ImportRow){return usableImportEmail(row.email);}
export function pendingContactFields(row:ImportRow){return [...row.missing,...row.invalid].filter(f=>f!=="E-mail");}
export function internalImportDocument(){return INTERNAL_DOCUMENT_PREFIX+crypto.randomUUID();}

export type ImportRecord = Record<string, unknown>;
export type ImportMapping = Partial<Record<ImportField, string>>;
const norm = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const aliases: Record<ImportField,string[]> = {
 name:["nome","name","nomedocliente","nomecliente","nomecompleto","fullname","displayname","display_name","razaosocial","empresa","cliente","customername","nickname"],
 email:["email","e-mail","mail","user_email","emailcliente","emailcontato","emailaddress"],
 whatsapp:["whatsapp","telefonewhatsapp","whatsappnumber","phone","phonenumber","telefone","celular","mobile","telefone1","fone","phone1","tel","telefonecelular"],
 taxId:["taxid","tax_id","cpf","cnpj","cpfcnpj","cnpjcpf","documento","document","documentnumber","numerodocumento"],
 accountType:["accounttype","tipo","tipopessoa","tipoconta","natureza","person_type","persontype","type"]
};
const object=(v:unknown):v is ImportRecord=>!!v&&typeof v==="object"&&!Array.isArray(v);
function leafValues(value:ImportRecord,prefix="",depth=0,result:Record<string,string>={}):Record<string,string>{
 if(depth>5)return result;
 for(const [key,v] of Object.entries(value)){
   if(key==="__proto__"||key==="constructor"||key==="prototype")continue;
   const path=prefix?prefix+"."+key:key;
   if(object(v))leafValues(v,path,depth+1,result);
   else if(typeof v==="string"||(typeof v==="number"&&Number.isFinite(v)))result[path]=String(v).trim().slice(0,1000);
   else if(Array.isArray(v)&&v.length===1&&typeof v[0]==="string")result[path]=v[0].trim().slice(0,1000);
 }
 return result;
}
function fieldFor(key:string):ImportField|undefined{
 const last=norm(key.split(".").pop()||key);
 return fields.find(f=>aliases[f].some(a=>norm(a)===last));
}
function score(r:ImportRecord){return new Set(Object.keys(leafValues(r)).map(fieldFor).filter(Boolean)).size;}
export function collectImportRecords(value:unknown):ImportRecord[]{
 const candidates:ImportRecord[][]=[];
 function walk(v:unknown,depth:number){
  if(depth>8)return;
  if(Array.isArray(v)){
    const rows=v.filter(object);
    if(rows.length&&rows.length===v.length)candidates.push(rows);
    // Wrappers or records with nested arrays
    if(depth<6) for(const child of rows.slice(0,20))walk(child,depth+1);
  } else if(object(v)){
    const values=Object.values(v);
    if(values.length&&values.every(object)&&!Object.keys(v).some(fieldFor)) candidates.push(values as ImportRecord[]);
    if(score(v)>=2||Object.keys(leafValues(v)).some(k=>fieldFor(k)==="email"))candidates.push([v]);
    for(const child of values)if(object(child)||Array.isArray(child))walk(child,depth+1);
  }
 }
 walk(value,0);
 const weight=(rows:ImportRecord[])=>Math.max(0,...rows.slice(0,10).map(score))*3+(rows.length>1?2:0);
 candidates.sort((a,b)=>weight(b)-weight(a)||b.length-a.length);
 const rows=candidates[0]||[];
 if(!rows.length)throw new Error("Nenhum registro estruturado encontrado no arquivo.");
 return rows;
}
const entities = (s:string)=>s.replace(/&(#\d+|#x[\da-fA-F]+|amp|lt|gt|apos|quot);/g,(_,e:string)=>{
 if(e[0]==="#"){const n=e[1].toLowerCase()==="x"?parseInt(e.slice(2),16):parseInt(e.slice(1),10);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):"";}
 return ({amp:"&",lt:"<",gt:">",apos:"'",quot:'"'} as Record<string,string>)[e]||"";
});
type XmlNode={name:string;text:string;data:Record<string,unknown>;};
function add(data:Record<string,unknown>,key:string,value:unknown){
 if(key==="__proto__"||key==="constructor"||key==="prototype")return;
 if(Object.prototype.hasOwnProperty.call(data,key)){const old=data[key];if(Array.isArray(old))old.push(value);else data[key]=[old,value];}else data[key]=value;
}
export function parseImportXml(xml:string){
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw new Error("XML com DTD ou entidades externas não é aceito.");
 const stack:XmlNode[]=[{name:"root",text:"",data:Object.create(null)}];
 const tokens=xml.matchAll(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<[^>]*>|[^<]+|</g);
 for(const [token] of tokens){
  const current=stack[stack.length-1];
  if(token.startsWith("<!--")||token.startsWith("<?"))continue;
  if(token.startsWith("<![CDATA[")){current.text+=token.slice(9,-3);continue;}
  if(!token.startsWith("<")){current.text+=entities(token);continue;}
  if(token.startsWith("</")){
   const close=token.slice(2,-1).trim();
   if(stack.length===1||current.name!==close)throw new Error("XML inválido: elementos não correspondem.");
   stack.pop();
   const key=close.split(":").pop()!;
   const value=Object.keys(current.data).length?current.data:passwordHeaders.has(norm(key))?current.text:current.text.trim();
   add(stack[stack.length-1].data,key,value);continue;
  }
  const match=/^<([\w:.-]+)\b([\s\S]*?)\/?\s*>$/.exec(token);
  if(!match||stack.length>25)throw new Error("XML inválido ou muito profundo.");
  const node:XmlNode={name:match[1],text:"",data:Object.create(null)};
  for(const m of match[2].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))add(node.data,m[1].split(":").pop()!,entities(m[2]??m[3]??""));
  if(/\/\s*>$/.test(token))add(current.data,node.name.split(":").pop()!,Object.keys(node.data).length?node.data:"");
  else stack.push(node);
 }
 if(stack.length!==1)throw new Error("XML inválido: elemento não encerrado.");
 return stack[0].data;
}
export function parseImportSource(source:string,format?:string){
 const cleaned=source.trim().replace(/^\uFEFF/,"");
 if(!cleaned)throw new Error("Arquivo vazio.");
 if(new TextEncoder().encode(cleaned).byteLength>IMPORT_MAX_BYTES)throw new Error("O arquivo deve ter até 50 MB.");
 const content=format==="xml"||cleaned.startsWith("<")?parseImportXml(cleaned):JSON.parse(cleaned);
 return collectImportRecords(content);
}
export function headersFor(rows:ImportRecord[]){
 return [...new Set(rows.slice(0,50).flatMap(r=>Object.keys(leafValues(r))))].slice(0,100);
}
// Retain an explicit, unambiguous legacy registration date. Otherwise use the real import date.
export function parseImportRegistrationDate(value:unknown,now=Date.now()):string|undefined{
 if(typeof value!=="string")return;
 const text=value.trim();
 const br=/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
 const iso=/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i.exec(text);
 if(!br&&!iso)return;
 const year=Number(br?br[3]:iso![1]),month=Number(br?br[2]:iso![2]),day=Number(br?br[1]:iso![3]);
 const date=new Date(Date.UTC(year,month-1,day));
 if(year<1900||date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return;
 const parts=(br||iso)!,h=Number(parts[4]||0),m=Number(parts[5]||0),sec=Number(parts[6]||0);
 if(h>23||m>59||sec>59)return;
 const nominal=br?br[3]+"-"+br[2]+"-"+br[1]+"T"+(br[4]||"00")+":"+(br[5]||"00")+":"+(br[6]||"00")+"-03:00":iso![4]?text.replace(" ","T")+(/Z$|[+-]\d{2}:?\d{2}$/i.test(text)?"":"-03:00"):text+"T00:00:00-03:00";
 const timestamp=Date.parse(nominal);
 return Number.isFinite(timestamp)&&timestamp<=now?new Date(timestamp).toISOString():undefined;
}
const registrationDateHeaders=new Set(["createdat","registeredat","registereddate","userregistered","registrationdate","datecreated","datacadastro","datadocadastro","datadecadastro","dataregistro","dataderegistro","cadastradoem","criadoem","datacriacao"]);
export function mapImportRow(record:ImportRecord,mapping:ImportMapping={}):ImportInput{
 const flat=leafValues(record);
 const get=(f:ImportField)=>{
  if(mapping[f]&&Object.prototype.hasOwnProperty.call(flat,mapping[f]!)&&flat[mapping[f]!])return flat[mapping[f]!]||"";
  for(const alias of aliases[f]){const key=Object.keys(flat).find(k=>norm(k.split(".").pop()!)===norm(alias)&&flat[k]);if(key)return flat[key];}
  return "";
 };
 const dateKey=Object.keys(flat).find(key=>registrationDateHeaders.has(norm(key.split(".").pop()||key)));
 const sourceCreatedAt=dateKey?parseImportRegistrationDate(flat[dateKey]):undefined;
 return {name:get("name"),email:get("email"),whatsapp:get("whatsapp"),taxId:get("taxId"),accountType:get("accountType"),...(sourceCreatedAt?{sourceCreatedAt}:{})};
}
const passwordHeaders=new Set(["senha","password","pwd","pass","userpass","userpassword","senhaatual","senhaoriginal","senhaplain","plaintextpassword","senhaemtexto"]);
export function usableImportPassword(value:unknown):value is string {
 if(typeof value!=="string"||value.length<8||value.length>256||!value.trim()||/[\u0000-\u001f\u007f]/.test(value))return false;
 // Known password representations are not usable plaintext. Never try to authenticate or convert them.
 if(/^\$|^\{[^}]+\}|^\s*(?:sha(?:1|256|512)?|md5|bcrypt|argon2|pbkdf2|scrypt|hash|encrypted)[:$]/i.test(value)||/^[\da-f]{32,}$/i.test(value)||/^[a-z0-9+/=_-]{40,}$/i.test(value)||/^[*•]+$/.test(value)||/^(?:null|undefined|sem senha|nao informado|não informado)$/i.test(value.trim()))return false;
 return true;
}
export function extractImportPassword(record:ImportRecord):string|undefined {
 function search(v:ImportRecord,depth=0):string|undefined{
  if(depth>5)return;
  for(const [key,value] of Object.entries(v)){
   if(["__proto__","constructor","prototype"].includes(key))continue;
   if(passwordHeaders.has(norm(key))&&usableImportPassword(value))return value;
   if(object(value)){const nested=search(value,depth+1);if(nested)return nested;}
  }
 }
 return search(record);
}
/** Finish one in-flight batch before respecting a request to stop. Starting at the returned
 * cursor resumes exactly at the next unseen row; callers keep committed results. */
export async function runImportBatches<T,U>(rows:T[],start:number,size:number,shouldStop:()=>boolean,send:(batch:T[],index:number)=>Promise<U[]>,completed:(outcomes:U[],next:number)=>void){
 let cursor=start;
 while(cursor<rows.length&&!shouldStop()){
  const batch=rows.slice(cursor,cursor+size),outcomes=await send(batch,cursor);
  if(outcomes.length!==batch.length)throw new Error("Um lote retornou uma quantidade inesperada de resultados.");
  cursor+=batch.length;completed(outcomes,cursor);
 }
 return cursor;
}
export function validateImportInput(value:Partial<ImportInput>,checkCpf:(s:string)=>boolean,checkCnpj:(s:string)=>boolean):ImportRow{
 const name=String(value.name||"").trim().slice(0,120);
 const email=String(value.email||"").trim().toLowerCase().slice(0,1000);
 const rawValue=String(value.taxId||"").trim();
 const rawTax=isInternalDocument(rawValue)?"":rawValue.slice(0,40);
 const taxId=rawTax.replace(/\D/g,"");
 let whatsapp=String(value.whatsapp||"").trim().slice(0,40).replace(/\D/g,"");
 if(whatsapp.startsWith("55")&&(whatsapp.length===12||whatsapp.length===13))whatsapp=whatsapp.slice(2);
 const account=norm(String(value.accountType||""));
 const accountType=taxId.length===14||["empresa","pessoajuridica","pj","juridica","cnpj"].includes(account)?"empresa":"particular";
 const missing:string[]=[],invalid:string[]=[];
 if(!name)missing.push("Nome");
 if(!email)missing.push("E-mail");else if(!usableImportEmail(email))invalid.push("E-mail");
 if(!taxId)missing.push("CPF/CNPJ");else if(!(accountType==="empresa"?checkCnpj(taxId):checkCpf(taxId)))invalid.push("CPF/CNPJ");
 if(!whatsapp)missing.push("WhatsApp");else if(whatsapp.length<10||whatsapp.length>11)invalid.push("WhatsApp");
 const sourceCreatedAt=parseImportRegistrationDate(value.sourceCreatedAt);
 return {name,email,taxId:taxId||rawTax,whatsapp,accountType,missing,invalid,...(sourceCreatedAt?{sourceCreatedAt}:{})};
}

const IMPORT_MAX_COLUMNS=128;
const IMPORT_MAX_EXPANDED_BYTES=30_000_000;

/** Keep table data as strings, including leading zeroes used in CPF and telephone fields. */
export function decodeImportCsv(buffer:ArrayBuffer):string {
 const bytes=new Uint8Array(buffer);
 if(bytes[0]===0xff&&bytes[1]===0xfe)return new TextDecoder("utf-16le").decode(buffer);
 if(bytes[0]===0xfe&&bytes[1]===0xff)return new TextDecoder("utf-16be").decode(buffer);
 try{return new TextDecoder("utf-8",{fatal:true}).decode(buffer);}
 catch{return new TextDecoder("windows-1252").decode(buffer);}
}
function tableRecords(rows:string[][]):ImportRecord[]{
 const nonempty=rows.filter(row=>row.some(cell=>cell.trim()!==""));
 if(nonempty.length<2)throw new Error("A planilha precisa de uma linha de cabeçalho e pelo menos um registro.");
 const seen=new Set<string>();
 const headers=nonempty[0].map((cell,index)=>{
  const header=cell.replace(/^\uFEFF/,"").trim().slice(0,200);
  if(!header||/^(?:__proto__|prototype|constructor)$/i.test(header))return "";
  // Keep duplicate columns distinct rather than silently overwriting the first.
  let key=header;
  if(seen.has(key)){key=header+"_"+(index+1);while(seen.has(key))key+="_";}
  seen.add(key);return key;
 });
 if(!headers.some(Boolean))throw new Error("Não foi possível localizar o cabeçalho da planilha.");
 return nonempty.slice(1).map(row=>{
  const record:ImportRecord=Object.create(null);
  for(let i=0;i<headers.length;i++)if(headers[i])record[headers[i]]=String(row[i]??"").slice(0,1000);
  return record;
 });
}
function detectCsvDelimiter(source:string){
 let quoted=false,comma=0,semicolon=0,content=false;
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(c==='"'){if(quoted&&source[i+1]==='"'){i++;continue;}quoted=!quoted;content=true;continue;}
  if(quoted)continue;
  if(c==="," ){comma++;content=true;}
  else if(c===";"){semicolon++;content=true;}
  else if(c==="\r"||c==="\n"){if(content)break;comma=0;semicolon=0;}
  else if(!/\s/.test(c))content=true;
 }
 return semicolon>comma?";":",";
}
/** CSV parser handles RFC4180-style quoting, escaped quotes and embedded line breaks. */
export function parseImportCsv(source:string):ImportRecord[]{
 const clean=source.replace(/^\uFEFF/,"");
 if(new TextEncoder().encode(clean).byteLength>IMPORT_MAX_BYTES)throw new Error("O arquivo deve ter até 50 MB.");
 const delimiter=detectCsvDelimiter(clean);
 const rows:string[][]=[];
 let row:string[]=[],field="",quoted=false,closed=false;
 const pushField=()=>{if(row.length>=IMPORT_MAX_COLUMNS)throw new Error("A planilha excede 128 colunas.");row.push(field);field="";closed=false;};
 const pushRow=()=>{pushField();if(row.some(cell=>cell.trim()!==""))rows.push(row);row=[];};
 for(let i=0;i<clean.length;i++){
  const c=clean[i];
  if(quoted){
   if(c==='"'){if(clean[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}
   else field+=c;
   continue;
  }
  if(c===delimiter){pushField();continue;}
  if(c==="\r"||c==="\n"){if(c==="\r"&&clean[i+1]==="\n")i++;pushRow();continue;}
  if(closed){if(c===" "||c==="\t")continue;throw new Error("CSV inválido: conteúdo depois das aspas de fechamento.");}
  if(c==='"'&&!field.trim()){field="";quoted=true;continue;}
  field+=c;
 }
 if(quoted)throw new Error("CSV inválido: campo entre aspas não encerrado.");
 if(row.length||field||closed)pushRow();
 return tableRecords(rows);
}

/** Inspect and bound real ZIP expansion before SheetJS reads XLSX. No files are extracted to disk. */
async function checkXlsxZip(buffer:ArrayBuffer){
 const bytes=new Uint8Array(buffer),view=new DataView(buffer);
 const u16=(o:number)=>view.getUint16(o,true),u32=(o:number)=>view.getUint32(o,true);
 if(bytes.length<22||u32(0)!==0x04034b50)throw new Error("Arquivo XLSX inválido.");
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
  if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}
 }
 if(end<0)throw new Error("Arquivo XLSX inválido: diretório ZIP ausente.");
 const count=u16(end+10),directorySize=u32(end+12),directoryOffset=u32(end+16);
 if(u16(end+4)!==0||u16(end+6)!==0||u16(end+8)!==count||count>5000||directoryOffset+directorySize>end)throw new Error("Estrutura XLSX incompatível ou excessiva.");
 let cursor=directoryOffset,expanded=0;
 for(let i=0;i<count;i++){
  if(cursor+46>directoryOffset+directorySize||u32(cursor)!==0x02014b50)throw new Error("Diretório XLSX inválido.");
  const flags=u16(cursor+8),method=u16(cursor+10),compressed=u32(cursor+20),expected=u32(cursor+24),nameSize=u16(cursor+28),extraSize=u16(cursor+30),commentSize=u16(cursor+32),localOffset=u32(cursor+42);
  cursor+=46+nameSize+extraSize+commentSize;
  if(cursor>directoryOffset+directorySize||(flags&1)!==0||![0,8].includes(method)||expanded+expected>IMPORT_MAX_EXPANDED_BYTES||localOffset+30>directoryOffset||u32(localOffset)!==0x04034b50)throw new Error("O XLSX é protegido, inválido ou excede o limite de descompressão (30 MB).");
  const start=localOffset+30+u16(localOffset+26)+u16(localOffset+28);
  if(start+compressed>directoryOffset)throw new Error("Estrutura XLSX inválida.");
  if(method===0){if(compressed!==expected)throw new Error("Tamanho XLSX inválido.");expanded+=expected;continue;}
  // Verify actual decompressed byte counts, not just attacker-controlled ZIP metadata.
  if(typeof DecompressionStream==="undefined")throw new Error("Seu navegador não suporta a validação de arquivos XLSX. Use CSV ou atualize o navegador.");
  const stream=new Blob([buffer.slice(start,start+compressed)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader=stream.getReader();let actual=0;
  try{
   while(true){const part=await reader.read();if(part.done)break;actual+=part.value.byteLength;if(expanded+actual>IMPORT_MAX_EXPANDED_BYTES||actual>expected)throw new Error("O XLSX excede o limite de descompressão (30 MB) ou declara tamanho incorreto.");}
  }finally{await reader.cancel().catch(()=>{});}
  if(actual!==expected)throw new Error("Tamanho XLSX inválido.");
  expanded+=actual;
 }
 if(cursor!==directoryOffset+directorySize)throw new Error("Diretório XLSX inválido.");
}

export async function parseImportSpreadsheet(buffer:ArrayBuffer,format:"xls"|"xlsx"):Promise<ImportRecord[]>{
 if(!buffer.byteLength||buffer.byteLength>IMPORT_MAX_BYTES)throw new Error("O arquivo deve ter até 50 MB.");
 if(format==="xlsx")await checkXlsxZip(buffer);
 else {
  const b=new Uint8Array(buffer);
  const ole=[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((v,i)=>b[i]===v);
  const biff=b.length>=4&&b[0]===0x09&&[0,2,4,8].includes(b[1]);
  if(!ole&&!biff)throw new Error("Arquivo XLS inválido. Salve-o no formato Excel 97–2003 ou CSV.");
 }
 // Loaded only when a spreadsheet is selected in the admin browser.
 // SheetJS CE parses values; it does not run formulas, macros or external links.
 const XLSX=await import("xlsx");
 const workbook=XLSX.read(buffer,{
  type:"array",sheets:0,cellFormula:true,cellHTML:false,
  cellStyles:false,cellNF:false,bookVBA:false,bookFiles:false,
 });
 const first=workbook.SheetNames[0],sheet=first&&workbook.Sheets[first];
 if(!sheet||!sheet["!ref"])throw new Error("A primeira aba da planilha está vazia.");
 const range=XLSX.utils.decode_range(sheet["!ref"]);
 const fullRef=sheet["!fullref"];
 const original=fullRef?XLSX.utils.decode_range(fullRef):range;
 if(original.e.r<0||original.e.r>=1048576||range.e.r<0||range.e.r>=1048576)throw new Error("Intervalo de linhas da planilha inválido.");
 if(original.e.c-original.s.c+1>IMPORT_MAX_COLUMNS||range.e.c-range.s.c+1>IMPORT_MAX_COLUMNS)throw new Error("A planilha excede 128 colunas.");
 // Walk actual populated cells, not a possibly enormous declared empty rectangle.
 // This allows large real sheets while avoiding a sparse-range memory explosion.
 const populated=new Map<number,string[]>();
 for(const [address,cell] of Object.entries(sheet)){
  if(!/^[A-Z]+[1-9]\d*$/.test(address))continue;
  const {r,c}=XLSX.utils.decode_cell(address);
  if(r<range.s.r||r>range.e.r||c<range.s.c||c>range.e.c)continue;
  // Formula and array-formula outputs are deliberately excluded, even cached values.
  if(!cell||cell.f||cell.F||cell.t==="e")continue;
  const value=String(cell.w??XLSX.utils.format_cell(cell));
  if(!value.trim())continue;
  let row=populated.get(r);if(!row){row=[];populated.set(r,row);}
  row[c-range.s.c]=value;
 }
 return tableRecords([...populated.entries()].sort((a,b)=>a[0]-b[0]).map(([,row])=>row));
}
