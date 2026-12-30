import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AccountShell } from "../account-shell";
import { CUSTOMER_SESSION_COOKIE,getCustomerBySessionToken } from "../../db/customer-auth";
import { getVirtualStoreByUser,virtualStorePlans } from "../../db/stores";
import { listRetailerMetrics } from "../../db/store-metrics";
import { listUserInvoices } from "../../db/invoices";

export const retailerViews=["visao-geral","configuracoes","anuncios","novo-anuncio","integracoes","mensagens","faturas","importador-ia"] as const;
export type RetailerView=typeof retailerViews[number];

async function RetailerMetrics({storeId,userId}:{storeId:string;userId:number}){
  const rows=await listRetailerMetrics(storeId,userId).catch(()=>null);
  return <section className="customer-panel retailer-metrics"><h2>Desempenho dos anúncios</h2><p>Dados registrados desde a implantação das métricas. Sessões são distintas por anúncio; cliques dependem do consentimento do visitante.</p>{rows===null?<p>Métricas indisponíveis no momento.</p>:!rows.length?<p>Nenhum anúncio cadastrado na loja.</p>:<table><thead><tr>{["Anúncio","Visualizações","Sessões","Propostas","Cliques de compra","WhatsApp"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.slug?<a href={`/anuncio/${encodeURIComponent(row.slug)}`}>{row.title}</a>:row.title}</td>{[row.pageviews,row.sessions,row.proposals,row.clicks,row.whatsapp].map((n,i)=><td key={i}>{Number(n||0).toLocaleString("pt-BR")}</td>)}</tr>)}</tbody></table>}</section>;
}
async function RetailerRenewals({storeId,userId,planCode}:{storeId:string;userId:number;planCode:string}){
  const {env}=await import("cloudflare:workers");
  const rows=await env.DB.prepare(`SELECT id,requested_plan_code AS planCode,status,amount_cents AS amount,created_at AS createdAt FROM portal_store_renewal_requests WHERE store_id=? AND user_id=? ORDER BY created_at DESC`).bind(storeId,userId).all<{id:string;planCode:keyof typeof virtualStorePlans;status:string;amount:number|null;createdAt:string}>().then(r=>r.results).catch(()=>null);
  const labels:Record<string,string>={pending:"Pendente",creating:"Processando",paid:"Pago",failed:"Falhou",cancelled:"Cancelado",approved:"Aprovado"};
  return <section className="customer-panel retailer-metrics"><h2>Contratos e renovações da loja</h2><a className="customer-primary-action" href={`/lojista/contratar/${encodeURIComponent(planCode)}`}>Renovar ou contratar plano</a>{rows===null?<p>Não foi possível consultar os contratos.</p>:!rows.length?<p>Nenhuma solicitação de renovação registrada.</p>:<table><thead><tr><th>Plano</th><th>Valor</th><th>Status</th><th>Data</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{virtualStorePlans[row.planCode]?.name||row.planCode}</td><td>{row.amount==null?"Não definido":(row.amount/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</td><td>{labels[row.status]||row.status}</td><td>{new Date(row.createdAt).toLocaleDateString("pt-BR")}</td></tr>)}</tbody></table>}<p><a href="/minha-conta/faturas">Consultar todas as faturas da conta</a></p></section>;
}

export default async function RetailerPage({view}:{view:RetailerView}){
  const jar=await cookies();const customer=await getCustomerBySessionToken(jar.get(CUSTOMER_SESSION_COOKIE)?.value);
  if(!customer)redirect(`/lojista/login?returnTo=${encodeURIComponent(view==="visao-geral"?"/lojista":`/lojista/${view}`)}`);
  const store=await getVirtualStoreByUser(customer.id);
  if(!store)return <main className="customer-dashboard-content"><section className="customer-panel"><h1>Área do lojista</h1><p>Você ainda não possui uma loja habilitada nesta conta.</p><a className="customer-primary-action" href="/lojas-virtuais#planos-loja">Escolher um plano</a> <a href="/minha-conta">Área do anunciante</a></section></main>;
  if(!store.planCurrent&&view!=="faturas")redirect("/lojista/faturas");
  const section=view==="mensagens"||view==="faturas"||view==="importador-ia"?view:"loja";
  const retailerView=section==="loja"?view as "visao-geral"|"configuracoes"|"anuncios"|"novo-anuncio"|"integracoes":"visao-geral";
  const invoices=view==="faturas"?(await listUserInvoices(customer.id)).filter(invoice=>String(invoice.contractType)==="store"):[];
  const retailerContent=view==="anuncios"||view==="visao-geral"?<RetailerMetrics storeId={store.id} userId={customer.id}/>:view==="faturas"?<>{!store.planCurrent?<section className="customer-panel"><h1>Plano da loja não está vigente</h1><p>O gerenciamento do catálogo fica disponível com um plano vigente. Confira os contratos e faça a renovação abaixo.</p></section>:null}<RetailerRenewals storeId={store.id} userId={customer.id} planCode={store.requestedPlanCode||store.planCode}/></>:null;
  return <AccountShell customer={customer} retailer retailerStoreId={store.id} retailerView={retailerView} retailerContent={retailerContent} section={section} tickets={[]} listings={[]} payments={[]} invoices={invoices} contactAnalytics={[]} unreadMessages={0} importerScope="store" liveEnabled={false}/>;
}
