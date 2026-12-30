// ZIP (STORE) with data descriptors: bodies are streamed; never buffer the archive.
export const BACKUP_FORMAT='jornal-balcao/1';
export const secretName=/(password|senha|secret|token|private.?key|api.?key|service.?account|credentials|smtp_username|mapbox_access|google_maps_api)/i;
export function portable(value:any):any {
 if(Array.isArray(value))return value.map(portable);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!secretName.test(k)&&!k.startsWith('_private_')).map(([k,v])=>[k,portable(v)]));
 if(typeof value==='string'&&/^[\[{]/.test(value)){try{return JSON.stringify(portable(JSON.parse(value)));}catch{}}
 return value;
}
export function portableRow(table:string,row:Record<string,any>){
 if(table==='portal_settings'&&(secretName.test(String(row.setting_key))||String(row.setting_key).startsWith('_private_')))return null;
 const result:Record<string,any>={};for(const [k,v]of Object.entries(row))result[k]=secretName.test(k)?(v===null?null:'RESET_REQUIRED_AFTER_MIGRATION'):portable(v);return result;
}
export function safeEntry(name:string){if(!name||name.length>700||name.startsWith('/')||/^[a-z]:/i.test(name)||new TextEncoder().encode(name).length>700||name.split('/').some(p=>!p)||name.includes('\\')||name.split('/').some(p=>p==='..'||p==='.')||/[\x00-\x1f]/.test(name))throw new Error('Caminho de arquivo inválido.');return name;}
export async function sha256(bytes:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes as BufferSource)),x=>x.toString(16).padStart(2,'0')).join('');}
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function updateCrc(crc:number,b:Uint8Array){for(const n of b)crc=crcTable[(crc^n)&255]^(crc>>>8);return crc;}
function header(length:number,values:[number,number,number][]){const b=new Uint8Array(length),v=new DataView(b.buffer);for(const[o,n,size]of values)size===2?v.setUint16(o,n,true):v.setUint32(o,n,true);return b;}
export type ZipEntry={name:string;size:number;open:()=>Promise<ReadableStream<Uint8Array>>};
export function zipStream(entries:ZipEntry[]){
 async function* generate(){let offset=0;const central:Uint8Array[]=[];
 for(const e of entries){const name=new TextEncoder().encode(safeEntry(e.name));if(offset+e.size>0xffff0000)throw new Error('Pacote excede o limite ZIP de 4 GB.');const start=offset;
 const local=header(30,[[0,0x04034b50,4],[4,20,2],[6,0x808,2],[26,name.length,2]]);yield local;yield name;offset+=30+name.length;
 const reader=(await e.open()).getReader();let crc=0xffffffff,size=0;try{while(true){const chunk=await reader.read();if(chunk.done)break;crc=updateCrc(crc,chunk.value);size+=chunk.value.length;offset+=chunk.value.length;yield chunk.value;}}finally{reader.releaseLock();}
 if(size!==e.size)throw new Error('Tamanho divergente durante exportação.');crc=(crc^0xffffffff)>>>0;
 yield header(16,[[0,0x08074b50,4],[4,crc,4],[8,size,4],[12,size,4]]);offset+=16;
 const c=header(46,[[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x808,2],[16,crc,4],[20,size,4],[24,size,4],[28,name.length,2],[42,start,4]]);central.push(c,name);
 }const centralStart=offset;for(const c of central){yield c;offset+=c.length;}yield header(22,[[0,0x06054b50,4],[8,entries.length,2],[10,entries.length,2],[12,offset-centralStart,4],[16,centralStart,4]]);
 }
 const gen=generate();return new ReadableStream<Uint8Array>({async pull(c){try{const n=await gen.next();n.done?c.close():c.enqueue(n.value);}catch(e){c.error(e);}},async cancel(){await gen.return(undefined);}});
}
// Reads only our portable uncompressed ZIP format; rejects encryption, duplicate paths and zip bombs.
export async function zipDirectory(file:File){
 if(file.size<22)throw new Error('ZIP inválido.');
 const tail=new Uint8Array(await file.slice(Math.max(0,file.size-65557)).arrayBuffer());const tailView=new DataView(tail.buffer);let end=-1;
 for(let i=tail.length-22;i>=0;i--)if(tailView.getUint32(i,true)===0x06054b50&&i+22+tailView.getUint16(i+20,true)===tail.length){end=i;break;}
 if(end<0)throw new Error('ZIP inválido.');
 const ev=new DataView(tail.buffer,end),size=ev.getUint32(12,true),offset=ev.getUint32(16,true),count=ev.getUint16(10,true);
 if(ev.getUint16(4,true)||ev.getUint16(6,true)||count!==ev.getUint16(8,true)||count>=60000||size>16_000_000||offset+size!==file.size-tail.length+end)throw new Error('Diretório ZIP inválido ou formato não suportado.');
 const data=new Uint8Array(await file.slice(offset,offset+size).arrayBuffer()),view=new DataView(data.buffer),entries:any[]=[],seen=new Set<string>();let pos=0;const ranges:Array<[number,number]>=[];
 while(pos<data.length){
  if(pos+46>data.length||view.getUint32(pos,true)!==0x02014b50)throw new Error('Diretório corrompido.');
  const flags=view.getUint16(pos+8,true),method=view.getUint16(pos+10,true),length=view.getUint32(pos+24,true),nl=view.getUint16(pos+28,true),extra=view.getUint16(pos+30,true),comment=view.getUint16(pos+32,true),local=view.getUint32(pos+42,true),crc=view.getUint32(pos+16,true);
  if(pos+46+nl+extra+comment>data.length||local+30>offset||view.getUint16(pos+34,true))throw new Error('Entrada ZIP fora dos limites.');
  const name=safeEntry(new TextDecoder('utf-8',{fatal:true}).decode(data.slice(pos+46,pos+46+nl)));
  if(method!==0||(flags&~0x808)||length!==view.getUint32(pos+20,true)||seen.has(name))throw new Error('Use ZIP STORE sem criptografia, sem nomes duplicados.');seen.add(name);
  const lh=new DataView(await file.slice(local,local+30).arrayBuffer()),ln=lh.getUint16(26,true),le=lh.getUint16(28,true);const start=local+30+ln+le;
  if(lh.getUint32(0,true)!==0x04034b50||lh.getUint16(6,true)!==flags||lh.getUint16(8,true)!==method||ln!==nl||start+length+((flags&8)?16:0)>offset)throw new Error('Cabeçalho ZIP inválido.');
  if(await file.slice(local+30,local+30+ln).text()!==name)throw new Error('Nome ZIP divergente.');
  if(!(flags&8)&&(lh.getUint32(14,true)!==crc||lh.getUint32(18,true)!==length||lh.getUint32(22,true)!==length))throw new Error('Tamanho ZIP divergente.');
  if(flags&8){const dd=new DataView(await file.slice(start+length,start+length+16).arrayBuffer());if(dd.getUint32(0,true)!==0x08074b50||dd.getUint32(4,true)!==crc||dd.getUint32(8,true)!==length||dd.getUint32(12,true)!==length)throw new Error('Descritor ZIP inválido.');}
  ranges.push([local,start+length+((flags&8)?16:0)]);entries.push({name,size:length,start,crc});pos+=46+nl+extra+comment;
 }
 if(entries.length!==count)throw new Error('Contagem ZIP divergente.');ranges.sort((a,b)=>a[0]-b[0]);if(ranges.some((r,i)=>i&&r[0]<ranges[i-1][1]))throw new Error('Entradas ZIP sobrepostas.');
 for(const e of entries){let crc=0xffffffff;const reader=file.slice(e.start,e.start+e.size).stream().getReader();try{while(true){const chunk=await reader.read();if(chunk.done)break;crc=updateCrc(crc,chunk.value);}}finally{reader.releaseLock();}if(((crc^0xffffffff)>>>0)!==e.crc)throw new Error('CRC inválido: '+e.name);}
 return entries;
}

export function migrateDomain(value:any,from:string,to:string):any {
 if(Array.isArray(value))return value.map(v=>migrateDomain(v,from,to));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,migrateDomain(v,from,to)]));
 if(typeof value==='string'&&from!==to){
  if(/^[\[{]/.test(value)){try{return JSON.stringify(migrateDomain(JSON.parse(value),from,to));}catch{}}
  if(value===from)return to;
  return value.split(from+'/').join(to+'/').split(from+'"').join(to+'"');
 }
 return value;
}
