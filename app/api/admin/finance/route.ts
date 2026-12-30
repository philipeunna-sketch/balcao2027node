import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";
import type {FinanceSource,FinanceContract,FinanceStatus,FinanceRow,FinancePage} from "../../../../lib/admin-finance";

export const dynamic="force-dynamic";
const noStore={"Cache-Control":"no-store"};
const sources:FinanceSource[]=["invoices","payments","listings","renewals"];
const contracts:FinanceContract[]=["all","listing","banner","video","store"];
const statuses:FinanceStatus[]=["all","pending","paid","failed","cancelled","expired","declined"];
const ordinaryListing = "NOT (CASE WHEN json_valid(l.attributes_json) THEN COALESCE(json_extract(l.attributes_json,'$.videoUrl'),'')<>'' ELSE FALSE END)";
const invoiceCommercial="(COALESCE(i.contract_type,'') IN ('featured','super_featured','banner','video','store') OR (i.contract_type IS NULL AND i.amount_cents>0))";
const invoicePending="(i.status='pending' OR (i.status='paid' AND (i.amount_defined=0 OR i.amount_defined IS NULL AND i.amount_cents<=0)))";
const invoicePaid="i.status='paid' AND i.amount_cents>0 AND COALESCE(i.amount_defined,1)=1";
const listingPending="l.status IN ('awaiting_payment','pending_review','active') AND COALESCE(l.payment_status,'') NOT IN ('paid','failed','declined','expired','cancelled') AND (l.status='awaiting_payment' OR (l.payment_status='pending' AND l.publication_type IN ('featured','super_featured') AND l.payment_amount_cents>0))";
const listingPaid="l.payment_status='paid' AND l.payment_amount_cents>0";
const escapeLike=(q:string)=>q.replace(/[\\%_]/g,c=>"\\"+c);

type Query = {select:string;from:string;conditions:string[];args:Array<string|number>;sort:string};
function setup(source:FinanceSource,contract:FinanceContract,status:FinanceStatus,definedOnly:boolean,now:string):Query {
 let select="",from="",sort="eventAt DESC,id DESC";const conditions:string[]=[],args:Array<string|number>=[];
 if(source==="invoices"){
  const kind="CASE WHEN i.contract_type='store' THEN 'store' WHEN i.contract_type='banner' THEN 'banner' WHEN i.contract_type='video' THEN 'video' ELSE 'listing' END";
  const amount="CASE WHEN i.amount_defined=1 OR i.amount_defined IS NULL AND i.amount_cents>0 THEN i.amount_cents ELSE NULL END";
  select=`i.id AS id,'invoices' AS source,${kind} AS contractType,i.invoice_number AS reference,
   i.listing_title AS title,u.name AS ownerName,u.email AS ownerEmail,${amount} AS amountCents,
   CASE WHEN ${invoicePending} THEN 'pending' ELSE i.status END AS status,i.payment_method AS method,
   i.issued_at AS eventAt,NULL AS paidAt,l.id AS listingId`;
  from="portal_invoices i LEFT JOIN portal_users u ON u.id=i.user_id LEFT JOIN portal_listings l ON l.id=i.listing_id";
  conditions.push(invoiceCommercial);
  if(contract!=="all"){conditions.push(`(${kind})=?`);args.push(contract);}
  if(status==="pending")conditions.push(invoicePending);
  else if(status==="paid")conditions.push(invoicePaid);
  else if(status!=="all"){conditions.push("i.status=?");args.push(status);}
  if(definedOnly)conditions.push(`(${amount})>0`);
 }else if(source==="payments"){
  const kind="CASE WHEN i.contract_type='store' THEN 'store' WHEN i.contract_type='banner' THEN 'banner' WHEN i.contract_type='video' OR l.publication_type='video' OR (CASE WHEN json_valid(l.attributes_json) THEN COALESCE(json_extract(l.attributes_json,'$.videoUrl'),'')<>'' ELSE FALSE END) THEN 'video' ELSE 'listing' END";
  select=`p.id AS id,'payments' AS source,${kind} AS contractType,p.provider_reference AS reference,
   COALESCE(l.title,i.listing_title,p.description,'Pagamento') AS title,u.name AS ownerName,u.email AS ownerEmail,p.amount_cents AS amountCents,
   p.status AS status,p.method AS method,p.created_at AS eventAt,p.paid_at AS paidAt,l.id AS listingId`;
  from="portal_payments p LEFT JOIN portal_users u ON u.id=p.user_id LEFT JOIN portal_listings l ON l.id=p.listing_id LEFT JOIN portal_invoices i ON i.listing_id=p.listing_id AND i.user_id=p.user_id";
  conditions.push("p.amount_cents>0");
  if(contract!=="all"){conditions.push(`(${kind})=?`);args.push(contract);}
  if(status==="pending"){conditions.push("p.status='pending' AND (p.expires_at IS NULL OR datetime(p.expires_at)>datetime(?))");args.push(now);}
  else if(status!=="all"){conditions.push("p.status=?");args.push(status);}
 }else if(source==="listings"){
  select=`l.id AS id,'listings' AS source,'listing' AS contractType,l.id AS reference,l.title AS title,
   u.name AS ownerName,u.email AS ownerEmail,l.payment_amount_cents AS amountCents,
   CASE WHEN ${listingPending} THEN 'pending' ELSE COALESCE(l.payment_status,l.status) END AS status,
   l.payment_method AS method,l.created_at AS eventAt,NULL AS paidAt,l.id AS listingId`;
  from="portal_listings l LEFT JOIN portal_users u ON u.id=l.user_id";
  conditions.push(ordinaryListing,"(l.publication_type IN ('featured','super_featured') OR l.status='awaiting_payment')");
  if(status==="pending") conditions.push(`(${listingPending})`);
  else if(status==="paid")conditions.push(listingPaid);
  else if(status!=="all"){conditions.push("l.payment_status=?");args.push(status);}
 }else{
  // Join the genuine recorded invoice; older requests may have no invoice.
  select=`r.id AS id,'renewals' AS source,'store' AS contractType,r.requested_plan_code AS reference,
   COALESCE(s.name,'Loja virtual') AS title,u.name AS ownerName,u.email AS ownerEmail,
   CASE WHEN i.amount_defined=1 THEN i.amount_cents ELSE NULL END AS amountCents,r.status AS status,i.payment_method AS method,r.created_at AS eventAt,p.paid_at AS paidAt,NULL AS listingId`;
  from="portal_store_renewal_requests r LEFT JOIN portal_virtual_stores s ON s.id=r.store_id LEFT JOIN portal_users u ON u.id=r.user_id LEFT JOIN portal_invoices i ON i.listing_id='store-renewal:'||r.id AND i.user_id=r.user_id LEFT JOIN (SELECT listing_id,user_id,MAX(paid_at) AS paid_at FROM portal_payments WHERE status='paid' GROUP BY listing_id,user_id) p ON p.listing_id=i.listing_id AND p.user_id=i.user_id";
  if(status!=="all"){conditions.push("r.status=?");args.push(status);}
 }
 return {select,from,conditions,args,sort};
}

