import type {ExportManifest} from './database-json-export';
export async function buildDatabaseJson(manifest:ExportManifest,readPage:(table:string,offset:number,expected:number)=>Promise<{rows:Record<string,unknown>[];nextOffset:number|null;total:number}>,progress:(table:string,done:number,total:number)=>void=()=>{}){
 const parts:BlobPart[]=[JSON.stringify({format:manifest.format,startedAt:manifest.startedAt,notes:manifest.notes}).slice(0,-1)+',"tables":{'];
 let tableIndex=0,totalRows=0;
 const counts:Record<string,number>={};
 for(const table of manifest.tables){
  if(tableIndex++)parts.push(',');
  parts.push(JSON.stringify(table.name)+':'+JSON.stringify({...table,rows:undefined}).slice(0,-1)+',"rows":[');
  let offset=0,first=true;
  do{
   const page=await readPage(table.name,offset,table.count);
   if(page.total!==table.count||page.nextOffset!==null&&(page.nextOffset!==offset+page.rows.length||!page.rows.length))throw new Error('Paginação inconsistente: '+table.name);
   if(page.rows.length){parts.push((first?'':',')+JSON.stringify(page.rows).slice(1,-1));first=false;}
   offset+=page.rows.length;progress(table.name,offset,table.count);
   if(page.nextOffset===null)break;
  }while(true);
  if(offset!==table.count)throw new Error('Exportação incompleta: '+table.name);
  counts[table.name]=offset;totalRows+=offset;parts.push(']}');
 }
 parts.push('},"summary":'+JSON.stringify({completedAt:new Date().toISOString(),tableCount:manifest.tables.length,totalRows,counts,complete:true})+'}');
 const blob=new Blob(parts,{type:'application/json;charset=utf-8'});
 return {blob,tableCount:manifest.tables.length,totalRows,filename:`jornal-balcao-dados-${manifest.startedAt.replace(/[:.]/g,'-')}.json`};
}
