"use client";
import {useEffect,useState,type FormEvent} from "react";
import {Activity,Monitor,Smartphone,RefreshCw,ExternalLink,ShieldCheck,AlertCircle,KeyRound} from "lucide-react";
import {emptyHealth,healthRating,type DeviceHealth,type HealthDevice,type HealthSnapshot} from "../../lib/portal-health";
import "./portal-health.css";

type State={target:string;configured:boolean;environmentKey:boolean;canSaveKey:boolean;snapshot:HealthSnapshot};
const deviceLabel={desktop:"Computador",mobile:"Celular"} as const;
const number=new Intl.NumberFormat("pt-BR",{maximumFractionDigits:2});
const seconds=(ms:number|null|undefined)=>ms==null?"—":number.format(ms/1000)+" s";
const labels={good:"Bom","needs-improvement":"Precisa melhorar",poor:"Ruim"} as const;
const asDate=(value:string|null)=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Ainda não medido";

export function HealthCard({device,result,error}:{device:HealthDevice;result:DeviceHealth|null;error?:string}){
 const Icon=device==="desktop"?Monitor:Smartphone;
 const rating=result?healthRating(result.score):null;
 return <article className="ph-card">
  <div className="ph-card-head"><span className="ph-icon"><Icon aria-hidden="true" size={21}/></span><div><h3>{deviceLabel[device]}</h3><small>Google PageSpeed · Lighthouse</small></div>{rating&&<span className={"ph-pill ph-"+rating}>{labels[rating]}</span>}</div>
  <div className="ph-card-values"><div><span>Tempo do conteúdo principal (LCP)</span><strong>{seconds(result?.lcpMs)}</strong></div><div><span>Pontuação</span><strong>{result?result.score:"—"}<small>{result?"/100":""}</small></strong></div></div>
  {result&&<div className={"ph-track ph-"+rating} aria-label={"Pontuação "+result.score+" de 100"}><span style={{width:result.score+"%"}}/></div>}
  <dl className="ph-kpis"><div><dt>Primeira pintura (FCP)</dt><dd>{seconds(result?.fcpMs)}</dd></div><div><dt>Resposta do servidor</dt><dd>{seconds(result?.ttfbMs)}</dd></div><div><dt>Erros de auditoria</dt><dd>{result?result.errorCount:"—"}</dd></div><div><dt>Pontos de melhoria</dt><dd>{result?result.improvementCount:"—"}</dd></div></dl>
  <p className="ph-timestamp">{result?"Medido em "+asDate(result.measuredAt):"Nenhum resultado disponível"}{error&&result?" · resultado anterior":""}</p>
  {error&&<p className="ph-device-error" role="status"><AlertCircle size={16}/>{error}</p>}
  {!!result?.issues.length&&<details className="ph-details"><summary>Ver problemas detectados</summary><ul>{result.issues.map(issue=><li key={issue.id}><span>{issue.kind==="error"?"Erro · ":"Melhoria · "}{issue.title}</span>{issue.displayValue&&<small>{issue.displayValue}</small>}</li>)}</ul></details>}
 </article>;
}
export function PortalHealthStatus({snapshot}:{snapshot:HealthSnapshot}){
 const results=[snapshot.desktop,snapshot.mobile];
 const failed=Object.keys(snapshot.errors).length>0;
 const complete=results.every(Boolean)&&!failed;
 const status=complete?healthRating(Math.min(...results.map(r=>r!.score))):null;
 return <div className="ph-summary"><span className="ph-icon"><Activity size={22} aria-hidden="true"/></span><div><span>Saúde do portal</span><strong className={status?"ph-text-"+status:""}>{status?labels[status]:failed?"Teste incompleto":snapshot.lastAttemptAt?"Aguardando resultados":"Ainda não avaliada"}</strong></div><div className="ph-summary-count"><span>Erros de auditoria (ambos)</span><strong>{complete?results.reduce((total,r)=>total+r!.errorCount,0):"—"}</strong></div><div className="ph-summary-date"><span>Último teste</span><strong>{asDate(snapshot.lastAttemptAt)}</strong></div></div>;
}
export default function PortalHealth(){
 const [state,setState]=useState<State|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState<"saving"|"testing"|null>(null),[key,setKey]=useState(""),[showKey,setShowKey]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 useEffect(()=>{const controller=new AbortController();void fetch("/api/admin/portal-health",{cache:"no-store",signal:controller.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||"Falha na consulta.");if(!controller.signal.aborted)setState(body);}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Falha na consulta.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[]);
 async function run(action:"save-key"|"test",value?:string){
  if(busy)return;setBusy(action==="save-key"?"saving":"testing");setError("");setNotice("");
  try{
   const response=await fetch("/api/admin/portal-health",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...(action==="save-key"?{key:value}: {})}),cache:"no-store"});
   const body=await response.json();if(!response.ok)throw new Error(body.error||"Não foi possível concluir.");
   setState(body);
   if(action==="save-key"){setKey("");setShowKey(false);setNotice("Chave protegida salva. Agora você pode testar o portal.");}
   else if(Object.keys(body.snapshot?.errors||{}).length)setNotice("Teste concluído com falhas. Os resultados anteriores foram preservados, quando disponíveis.");
   else setNotice("Medições de computador e celular atualizadas.");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível concluir.");}finally{setBusy(null);}
 }
 function save(e:FormEvent<HTMLFormElement>){e.preventDefault();void run("save-key",key);}
 const snapshot=state?.snapshot||emptyHealth;
 const target=state?.target||"https://jornalbalcao.com.br/";
 return <section className="ph-section" aria-labelledby="ph-title">
  <div className="ph-head"><div><h2 id="ph-title">Saúde do portal</h2><p>Avaliação real de desempenho da página inicial em desktop e mobile.</p></div><div className="ph-actions"><button className="ph-primary" type="button" disabled={loading||!!busy} onClick={()=>void run("test")}><RefreshCw size={17} className={busy==="testing"?"ph-spin":""}/>{busy==="testing"?"Testando desktop e mobile…":"Testar com Google PageSpeed"}</button><a href={"https://pagespeed.web.dev/?url="+encodeURIComponent(target)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/> Abrir PageSpeed</a></div></div>
  <PortalHealthStatus snapshot={snapshot}/>
  <div className="ph-device-grid"><HealthCard device="desktop" result={snapshot.desktop} error={snapshot.errors.desktop}/><HealthCard device="mobile" result={snapshot.mobile} error={snapshot.errors.mobile}/></div>
  <p className="ph-help">O LCP mede quando o maior conteúdo da tela aparece, e não o carregamento de todos os arquivos. As notas são testes de laboratório do Google e variam conforme rede e dispositivo. Os erros exibidos são falhas nas auditorias, não um monitor de todos os erros do servidor.</p>
  <div className="ph-key"><span><ShieldCheck size={17}/> {loading?"Consultando configuração…":state?.configured?"Chave da API configurada":"Chave do PageSpeed não cadastrada"}</span>{!state?.environmentKey&&<button type="button" disabled={loading||!!busy||!state?.canSaveKey} onClick={()=>setShowKey(v=>!v)}><KeyRound size={15}/>{state?.configured?"Alterar chave":"Cadastrar chave da API"}</button>}</div>
  {!loading&&!state?.configured&&<p className="ph-help">O teste sem chave está sujeito à quota pública do Google. <a href="https://developers.google.com/speed/docs/insights/v5/get-started" target="_blank" rel="noopener noreferrer">Como criar a chave</a>.</p>}
  {!loading&&state&&!state.canSaveKey&&!state.environmentKey&&<p className="ph-help">A proteção de credenciais no servidor precisa estar configurada para salvar uma chave.</p>}
  {showKey&&<form onSubmit={save} className="ph-key-form"><label>Chave da API PageSpeed Insights<input type="password" name="pagespeedKey" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)} maxLength={160} minLength={20} required placeholder="Cole a chave gerada no Google Cloud"/></label><button type="submit" className="ph-primary" disabled={!!busy}>{busy==="saving"?"Salvando…":"Salvar chave"}</button><small>A chave é criptografada no servidor e não é exibida no painel.</small></form>}
  {busy==="testing"&&<p role="status" className="ph-notice">A análise real pode levar até cerca de um minuto e meio. Aguarde os resultados do Google.</p>}
  {notice&&<p role="status" className="ph-notice">{notice}</p>}{error&&<p role="alert" className="ph-device-error">{error}</p>}
 </section>;
}