export async function GET(request:Request){
 if(!await getAdminFromRequest(request))return NextResponse.json({error:"Não autorizado."},{status:401,headers:noStore});
 const params=new URL(request.url).searchParams;
 const source=(params.get("source")||"invoices") as FinanceSource,contract=(params.get("contract")||"all") as FinanceContract,status=(params.get("status")||"all") as FinanceStatus;
 const definedOnly=params.get("definedOnly")==="1",q=(params.get("q")||"").trim().slice(0,150);
 if(!sources.includes(source)||!contracts.includes(contract)||!statuses.includes(status))return NextResponse.json({error:"Filtro inválido."},{status:400,headers:noStore});
 const pageSize=30;
 const requestedPage=Number(params.get("page")||"1");
 const requested=Number.isSafeInteger(requestedPage)&&requestedPage>0?requestedPage:1;
 if(source==="renewals"&&contract!=="all"&&contract!=="store"||source==="listings"&&contract!=="all"&&contract!=="listing")return NextResponse.json({error:"Tipo de serviço incompatível com o registro selecionado."},{status:400,headers:noStore});
 const {env}=await import("cloudflare:workers");
 try {
  const sql=setup(source,contract,status,definedOnly,new Date().toISOString());
  // Filter only on safe aliases and bind all external inputs including a
  // literal keyword pattern. Read-only and paginated at the database.
  let query=`SELECT ${sql.select} FROM ${sql.from}${sql.conditions.length?" WHERE "+sql.conditions.join(" AND "):""}`;
  const args=[...sql.args];
  if(q){query=`SELECT * FROM (${query}) finance_rows WHERE lower(COALESCE(title,'')||' '||COALESCE(ownerName,'')||' '||COALESCE(ownerEmail,'')||' '||COALESCE(reference,'')) LIKE lower(?) ESCAPE '\\'`;args.push("%"+escapeLike(q)+"%");}
  const total=Number((await env.DB.prepare(`SELECT COUNT(*) AS total FROM (${query})`).bind(...args).first<{total:number}>())?.total||0);
  const page=Math.min(requested,Math.max(1,Math.ceil(total/pageSize)));
  const result=await env.DB.prepare(`SELECT * FROM (${query}) ORDER BY ${sql.sort} LIMIT ? OFFSET ?`).bind(...args,pageSize,(page-1)*pageSize).all<FinanceRow>();
  const rows=result.results.map(row=>({...row,amountCents:row.amountCents==null?null:Number(row.amountCents)}));
  return NextResponse.json({available:true,rows,total,page,pageSize} satisfies FinancePage,{headers:noStore});
 }catch(error){
  if(/no such (?:table|column)/i.test(String(error)))return NextResponse.json({available:false,rows:[],total:0,page:1,pageSize,message:"Dados não disponíveis para este tipo de registro."} satisfies FinancePage,{headers:noStore});
  return NextResponse.json({error:"Não foi possível carregar os registros financeiros."},{status:503,headers:noStore});
 }
}
