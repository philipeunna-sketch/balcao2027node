"use client";
import {useEffect,useRef,useState} from "react";
import {IMPORT_MAX_BYTES,IMPORT_BATCH_SIZE,decodeImportCsv,parseImportCsv,parseImportSpreadsheet,parseImportSource,headersFor,mapImportRow,extractImportPassword,hasImportEmail,runImportBatches,type ImportMapping,type ImportRecord,type ImportRow,type ImportField} from "../../lib/customer-import";
type Outcome={name:string;email:string;status:string;details:string};
function safeSourceUrl(value:string){
 const url=new URL(value);
 const host=url.hostname.toLowerCase().replace(/\.$/,"");
 if(url.protocol!=="https:"||url.username||url.password||url.port||!host.includes(".")||host.includes(":")||/^\d+(?:\.\d+)+$/.test(host)||/\.(?:localhost|local|internal|lan|home|test|invalid)$/.test(host)||host==="localhost")throw new Error("Informe uma URL HTTPS pública, sem credenciais ou porta personalizada.");
 return url.href;
}
async function getSource(value:string){
 const response=await fetch(safeSourceUrl(value),{credentials:"omit",mode:"cors",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(30000)});
 if(!response.ok||!response.body)throw new Error("Não foi possível baixar o JSON. Baixe o arquivo e envie-o manualmente.");
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let size=0,content="";
 try{
  while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>IMPORT_MAX_BYTES)throw new Error("O arquivo deve ter até 50 MB.");content+=decoder.decode(chunk.value,{stream:true});}
  return content+decoder.decode();
 }finally{await reader.cancel().catch(()=>{});}
}
const label:Record<ImportField,string>={name:"Nome",email:"E-mail",whatsapp:"WhatsApp",taxId:"CPF/CNPJ",accountType:"Tipo"};
const statusLabel:Record<string,string>={imported:"Conta ativa",imported_pending:"Ativa com pendências",pending:"Sem e-mail válido",duplicate:"Duplicado"};
export default function CustomerImport({onComplete}:{onComplete?:()=>void}){
 const [file,setFile]=useState<File|null>(null),[url,setUrl]=useState(""),[mode,setMode]=useState<"file"|"link">("file"),[useAI,setUseAI]=useState(false),[rows,setRows]=useState<ImportRow[]>([]),[pending,setPending]=useState<ImportRow[]>([]),[outcomes,setOutcomes]=useState<Outcome[]>([]),[status,setStatus]=useState(""),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[page,setPage]=useState(0),[resultPage,setResultPage]=useState(0),[review,setReview]=useState(false);
 const secrets=useRef(new Map<number,string>()),stopRequested=useRef(false),cursor=useRef(0),committedResults=useRef<Outcome[]>([]);
 const [committing,setCommitting]=useState(false),[stopping,setStopping]=useState(false),[processed,setProcessed]=useState(0);
 function resetCommit(){stopRequested.current=false;cursor.current=0;committedResults.current=[];secrets.current.clear();setProcessed(0);setProgress(0);setOutcomes([]);setResultPage(0);}
 async function loadPending(){try{
  const all:ImportRow[]=[];let offset:number|null=0;
  while(offset!==null){const r:Response=await fetch("/api/admin/customer-import?offset="+offset,{cache:"no-store"});const d:{pending?:ImportRow[];nextOffset?:number|null;error?:string}=await r.json();if(!r.ok)throw new Error(d.error);all.push(...(d.pending||[]));const next:number|null|undefined=d.nextOffset;offset=typeof next==="number"&&next>offset?next:null;}
  setPending(all);
 }catch{/* Preserve the previously loaded list if a page fails. */}}
 async function sendImport(body:unknown){
  const r=await fetch("/api/admin/customer-import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Falha no processamento.");return d;
 }
 useEffect(()=>{void loadPending();return()=>{stopRequested.current=true;secrets.current.clear();};},[]);
 async function process(){
  resetCommit();setBusy(true);setStatus("Lendo o arquivo completo...");setRows([]);setPage(0);setReview(false);
  try{
   let records:ImportRecord[];
   if(mode==="file"){
    if(!file)throw new Error("Selecione um arquivo XML, JSON, XLS, XLSX ou CSV.");
    if(file.size>IMPORT_MAX_BYTES)throw new Error("O arquivo deve ter até 50 MB.");
    const extension=file.name.toLowerCase().split(".").pop();
    const buffer=await file.arrayBuffer();
    if(extension==="xls"||extension==="xlsx")records=await parseImportSpreadsheet(buffer,extension);
    else if(extension==="csv")records=parseImportCsv(decodeImportCsv(buffer));
    else records=parseImportSource(decodeImportCsv(buffer),extension==="xml"?"xml":"json");
   }else records=parseImportSource(await getSource(url),"json");
   if(stopRequested.current)throw new Error("Prévia cancelada. Nenhuma conta foi criada.");
   let mapping:ImportMapping={},aiStatus="Mapeamento automático local.";
   if(useAI){
    const result=await sendImport({action:"mapping",headers:headersFor(records),useAI:true});
    mapping=result.mapping||{};aiStatus=result.aiStatus;
   }
   const all:ImportRow[]=[],emails=new Set<string>(),ids=new Set<string>();
   for(let i=0;i<records.length;i+=IMPORT_BATCH_SIZE){
    if(stopRequested.current)throw new Error("Prévia cancelada. Nenhuma conta foi criada.");
    const batch=records.slice(i,i+IMPORT_BATCH_SIZE).map((record,index)=>{
     const password=extractImportPassword(record);if(password!==undefined)secrets.current.set(i+index,password);
     return mapImportRow(record,mapping);
    });
    const data=await sendImport({action:"preview-rows",rows:batch});
    if(stopRequested.current)throw new Error("Prévia cancelada. Nenhuma conta foi criada.");
    if(!Array.isArray(data.rows)||data.rows.length!==batch.length)throw new Error("A prévia retornou menos registros que o esperado. Nenhum contato foi gravado.");
    for(const row of data.rows as ImportRow[]){
     const validEmail=hasImportEmail(row);
     if(validEmail&&emails.has(row.email)&&!row.duplicate)row.duplicate="E-mail repetido no arquivo.";
     if(validEmail&&!row.duplicate){
      emails.add(row.email);
      if(row.taxId&&!row.invalid.some(f=>f.startsWith("CPF/CNPJ"))){
       if(ids.has(row.taxId))row.invalid.push("CPF/CNPJ já cadastrado");else ids.add(row.taxId);
      }
     }
     all.push(row);
    }
    setProgress(Math.round(100*all.length/records.length));setStatus("Preparando "+all.length+" de "+records.length+" registros...");
   }
   setRows(all);setStatus(aiStatus+" Todos os "+all.length+" registros foram processados. Confira os campos antes de confirmar.");
  }catch(e){secrets.current.clear();setStatus(e instanceof Error?e.message:"Não foi possível processar o arquivo. Para links sem CORS, baixe e envie o JSON.");}
  finally{setBusy(false);setStopping(false);setProgress(0);}
 }
 function edit(index:number,field:ImportField,value:string){if(index<cursor.current)return;setRows(current=>current.map((r,i)=>i===index?{...r,[field]:value,duplicate:undefined}:r));}
 async function commit(){
  if(!rows.length||(!cursor.current&&!confirm("Confirmar importação? Registros com e-mail válido criarão contas ativas, mesmo com outros dados pendentes. Sem e-mail válido, o registro ficará na fila de revisão. Contas existentes não serão modificadas e nenhum e-mail automático será enviado.")))return;
  stopRequested.current=false;setStopping(false);setBusy(true);setCommitting(true);setStatus("Importando...");
  try{
   const end=await runImportBatches(rows,cursor.current,10,()=>stopRequested.current,async(batch,start)=>{
    // Passwords never enter React row state, the preview endpoint, AI mapping, or reports.
    const toSend=batch.map((row,index)=>({...row,password:secrets.current.get(start+index)}));
    const data=await sendImport({action:"commit",rows:toSend});
    if(!Array.isArray(data.outcomes))throw new Error("Um lote retornou uma quantidade inesperada de resultados.");
    return data.outcomes as Outcome[];
   },(outcomes,next)=>{
    for(let i=cursor.current;i<next;i++)secrets.current.delete(i);
    cursor.current=next;committedResults.current.push(...outcomes);setOutcomes([...committedResults.current]);setProcessed(next);
    setProgress(Math.round(100*next/rows.length));setStatus("Importando "+next+" de "+rows.length+" registros...");
   });
   if(end<rows.length)setStatus("Importação pausada: "+end+" de "+rows.length+" registros processados. "+(rows.length-end)+" restantes. Pode continuar de onde parou.");
   else{
    setStatus("Importação concluída: "+end+" registros processados. Confira o relatório e revise as pendências.");setRows([]);setReview(false);setPage(0);secrets.current.clear();
   }
  }catch(e){setStatus("Importação interrompida: "+(e instanceof Error?e.message:"erro")+". Lotes anteriores permanecem salvos. Continue para repetir apenas o último lote não confirmado; contas existentes não serão sobrescritas.");}
  finally{setBusy(false);setCommitting(false);setStopping(false);onComplete?.();await loadPending();}
 }
 const current=rows.slice(page*25,page*25+25);
 const ready=rows.filter(r=>!r.duplicate&&hasImportEmail(r)&&!r.missing.length&&!r.invalid.length).length;
 const incomplete=rows.filter(r=>!r.duplicate&&hasImportEmail(r)&&(r.missing.length||r.invalid.length)).length;
 const withoutEmail=rows.filter(r=>!r.duplicate&&!hasImportEmail(r)).length;
 return <section className="panel-card" style={{marginBottom:16}}>
 <header className="admin-section-head"><div><h2>Importar usuários</h2><p>Importe contatos em XML, JSON, XLS, XLSX ou CSV. Contas com e-mail válido ficam ativas; dados faltantes entram como pendências. Senhas utilizáveis são protegidas por hash; quando ausentes, o acesso pode ser recuperado por e-mail.</p></div></header>
 <div className="integration-actions"><button type="button" className={mode==="file"?"primary-button":"soft-button"} disabled={busy} onClick={()=>setMode("file")}>Arquivo XML / JSON / Excel / CSV</button><button type="button" className={mode==="link"?"primary-button":"soft-button"} disabled={busy} onClick={()=>setMode("link")}>Link JSON</button></div>
 <div className="admin-user-form-grid" style={{margin:"12px 0"}}>
 {mode==="file"?<label>Selecionar arquivo<input type="file" accept=".xml,.json,.xls,.xlsx,.csv,application/json,text/xml,application/xml,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={e=>setFile(e.target.files?.[0]||null)}/><small>Até 50 MB, sem limite de quantidade de contatos. Processamento automático em lotes. Excel: primeira aba, com cabeçalho na primeira linha de dados. Fórmulas são ignoradas.</small></label>:<label>URL pública do JSON<input type="url" placeholder="https://..." value={url} disabled={busy} onChange={e=>setUrl(e.target.value)}/><small>Se o servidor da origem não permitir CORS, baixe o arquivo e use a primeira opção.</small></label>}
 <label className="admin-access-checkbox"><input type="checkbox" checked={useAI} disabled={busy} onChange={e=>setUseAI(e.target.checked)}/><span><strong>Usar IA para reconhecer colunas</strong><small>A integração recebe somente nomes de campos; dados pessoais permanecem no sistema.</small></span></label>
 </div>
 <div className="integration-actions"><button className="primary-button" type="button" disabled={busy} onClick={()=>void process()}>{busy?"Processando...":"Processar e pré-visualizar"}</button><button className="soft-button" type="button" disabled={busy||!pending.length} onClick={()=>{resetCommit();setRows(pending.map(r=>({...r})));setPage(0);setReview(true);setStatus("Corrija principalmente o e-mail dos registros antes de confirmar.");}}>Revisar fila sem e-mail ({pending.length})</button></div>
 {busy&&!committing&&<button type="button" className="soft-button" disabled={stopping} onClick={()=>{stopRequested.current=true;setStopping(true);setStatus("Cancelando a prévia após o lote atual...");}}>{stopping?"Cancelando…":"Cancelar preparação"}</button>}
 {committing&&<button type="button" className="soft-button" disabled={stopping} onClick={()=>{stopRequested.current=true;setStopping(true);setStatus("Pausa solicitada; aguardando o lote atual terminar...");}}>{stopping?"Parando após o lote atual…":"Pausar importação"}</button>}
 {status&&<p role="status" className="integration-status" style={{marginTop:12}}>{status}</p>}
 {(busy||processed>0)&&progress>0&&<progress max={100} value={progress} aria-label="Progresso do processamento" style={{width:"100%"}}/>}
 {!!rows.length&&<section style={{marginTop:20}}>
 <h3>{review?"Fila de revisão":"Prévia do arquivo"} · {rows.length} registros</h3><p>{ready} completos · {incomplete} ativos com pendências · {withoutEmail} sem e-mail válido · {rows.filter(r=>r.duplicate).length} duplicados (classificação inicial; o servidor revalida as edições).</p>
 <div style={{overflowX:"auto"}}><table style={{width:"100%",minWidth:840,borderCollapse:"collapse"}}><thead><tr>{Object.values(label).map(l=><th key={l} style={{textAlign:"left",padding:8}}>{l}</th>)}<th style={{textAlign:"left",padding:8}}>Data de cadastro</th><th style={{textAlign:"left",padding:8}}>Avaliação</th></tr></thead><tbody>{current.map((row,i)=><tr key={page*25+i}>{(Object.keys(label) as ImportField[]).map(f=><td key={f} style={{padding:5}}>{f==="accountType"?<select aria-label={label[f]} disabled={busy||page*25+i<processed} value={row[f]} onChange={e=>edit(page*25+i,f,e.target.value)}><option value="particular">Pessoa física</option><option value="empresa">Pessoa jurídica</option></select>:<input aria-label={label[f]} disabled={busy||page*25+i<processed} style={{width:"100%",minWidth:110}} value={row[f]} onChange={e=>edit(page*25+i,f,e.target.value)}/>}</td>)}<td style={{padding:8,fontSize:12}}>{row.sourceCreatedAt?new Date(row.sourceCreatedAt).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Data da importação"}</td><td style={{padding:8,fontSize:12}}>{row.duplicate||[...row.missing.map(f=>"Falta "+f),...row.invalid.map(f=>"Inválido "+f)].join("; ")||"Completo"}</td></tr>)}</tbody></table></div>
 <div className="integration-actions" style={{margin:"12px 0"}}><button type="button" className="soft-button" disabled={page===0||busy} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page+1} de {Math.ceil(rows.length/25)}</span><button type="button" className="soft-button" disabled={busy||(page+1)*25>=rows.length} onClick={()=>setPage(p=>p+1)}>Próxima</button><button type="button" className="primary-button" disabled={busy} onClick={()=>void commit()}>{processed?"Continuar importação":"Confirmar importação"}</button></div>
 <small>Contas com e-mail válido terão acesso ativo; corrija Nome, WhatsApp ou CPF/CNPJ pela lista Usuários. Apenas registros sem e-mail válido aguardam revisão. Nenhum e-mail de boas-vindas será enviado.</small>
 </section>}
 {!!outcomes.length&&<section style={{marginTop:16}}><h3>Resultado da importação</h3><p>{outcomes.filter(r=>r.status==="imported"||r.status==="imported_pending").length} contas ativas ({outcomes.filter(r=>r.status==="imported_pending").length} com pendências) · {outcomes.filter(r=>r.status==="pending").length} sem e-mail válido · {outcomes.filter(r=>r.status==="duplicate").length} duplicados</p><div style={{maxHeight:400,overflow:"auto"}}>{outcomes.slice(resultPage*100,resultPage*100+100).map((r,i)=><p key={i}><b>{r.name||"Sem nome"}</b> {r.email} · {statusLabel[r.status]} — {r.details}</p>)}</div>{outcomes.length>100&&<div className="integration-actions"><button type="button" className="soft-button" disabled={resultPage===0} onClick={()=>setResultPage(p=>p-1)}>Anterior</button><span>Página {resultPage+1} de {Math.ceil(outcomes.length/100)}</span><button type="button" className="soft-button" disabled={(resultPage+1)*100>=outcomes.length} onClick={()=>setResultPage(p=>p+1)}>Próxima</button></div>}</section>}
 </section>;
}
