export type FinanceSource = "invoices" | "payments" | "listings" | "renewals";
export type FinanceContract = "all" | "listing" | "banner" | "video" | "store";
export type FinanceStatus = "all" | "pending" | "paid" | "failed" | "cancelled" | "expired" | "declined";
export type FinancePreset = "all" | "pending" | "paid" | "banner" | "video" | "store" | "listing";
export type FinanceFilters = {source:FinanceSource;contract:FinanceContract;status:FinanceStatus;definedOnly:boolean;q:string};
export type FinanceRow = {
 id:string;source:FinanceSource;contractType:Exclude<FinanceContract,"all">;reference:string|null;
 title:string;ownerName:string|null;ownerEmail:string|null;amountCents:number|null;status:string;
 method:string|null;eventAt:string|null;paidAt:string|null;listingId:string|null;
};
export type FinancePage = {available:boolean;rows:FinanceRow[];total:number;page:number;pageSize:number;message?:string};
export const financePresets:FinancePreset[]=["all","pending","paid","banner","video","store","listing"];
export function asFinancePreset(value:unknown):FinancePreset{
 return typeof value==="string"&&financePresets.includes(value as FinancePreset)?value as FinancePreset:"all";
}
export function financeFiltersFor(preset:FinancePreset):FinanceFilters {
 const base:FinanceFilters={source:"invoices",contract:"all",status:"all",definedOnly:false,q:""};
 if(preset==="pending"||preset==="paid")return {...base,status:preset};
 if(preset==="banner"||preset==="video")return {...base,contract:preset,status:"pending",definedOnly:true};
 if(preset==="store")return {...base,source:"renewals",contract:"store",status:"pending"};
 if(preset==="listing")return {...base,source:"listings",contract:"listing",status:"pending"};
 return base;
}
export const financeContractLabels:{[K in FinanceContract]:string}={all:"Todos",listing:"Anúncio",banner:"Banner",video:"Vídeo",store:"Loja virtual"};
export const financeStatusLabels:Record<string,string>={all:"Todos",pending:"Pendente",paid:"Pago",failed:"Falha",cancelled:"Cancelado",expired:"Expirado",declined:"Recusado",approved:"Aprovado",rejected:"Rejeitado",closed:"Retirado"};
export const financeSourceLabels:{[K in FinanceSource]:string}={invoices:"Faturas",payments:"Transações",listings:"Anúncios com cobrança",renewals:"Renovações de lojas"};
