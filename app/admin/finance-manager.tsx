"use client";

import { useEffect, useState } from "react";
import { Search, ChevronLeft, ChevronRight, ReceiptText, RefreshCw } from "lucide-react";
import { financeFiltersFor,financeContractLabels,financeSourceLabels,financeStatusLabels,type FinancePreset,type FinanceFilters,type FinancePage,type FinanceSource,type FinanceContract,type FinanceStatus } from "../../lib/admin-finance";
import "./finance-manager.css";

const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const date=(value:string|null)=>{if(!value)return "—";const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"—";};
const methods:Record<string,string>={PIX:"Pix",CREDIT_CARD:"Cartão de crédito",COMMERCIAL:"Comercial"};
const storePlans:Record<string,string>={"store-free":"Loja Essencial","store-pro":"Loja Profissional","store-unlimited":"Loja Ilimitada"};
const statusOptions:FinanceStatus[]=["all","pending","paid","failed","cancelled","expired","declined"];

export default function FinanceManager({preset="all"}:{preset?:FinancePreset}){
 const [filters,setFilters]=useState<FinanceFilters>(()=>financeFiltersFor(preset));
 const [page,setPage]=useState(1),[refresh,setRefresh]=useState(0);
 const [data,setData]=useState<FinancePage|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true);
 useEffect(()=>{setFilters(financeFiltersFor(preset));setPage(1);},[preset]);
 useEffect(()=>{
  const abort=new AbortController();setBusy(true);setError("");
  const timer=window.setTimeout(async()=>{
   try{
    const params=new URLSearchParams({...filters,definedOnly:filters.definedOnly?"1":"0",page:String(page)});
    const response=await fetch("/api/admin/finance?"+params,{cache:"no-store",signal:abort.signal,credentials:"include"});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||"Não foi possível consultar os registros.");
    if(!abort.signal.aborted)setData(result);
   }catch(e){if(!abort.signal.aborted){setError(e instanceof Error?e.message:"Falha na consulta.");setData(null);}}
   finally{if(!abort.signal.aborted)setBusy(false);}
  },180);
  return()=>{window.clearTimeout(timer);abort.abort();};
 },[filters,page,refresh]);
 const update=(change:Partial<FinanceFilters>)=>{setFilters(current=>({...current,...change}));setPage(1);};
 const selectSource=(source:FinanceSource)=>{
  const next:Partial<FinanceFilters>={source,definedOnly:false};
  if(source==="listings"){next.contract="listing";}
  else if(source==="renewals"){next.contract="store";next.status="pending";}

  update(next);
 };
 const maxPages=Math.max(1,Math.ceil((data?.total||0)/(data?.pageSize||30))),actualPage=data?.page||page;
 const contractOptions:FinanceContract[]=filters.source==="listings"?["listing"]:filters.source==="renewals"?["store"]:["all","listing","banner","video","store"];
 return <section className="admin-section finance-page" aria-labelledby="finance-title">
  <div className="admin-section-head"><div><span className="hero-kicker">Financeiro</span><h1 id="finance-title">Central Financeira</h1><p>Consulte as faturas, pagamentos e solicitações registradas no sistema. Nenhum valor é alterado nesta tela.</p></div><button className="soft-button finance-refresh" type="button" onClick={()=>setRefresh(v=>v+1)} disabled={busy}><RefreshCw size={16} aria-hidden="true"/> Atualizar</button></div>
  <section className="finance-source-tabs" aria-label="Tipo de registro">{(Object.keys(financeSourceLabels) as FinanceSource[]).map(source=><button key={source} type="button" aria-pressed={filters.source===source} onClick={()=>selectSource(source)}>{financeSourceLabels[source]}</button>)}</section>
  <section className="panel-card finance-filters" aria-labelledby="finance-filters-title">
   <header><h2 id="finance-filters-title">Filtros</h2><p>Filtre os dados no banco, sem carregar todo o histórico de uma vez.</p></header>
   <div className="finance-filter-grid">
    <label>Pesquisar<div className="finance-search"><Search size={16} aria-hidden="true"/><input value={filters.q} placeholder="Fatura, anúncio, anunciante ou e-mail" onChange={e=>update({q:e.target.value})}/></div></label>
    <label>Serviço<select value={filters.contract} onChange={e=>{const contract=e.target.value as FinanceContract;update({contract,definedOnly:false});}}>{contractOptions.map(contract=><option key={contract} value={contract}>{financeContractLabels[contract]}</option>)}</select></label>
    <label>Situação<select value={filters.status} onChange={e=>update({status:e.target.value as FinanceStatus})}>{statusOptions.map(status=><option value={status} key={status}>{financeStatusLabels[status]}</option>)}</select></label>
    <button type="button" className="soft-button" onClick={()=>{setFilters(financeFiltersFor("all"));setPage(1);}}>Limpar filtros</button>
   </div>
   {filters.source==="invoices"?<label className="finance-checkbox"><input type="checkbox" checked={filters.definedOnly} onChange={e=>update({definedOnly:e.target.checked})}/> Somente contratos com valor positivo definido</label>:null}
  </section>
  <p className="finance-explanation">{filters.source==="invoices"?"Faturas são as cobranças/contratos. Transações são comprovantes de pagamento adicionais da mesma cobrança; os totais não devem ser somados.":filters.source==="payments"?"Transações com valor positivo registradas no sistema. A data de pagamento é exibida somente quando foi efetivamente registrada.":filters.source==="listings"?"Publicações de anúncios comuns, sem vídeos, com situação de cobrança registrada. Abra o anúncio para consultar seus detalhes.":"Solicitações de contratação e renovação. Quando existe fatura vinculada, o valor registrado é exibido; solicitações antigas sem cobrança continuam sem valor."}</p>
  <section className="panel-card finance-results" aria-busy={busy} aria-label="Resultados financeiros">
   <header><div><h2>{financeSourceLabels[filters.source]}</h2><p>{busy?"Carregando registros…":data?.available?`${data.total.toLocaleString("pt-BR")} registros encontrados`:"Dados indisponíveis"}</p></div><ReceiptText size={22} aria-hidden="true"/></header>
   {error?<div role="alert" className="finance-empty">{error} <button type="button" className="soft-button" onClick={()=>setRefresh(v=>v+1)}>Tentar novamente</button></div>:busy?<p className="finance-empty" role="status">Consultando o banco…</p>:data&&!data.available?<p role="status" className="finance-empty">{data.message||"Não há dados disponíveis para este registro."}</p>:!data?.rows.length?<p className="finance-empty">Nenhum registro corresponde aos filtros.</p>:<>
    <div className="finance-table-scroll" tabIndex={0} role="region" aria-label="Tabela de registros financeiros"><table><thead><tr><th scope="col">Registro / serviço</th><th scope="col">Anunciante</th><th scope="col">Valor</th><th scope="col">Situação</th><th scope="col">Método</th><th scope="col">Data do registro</th><th scope="col">Pago em</th><th scope="col">Detalhes</th></tr></thead><tbody>{data.rows.map(row=><tr key={row.id}>
      <td><strong>{row.title}</strong><small>{financeContractLabels[row.contractType]}{row.reference?` · ${storePlans[row.reference]||row.reference}`:""}</small></td>
      <td><strong>{row.ownerName||"Não informado"}</strong>{row.ownerEmail?<small>{row.ownerEmail}</small>:null}</td>
      <td className="finance-money">{row.amountCents==null?<span className="finance-undefined">Valor não definido</span>:money.format(row.amountCents/100)}</td>
      <td><span className={`finance-status finance-status-${row.status==="paid"?"paid":row.status==="pending"?"pending":"other"}`}>{financeStatusLabels[row.status]||row.status}</span></td>
      <td>{row.method?methods[row.method]||row.method:"—"}</td><td>{date(row.eventAt)}</td><td>{date(row.paidAt)}</td>
      <td>{row.listingId?<a className="finance-link" href={`/editar-anuncio/${encodeURIComponent(row.listingId)}?admin=1`}>Ver anúncio</a>:<span className="finance-undefined">—</span>}</td>
    </tr>)}</tbody></table></div>
    <nav className="finance-pagination" aria-label="Páginas de registros financeiros"><span>Exibindo {(actualPage-1)*(data.pageSize)+1}–{Math.min(actualPage*data.pageSize,data.total)} de {data.total.toLocaleString("pt-BR")} · Mais recentes primeiro</span><div><button type="button" className="soft-button" disabled={actualPage<=1} onClick={()=>setPage(actualPage-1)}><ChevronLeft size={16} aria-hidden="true"/> Anterior</button><span>Página {actualPage} de {maxPages}</span><button className="soft-button" type="button" disabled={actualPage>=maxPages} onClick={()=>setPage(actualPage+1)}>Próxima <ChevronRight size={16} aria-hidden="true"/></button></div></nav>
   </>}
  </section>
 </section>;
}
