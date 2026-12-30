export type AdvertiserFilterUser = {
  id:string;
  name:string;
  email:string;
  taxId?:string;
  role:string;
  status:string;
  accountType?:string;
  planCode?:string;
  planName?:string;
  createdAt?:string;
  activeAds?:number;
  outstandingInvoices?:number;
  pendingFields?:string[];
  systemAdmin?:boolean;
};
export type AdvertiserFilters = {
  query:string;
  order:string;
  status:string;
  accountType:string;
  plan:string;
  activity:string;
  finance:string;
  pending:string;
  storePresence?:"with"|"without"|"";
  realStoreOwnerIds?:ReadonlySet<string>;
};

const normalize=(text:string)=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
const digits=(value:string)=>value.replace(/\D/g,"");

export function applyAdvertiserFilters<T extends AdvertiserFilterUser>(users:readonly T[],filters:AdvertiserFilters):T[]{
  const query=normalize(filters.query);
  const documentQuery=/^[\d.\/\s-]+$/.test(query)?digits(query):"";
  const dateSort=(a:T,b:T)=>{
    const da=a.createdAt?Date.parse(a.createdAt):NaN,db=b.createdAt?Date.parse(b.createdAt):NaN;
    if(!Number.isFinite(da)&&!Number.isFinite(db))return 0;
    if(!Number.isFinite(da))return 1;
    if(!Number.isFinite(db))return -1;
    return filters.order==="oldest"?da-db:db-da;
  };
  return users.filter(user=>{
    const document=user.taxId||"";
    const documentMatches=documentQuery&&/^[\d.\/\s-]+$/.test(document)&&digits(document).includes(documentQuery);
    if(query&&!normalize(`${user.name} ${user.email}`).includes(query)&&!documentMatches)return false;
    if(filters.status&&user.status!==filters.status)return false;
    if(filters.accountType&&user.accountType!==filters.accountType)return false;
    if(filters.plan&&user.planCode!==filters.plan)return false;
    if(filters.activity==="active"&&!(Number(user.activeAds)>0))return false;
    if(filters.activity==="inactive"&&(user.systemAdmin||Number(user.activeAds)>0))return false;
    if(filters.finance==="debtors"&&!(Number(user.outstandingInvoices)>0))return false;
    if(filters.finance==="clear"&&(user.systemAdmin||Number(user.outstandingInvoices)>0))return false;
    if(filters.pending==="pending"&&!user.pendingFields?.length)return false;
    if(filters.pending==="complete"&&(user.systemAdmin||user.pendingFields?.length))return false;
    if(filters.storePresence){
      if(user.systemAdmin||user.role!=="Anunciante"||!filters.realStoreOwnerIds)return false;
      const hasStore=filters.realStoreOwnerIds.has(user.id.replace(/^customer-/,""));
      if(filters.storePresence==="with"&&!hasStore||filters.storePresence==="without"&&hasStore)return false;
    }
    return true;
  }).sort((a,b)=>(filters.order==="name"?a.name.localeCompare(b.name,"pt-BR"):dateSort(a,b))||a.name.localeCompare(b.name,"pt-BR")||a.id.localeCompare(b.id));
}

export function advertiserPlanOptions(users:readonly AdvertiserFilterUser[]){
  const plans=new Map<string,string>();
  for(const user of users){
    if(user.planCode&&!user.systemAdmin)plans.set(user.planCode,user.planName||user.planCode);
  }
  return [...plans.entries()].map(([code,name])=>({code,name})).sort((a,b)=>a.code==="free-10"?-1:b.code==="free-10"?1:a.name.localeCompare(b.name,"pt-BR"));
}
