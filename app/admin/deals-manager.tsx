"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ExternalLink, Sparkles, Plus, RefreshCw, Check, Link2, Image as ImageIcon, UploadCloud, Trash2, ChevronLeft, ChevronRight, Tag, Pencil } from "lucide-react";
import { type Deal, type DealStatus, dealStores, formatDealPrice, DEAL_PLACEHOLDER,dealExternalDestination,internalListingPath } from "../../lib/deals";
import "./deals-manager.css";
import { ContentEditorHeader, ContentEditorFooter, scrollContentTop } from "./content-editor-page";
import type {AdminRoute} from "../../lib/admin-history";
import {navigateAdmin,closeAdminRoute,confirmAdminDiscard,clearAdminDirty,markAdminEditorDirty} from "./admin-navigation";

type Filter = "all" | DealStatus;
type DestinationType="partner"|"internal";
type PublishMode="product"|"direct";
type Category={id:string;name:string;slug:string};
type Draft={title:string;merchant:string;sourceUrl:string;affiliateUrl:string;imageUrl:string;images:string[];price:string;priceNote:string;source:string;foundAt:string;destinationType:DestinationType;isDemo:boolean;description:string;productDescription:string;categoryId:string;portalCategories:string[];showHome:boolean;showDetail:boolean;showCategory:boolean;countdownEnabled:boolean;publishMode:PublishMode;highlightUntilLocal:string;originalHighlightUntil:string|null};
function highlightLocal(value?:string|null){
 if(!value)return "";
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return "";
 const two=(n:number)=>String(n).padStart(2,"0");
 return `${date.getFullYear()}-${two(date.getMonth()+1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}
function highlightIso(value:string,original?:string|null):string|null{
 if(!value.trim())return null;
 // Keep exact server timestamp (including fractional seconds / DST ambiguity) when unchanged.
 const withSeconds=value.length===16?value+":00":value;
 if(original&&highlightLocal(original)===withSeconds)return new Date(original).toISOString();
 const date=new Date(withSeconds);
 if(!Number.isFinite(date.getTime())||highlightLocal(date.toISOString())!==withSeconds)throw new Error("Informe data e horário válidos para o prazo do destaque.");
 return date.toISOString();
}
function highlightState(deal:Pick<Deal,"highlightUntil"|"status"|"countdownEnabled">,now:number){
 if(deal.countdownEnabled===false)return {kind:"disabled",label:"Sem contagem regressiva"};
 const end=deal.highlightUntil?Date.parse(deal.highlightUntil):NaN;
 if(!Number.isFinite(end))return {kind:"default",label:"Prazo automático na aprovação"};
 const time=new Date(end).toLocaleString("pt-BR");
 if(end<=now)return {kind:"expired",label:"Destaque encerrado em "+time};
 if(deal.status==="approved")return {kind:"active",label:"Destaque ativo até "+time};
 return {kind:"scheduled",label:"Prazo definido: "+time};
}

const emptyDraft = ():Draft=>({title:"",merchant:"",sourceUrl:"",affiliateUrl:"",imageUrl:"",images:[],price:"",priceNote:"",source:"Manual",foundAt:new Date().toISOString(),destinationType:"partner",isDemo:false,description:"",productDescription:"",categoryId:"",portalCategories:[],showHome:true,showDetail:false,showCategory:false,countdownEnabled:false,publishMode:"product",highlightUntilLocal:"",originalHighlightUntil:null});
const metric=(value:unknown)=>typeof value==="number"&&Number.isFinite(value)?value.toLocaleString("pt-BR"):"—";
const statuses:Record<DealStatus,string>={pending:"Pendente",approved:"Aprovada",rejected:"Rejeitada"};
const uniquePhotos=(values:string[])=>[...new Set(values.map(v=>v.trim()).filter(Boolean))].slice(0,6);
function formatPriceField(cents:number|null){
 if(cents===null||!Number.isSafeInteger(cents)||cents<0)return "";
 return "R$ "+(cents/100).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
}
function maskPriceInput(raw:string){
 const digits=raw.replace(/[^0-9]/g,"").replace(/^0+(?=\d)/,"");
 if(!digits||(/^0+$/.test(digits)&&raw.includes("R$")&&!/,\d{2}$/.test(raw)))return "";
 const padded=digits.padStart(3,"0");
 return "R$ "+padded.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,".")+","+padded.slice(-2);
}
const draftOf=(d:Deal):Draft=>{
 const images=uniquePhotos([d.imageUrl,...(d.images||[])]);
 return {...emptyDraft(),title:d.title,merchant:d.merchant,sourceUrl:d.sourceUrl,affiliateUrl:d.affiliateUrl,imageUrl:images[0]||"",images,price:formatPriceField(d.priceCents),priceNote:d.priceNote,source:d.source,foundAt:d.foundAt,destinationType:internalListingPath(d.sourceUrl)?"internal":"partner",isDemo:Boolean(d.isDemo),description:d.description||"",productDescription:d.productDescription||"",categoryId:d.categoryId||"",portalCategories:d.portalCategories||[],showHome:d.showHome!==false,showDetail:d.showDetail===true,showCategory:d.showCategory===true,countdownEnabled:d.countdownEnabled!==false,publishMode:d.publishMode==="product"?"product":"direct",highlightUntilLocal:highlightLocal(d.highlightUntil),originalHighlightUntil:d.highlightUntil||null};
};
function priceInCents(input:string):number|null{
 const raw=input.trim().replace(/^R\$\s*/i,"").replace(/\s/g,"");
 if(!raw)return null;
 const grouped=/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/;
 const comma=/^\d+(?:,\d{1,2})?$/;
 const value=raw.includes(",")||grouped.test(raw)?(grouped.test(raw)||comma.test(raw)?raw.replace(/\./g,"").replace(",","."):""):raw;
 if(!/^\d+(?:\.\d{1,2})?$/.test(value))throw new Error("Informe um preço válido em reais, como 99,90.");
 const cents=Math.round(Number(value)*100);
 if(!Number.isSafeInteger(cents)||cents<0||cents>100000000)throw new Error("Informe um preço válido em reais.");
 return cents;
}
function safePhoto(value:string){
 if(/^\/api\/media\/[A-Za-z0-9%._-]+$/.test(value))return true;
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&u.hostname.includes(".")&&!/^(?:\d+\.){3}\d+$|^\[|(?:^|\.)(localhost|local|internal|lan|test|invalid)$/i.test(u.hostname);}catch{return false;}
}
type Publisher={name:string;slug:string};
type Data={deals?:Deal[];categories?:Category[];portalCategories?:string[];aiConfigured?:boolean;aiProvider?:"openai"|"gemini"|"tokenshop"|null;publisher?:Publisher|null;message?:string;error?:string};
type ImportedDraft={title:string;merchant:string;sourceUrl:string;affiliateUrl?:string;imageUrl?:string;priceCents:number|null;priceNote:string;description?:string;foundAt:string;source:string};
type ImportPreview={draft:ImportedDraft;images:string[];facts:string[];resolvedUrl:string;requiresImageAuthorization:boolean};
async function jsonRequest<T>(url:string,body?:Record<string,unknown>):Promise<T>{
 const response=await fetch(url,body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),cache:"no-store"}:{cache:"no-store"});
 const data=await response.json().catch(()=>({})) as T&{error?:string};
 if(!response.ok)throw new Error(data.error||"Não foi possível concluir a operação.");return data;
}
const request=(body?:Record<string,unknown>)=>jsonRequest<Data>("/api/admin/deals",body);
function Thumb({url,title}:{url:string;title:string}){
 const [failed,setFailed]=useState(false);
 return <img key={url} src={failed||!safePhoto(url)?DEAL_PLACEHOLDER:url} alt={title} className="adm-deal-thumb" width={65} height={65} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>;
}
function Toggle({checked,onChange,children}:{checked:boolean;onChange:(v:boolean)=>void;children:React.ReactNode}){
 return <label className="content-editor-check"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/>{children}</label>;
}
export default function DealsManager({route}:{route?:AdminRoute}={}){
 const openedRoute=useRef<string|undefined>(undefined);
 const [deals,setDeals]=useState<Deal[]>([]),[categories,setCategories]=useState<Category[]>([]),[portalCategories,setPortalCategories]=useState<string[]>([]),[aiConfigured,setAIConfigured]=useState<boolean|null>(null),[aiProvider,setAIProvider]=useState<Data["aiProvider"]>(null),[publisher,setPublisher]=useState<Publisher|null>(null);
 const [busy,setBusy]=useState("carregar"),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const [query,setQuery]=useState("Ofertas atuais de tecnologia, casa, cozinha e utilidades com bom preço"),[count,setCount]=useState(10),[domains,setDomains]=useState<string[]>([]);
 const [filter,setFilter]=useState<Filter>("all"),[keyword,setKeyword]=useState(""),[selected,setSelected]=useState<string[]>([]),[categoryFilter,setCategoryFilter]=useState(""),[sort,setSort]=useState("recent"),[page,setPage]=useState(0);
 const [view,setView]=useState<"offers"|"categories">("offers"),[categoryEditor,setCategoryEditor]=useState<{id?:string;name:string}|null>(null);
 const [editor,setEditor]=useState<{id?:string;draft:Draft}|null>(null),[clock,setClock]=useState(()=>Date.now());
 const [sourceOpen,setSourceOpen]=useState(false),[sourceUrl,setSourceUrl]=useState(""),[sourcePreview,setSourcePreview]=useState<ImportPreview|null>(null),[sourceFacts,setSourceFacts]=useState<string[]>([]),[imagePermission,setImagePermission]=useState(false),[sourceImages,setSourceImages]=useState<string[]>([]);
 const [photoUrl,setPhotoUrl]=useState(""),[aiContext,setAIContext]=useState(""),[aiSuggestion,setAISuggestion]=useState(""),[aiReviewed,setAIReviewed]=useState(false);
 function applyData(data:Data){
  if(data.deals)setDeals(data.deals);if(data.categories)setCategories(data.categories);if(data.portalCategories)setPortalCategories(data.portalCategories);
  if(data.publisher!==undefined)setPublisher(data.publisher);if(typeof data.aiConfigured==="boolean")setAIConfigured(data.aiConfigured);if(data.aiProvider!==undefined)setAIProvider(data.aiProvider);
 }
 useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),30_000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{let live=true;(async()=>{try{const data=await request();if(live){applyData(data);if(data.message)setNotice(data.message);}}catch(e){if(live)setError(e instanceof Error?e.message:"Erro ao carregar.");}finally{if(live)setBusy("");}})();return()=>{live=false;};},[]);
 const stats=useMemo(()=>({all:deals.length,pending:deals.filter(d=>d.status==="pending").length,approved:deals.filter(d=>d.status==="approved").length,rejected:deals.filter(d=>d.status==="rejected").length}),[deals]);
 const visible=useMemo(()=>deals.filter(d=>(filter==="all"||d.status===filter)&&(!categoryFilter||(categoryFilter==="none"?!d.categoryId:d.categoryId===categoryFilter))&&(!keyword||[d.title,d.merchant,d.source,d.description||""].some(x=>x.toLowerCase().includes(keyword.toLowerCase())))).sort((a,b)=>sort==="title"?a.title.localeCompare(b.title,"pt-BR"):sort==="oldest"?Date.parse(a.createdAt)-Date.parse(b.createdAt):Date.parse(b.createdAt)-Date.parse(a.createdAt)),[deals,filter,keyword,categoryFilter,sort]);
 const pageSize=20,currentPage=Math.min(page,Math.max(0,Math.ceil(visible.length/pageSize)-1)),shown=visible.slice(currentPage*pageSize,(currentPage+1)*pageSize);
 const selectedVisible=selected.filter(id=>visible.some(d=>d.id===id));
 const action=async(name:string,body?:Record<string,unknown>)=>{
  if(busy)return false;setBusy(name);setNotice("");setError("");
  try{const data=await request(body);applyData(data);setNotice(data.message||"Lista atualizada.");setSelected([]);return true;}
  catch(e){setError(e instanceof Error?e.message:"Não foi possível concluir.");return false;}
  finally{setBusy("");}
 };
 const updateDraft=<K extends keyof Draft>(key:K,value:Draft[K])=>{markAdminEditorDirty();setEditor(cur=>cur?{...cur,draft:{...cur.draft,[key]:value}}:null);};
 function changePhotos(values:string[]){markAdminEditorDirty();const images=uniquePhotos(values);setEditor(cur=>cur?{...cur,draft:{...cur.draft,images,imageUrl:images[0]||""}}:null);}
 function chooseDestination(type:DestinationType){markAdminEditorDirty();setEditor(cur=>cur?{...cur,draft:{...cur.draft,destinationType:type,merchant:type==="internal"?"Jornal Balcão":cur.draft.merchant==="Jornal Balcão"?"":cur.draft.merchant,affiliateUrl:type==="internal"?"":cur.draft.affiliateUrl}}:null);}
 function changeDemo(value:boolean){
  if(!value&&editor?.draft.isDemo&&!window.confirm("Você conferiu o produto e o preço e confirmou que a oferta é real?"))return;
  markAdminEditorDirty();setEditor(cur=>cur?{...cur,draft:{...cur.draft,isDemo:value,foundAt:!value&&cur.draft.isDemo?new Date().toISOString():cur.draft.foundAt}}:null);
 }
 async function addPhotoUrl(){
  const photo=photoUrl.trim();if(!photo)return;
  if(!safePhoto(photo)){setError("Informe uma URL HTTPS pública ou uma imagem enviada ao portal.");return;}
  if(!editor||editor.draft.images.length>=6){setError("Você pode adicionar até seis fotos.");return;}
  changePhotos([...editor.draft.images,photo]);setPhotoUrl("");setError("");
 }
 async function uploadPhotos(files:FileList|null){
  if(!files?.length||!editor||busy)return;
  const original=editor.draft.images,remaining=6-original.length,fileCount=files.length;
  if(remaining<=0){setError("O limite é de seis fotos.");return;}
  setBusy("fotos");setError("");setNotice("");
  const successful:string[]=[],failures:string[]=[];
  for(const file of Array.from(files).slice(0,remaining)){
   if(!["image/jpeg","image/png","image/webp","image/avif"].includes(file.type)||file.size>5*1024*1024){failures.push(file.name+": imagem JPG, PNG, WebP ou AVIF de até 5 MB.");continue;}
   try{const body=new FormData();body.append("file",file);const r=await fetch("/api/uploads",{method:"POST",body});const payload=await r.json().catch(()=>({}));if(!r.ok||typeof payload.url!=="string"||!safePhoto(payload.url))throw new Error(payload.error||"Falha no envio.");successful.push(payload.url);}catch(e){failures.push(file.name+": "+(e instanceof Error?e.message:"Falha no envio."));}
  }
  changePhotos([...original,...successful]);
  if(successful.length)setNotice(successful.length+" foto(s) enviadas. Salve a oferta para gravar as alterações.");
  if(failures.length||fileCount>remaining)setError([...failures,...(fileCount>remaining?["Somente as seis primeiras fotos cabem na galeria."]:[])].join(" "));
  setBusy("");
 }
 async function inspectSource(){
  if(busy||!sourceUrl.trim())return;
  setBusy("inspecionar");setSourcePreview(null);setSourceImages([]);setImagePermission(false);setNotice("");setError("");
  try{
   const result=await jsonRequest<ImportPreview>("/api/admin/deals/from-url",{url:sourceUrl.trim()});
   setSourcePreview({...result,images:Array.isArray(result.images)?result.images.filter(safePhoto).slice(0,20):[],facts:Array.isArray(result.facts)?result.facts.filter(x=>typeof x==="string").slice(0,30):[]});
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível importar este link.");}finally{setBusy("");}
 }
 function applySource(){
  if(!editor||!sourcePreview)return;
  const imported=sourcePreview.draft,internal=Boolean(internalListingPath(imported.sourceUrl));
  const photos=uniquePhotos([...editor.draft.images,...(imagePermission?sourceImages:[])]);
  markAdminEditorDirty();setEditor(cur=>cur?{...cur,draft:{...cur.draft,title:imported.title||cur.draft.title,merchant:internal?"Jornal Balcão":imported.merchant||cur.draft.merchant,sourceUrl:imported.sourceUrl,destinationType:internal?"internal":"partner",affiliateUrl:internal||imported.sourceUrl!==cur.draft.sourceUrl?"":cur.draft.affiliateUrl,price:formatPriceField(imported.priceCents),priceNote:imported.priceNote||"",source:imported.source,foundAt:imported.foundAt,description:cur.draft.description||imported.description||"",images:photos,imageUrl:photos[0]||""}}:null);
  setSourceFacts(sourcePreview.facts);setSourcePreview(null);setSourceOpen(false);setNotice("Dados importados para o rascunho. Confira o preço, os links e o conteúdo antes de salvar.");
 }
 async function suggestDescription(mode:"generate"|"rewrite"){
  if(!editor||busy||aiConfigured!==true)return;
  const d=editor.draft;
  if(!d.title.trim()){setError("Informe o título do produto antes de usar a IA.");return;}
  setBusy("ia-"+mode);setNotice("");setError("");setAISuggestion("");setAIReviewed(false);
  try{
   if(mode==="rewrite"&&d.productDescription.length>10000)throw new Error("Para reescrever com IA, limite o texto de origem a 10.000 caracteres.");
   const context=[d.description,aiContext].flatMap(v=>v.trim().match(/.{1,240}(?:\s|$)|.{1,240}/g)||[]).map(v=>v.trim()).filter(Boolean).slice(0,10);
   const facts=[...sourceFacts.slice(0,20-context.length).map(v=>v.slice(0,240)),...context].slice(0,20);
   const result=await jsonRequest<{description:string;wordCount:number}>("/api/admin/deals/ai",{title:d.title,merchant:d.merchant,priceCents:priceInCents(d.price),facts,description:mode==="rewrite"?d.productDescription:""});
   if(typeof result.description!=="string"||!result.description.trim())throw new Error("A IA não retornou uma descrição utilizável.");
   setAISuggestion(result.description);
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível gerar a descrição.");}finally{setBusy("");}
 }
 async function save(e:FormEvent){
  e.preventDefault();if(!editor)return;
  const {destinationType,price,highlightUntilLocal,originalHighlightUntil,...draft}=editor.draft;
  let parsed:number|null,highlightUntil:string|null;
  try{parsed=priceInCents(price);highlightUntil=draft.countdownEnabled?highlightIso(highlightUntilLocal,originalHighlightUntil):null;}catch(err){setError(err instanceof Error?err.message:"Dados inválidos.");return;}
  const internal=destinationType==="internal",sourceUrl=internal?internalListingPath(draft.sourceUrl):(draft.sourceUrl.trim()||draft.affiliateUrl.trim());
  if(!sourceUrl){setError("Informe um endereço de produto ou de anúncio existente.");return;}
  if(!internal&&internalListingPath(sourceUrl)){setError("Escolha ‘Anúncio do Jornal Balcão’ para vincular este endereço.");return;}
  if(draft.images.some(url=>!safePhoto(url))){setError("A galeria contém uma URL de foto inválida.");return;}
  if((draft.showDetail||draft.showCategory)&&!draft.portalCategories.length){setError("Selecione pelo menos uma categoria cadastrada do portal para exibir a oferta nas páginas de detalhes ou de categoria.");return;}
  const ok=await action("salvar",{action:editor.id?"update":"create",id:editor.id,deal:{...draft,highlightUntil,destinationType:internal?"listing":"partner",sourceUrl,merchant:internal?"Jornal Balcão":draft.merchant,affiliateUrl:internal?"":draft.affiliateUrl,priceCents:parsed,imageUrl:draft.images[0]||""}});
  if(ok){clearAdminDirty();if(route)closeAdminRoute({section:"achadinhos"},true);setEditor(null);scrollContentTop();}
 }
 function prepareEditor(deal?:Deal,fromUrl=false){
  setError("");setNotice("");setEditor(deal?{id:deal.id,draft:draftOf(deal)}:{draft:emptyDraft()});
  setSourceOpen(fromUrl);setSourceUrl(deal?.sourceUrl||"");setSourcePreview(null);setSourceFacts([]);setSourceImages([]);setImagePermission(false);setPhotoUrl("");setAIContext("");setAISuggestion("");setAIReviewed(false);scrollContentTop();
 }
 function openEditor(deal?:Deal,fromUrl=false){if(route)navigateAdmin({section:"achadinhos",deal:deal?.id||"novo",...(fromUrl?{dealSource:"link"}:{})});else prepareEditor(deal,fromUrl);}
 function closeEditor(){if(busy)return;if(route){if(!closeAdminRoute({section:"achadinhos"}))return;}else if(!confirmAdminDiscard())return;setEditor(null);setError("");setNotice("");scrollContentTop();}
 function changeView(next:"offers"|"categories"){if(busy)return;if(route){if(next==="categories")navigateAdmin({section:"achadinhos",dealCategories:true});else closeAdminRoute({section:"achadinhos"});}else{if(!confirmAdminDiscard())return;setView(next);setCategoryEditor(null);setError("");setNotice("");scrollContentTop();}}
 useEffect(()=>{
  if(!route)return;
  const target=route.deal?route.deal+":"+(route.dealSource||""):route.dealCategories?"categories":"offers";
  if(target===openedRoute.current)return;
  if(route.deal&&route.deal!=="novo"&&busy==="carregar")return;
  openedRoute.current=target;
  setCategoryEditor(null);setView(route.dealCategories?"categories":"offers");
  if(!route.deal){setEditor(null);return;}
  if(route.deal==="novo"){prepareEditor(undefined,route.dealSource==="link");return;}
  const deal=deals.find(item=>item.id===route.deal);
  if(deal)prepareEditor(deal);else{setEditor(null);setError("Oferta não encontrada.");}
 },[route?.deal,route?.dealSource,route?.dealCategories,busy,deals]);
 async function saveCategory(e:FormEvent){e.preventDefault();if(!categoryEditor?.name.trim())return;if(await action("categoria",{action:categoryEditor.id?"category-update":"category-create",id:categoryEditor.id,name:categoryEditor.name.trim()})){clearAdminDirty();setCategoryEditor(null);}}
 async function removeCategory(c:Category){if(window.confirm("Excluir a categoria “"+c.name+"”? As ofertas associadas permanecem cadastradas, mas serão desvinculadas.")){if(await action("categoria",{action:"category-delete",id:c.id})&&categoryFilter===c.id){setCategoryFilter("");setPage(0);}}}
 function removeDeal(d:Deal){if(window.confirm("Excluir a oferta “"+d.title+"”? Ela deixará de ser exibida no portal."))void action("excluir",{action:"delete",id:d.id});}
 const mark=(ids:string[],status:DealStatus)=>{void action("status",{action:"status",ids,status});};
 const disabled=Boolean(busy);
 const notices=<>{notice&&<p role="status" className="adm-deals-success">{notice}</p>}{error&&<p role="alert" className="adm-deals-warning">{error}</p>}</>;
 const editorActions={formId:"deal-editor-form",saveLabel:busy==="salvar"?"Salvando…":"Salvar para aprovação",onCancel:closeEditor,busy:disabled};
 if(editor){
  const d=editor.draft;
  return <section className="admin-section adm-deals content-editor-page" aria-labelledby="deal-editor-form-title">
   <ContentEditorHeader {...editorActions} title={editor.id?"Editar oferta":"Cadastrar oferta"} description="Organize os dados, as fotos e onde a oferta será exibida. Salve para revisão e aprove separadamente." backLabel="Achadinhos Balcão"/>
   {notices}
   <form id="deal-editor-form" className="content-editor-form" onSubmit={save}><fieldset disabled={disabled}>
    <section className="content-editor-card"><header className="adm-deal-card-heading"><div><h2>1. Origem e dados da oferta</h2><p>Cadastro manual ou importação de dados de uma página pública.</p></div><button className="soft-button" type="button" onClick={()=>setSourceOpen(v=>!v)}><Link2 size={16}/>{sourceOpen?"Fechar importação":"Importar por URL"}</button></header>
     {sourceOpen&&<div className="adm-deal-import"><label>URL do produto ou oferta<input type="url" placeholder="https://..." value={sourceUrl} onChange={e=>{setSourceUrl(e.target.value);setSourcePreview(null);}}/></label><button className="primary-button" type="button" disabled={!sourceUrl.trim()||disabled} onClick={()=>void inspectSource()}>{busy==="inspecionar"?"Consultando link…":"Consultar e pré-visualizar"}</button><small>A importação apenas consulta dados disponíveis publicamente. Nada é publicado nesta etapa.</small>
      {sourcePreview&&<div className="adm-deal-import-preview"><h3>Prévia encontrada</h3><dl><dt>Título</dt><dd>{sourcePreview.draft.title||"Não identificado"}</dd><dt>Loja</dt><dd>{sourcePreview.draft.merchant||"Não identificada"}</dd><dt>Preço observado</dt><dd>{sourcePreview.draft.priceCents===null?"Não identificado":formatDealPrice(sourcePreview.draft.priceCents)}</dd><dt>Endereço</dt><dd>{sourcePreview.resolvedUrl}</dd></dl>
       {!!sourcePreview.facts.length&&<details><summary>Informações encontradas ({sourcePreview.facts.length})</summary><ul>{sourcePreview.facts.map((f,i)=><li key={i}>{f}</li>)}</ul></details>}
       {!!sourcePreview.images.length&&<><p><strong>Fotos encontradas (referências)</strong> • escolha até {Math.max(0,6-d.images.length)}</p><Toggle checked={imagePermission} onChange={v=>{setImagePermission(v);if(!v)setSourceImages([]);}}>Tenho autorização para utilizar as imagens selecionadas.</Toggle><div className="adm-deal-photo-candidates">{sourcePreview.images.map(url=><label key={url} className={sourceImages.includes(url)?"selected":""}><Thumb key={url} url={url} title="Imagem de referência"/><input type="checkbox" aria-label="Selecionar foto de referência" disabled={!imagePermission||(!sourceImages.includes(url)&&sourceImages.length>=6-d.images.length)} checked={sourceImages.includes(url)} onChange={e=>setSourceImages(prev=>e.target.checked?[...prev,url]:prev.filter(p=>p!==url))}/></label>)}</div></>}
       <div className="adm-deals-actions"><button type="button" className="primary-button" onClick={applySource}>Aplicar dados ao rascunho</button><button type="button" className="soft-button" onClick={()=>setSourcePreview(null)}>Descartar prévia</button></div>
      </div>}
     </div>}
     <div className="content-editor-grid">
      <label className="wide">Título do produto <span aria-hidden="true">*</span><input required maxLength={180} value={d.title} onChange={e=>updateDraft("title",e.target.value)}/></label>
      <label>Origem da oferta<select value={d.destinationType} onChange={e=>chooseDestination(e.target.value as DestinationType)}><option value="partner">Loja parceira</option><option value="internal">Anúncio do Jornal Balcão</option></select></label>
      <label>Nome da loja <span aria-hidden="true">*</span><input required={d.destinationType!=="internal"} readOnly={d.destinationType==="internal"} maxLength={80} value={d.destinationType==="internal"?"Jornal Balcão":d.merchant} onChange={e=>updateDraft("merchant",e.target.value)}/></label>
      <label className="wide">{d.destinationType==="internal"?"Endereço do anúncio já publicado":"Link original do produto"} {(d.destinationType==="internal"||!d.affiliateUrl.trim())&&<span aria-hidden="true">*</span>}<input type={d.destinationType==="internal"?"text":"url"} required={d.destinationType==="internal"||!d.affiliateUrl.trim()} placeholder={d.destinationType==="internal"?"/anuncio/nome-do-anuncio":"https://..."} value={d.sourceUrl} onChange={e=>updateDraft("sourceUrl",e.target.value)}/></label>
      {d.destinationType==="partner"&&<label className="wide">Link de compra / afiliado<input type="url" required={!d.sourceUrl.trim()} placeholder="https://... (opcional)" value={d.affiliateUrl} onChange={e=>updateDraft("affiliateUrl",e.target.value)}/><small>Se informado, será usado no botão de compra ou no acesso direto. Caso não exista link original, informe somente o link de compra.</small></label>}
      <label>Preço (R$, opcional)<input type="text" inputMode="numeric" placeholder="R$ 0,00" value={d.price} onChange={e=>updateDraft("price",maskPriceInput(e.target.value))} onPaste={e=>{const raw=e.clipboardData.getData("text");try{const cents=priceInCents(raw);e.preventDefault();updateDraft("price",formatPriceField(cents));}catch{/* leave invalid paste to the normal mask */}}}/></label>
      <label>Condição do preço<input maxLength={100} placeholder="Ex.: Preço consultado no Pix" value={d.priceNote} onChange={e=>updateDraft("priceNote",e.target.value)}/></label>
      <label className="wide">Resumo da oferta<textarea rows={3} maxLength={1000} placeholder="Apresentação curta para a vitrine" value={d.description} onChange={e=>updateDraft("description",e.target.value)}/></label>
     </div>
    </section>
    <section className="content-editor-card"><header><h2>2. Galeria de fotos</h2><p>Até seis imagens. A primeira é a capa exibida na lista de ofertas.</p></header>
     <div className="adm-deal-photo-grid">{d.images.map((url,i)=><article className="adm-deal-photo" key={url}><span>{i===0?"Capa":`Foto ${i+1}`}</span><Thumb url={url} title={`Foto ${i+1}`}/><small title={url}>{url}</small><div className="adm-deals-actions">{i>0&&<button className="soft-button" type="button" onClick={()=>changePhotos([url,...d.images.filter(x=>x!==url)])}>Definir capa</button>}<button className="soft-button danger" type="button" onClick={()=>changePhotos(d.images.filter(x=>x!==url))} aria-label={`Remover foto ${i+1}`}><Trash2 size={15}/> Remover</button></div></article>)}{!d.images.length&&<div className="adm-deal-photo-empty"><ImageIcon size={34}/><strong>Nenhuma foto adicionada</strong><small>Envie ou cole uma URL de imagem.</small></div>}</div>
     <div className="adm-deal-upload"><label className="adm-deal-upload-button"><UploadCloud size={18}/> {busy==="fotos"?"Enviando…":"Enviar fotos (JPG, PNG, WebP ou AVIF)"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple disabled={d.images.length>=6||disabled} onChange={e=>{const files=e.target.files;void uploadPhotos(files);e.target.value="";}}/></label><small>{d.images.length}/6 imagens · até 5 MB cada.</small><div className="adm-deal-url-photo"><label>Adicionar por URL<input type="url" placeholder="https://..." value={photoUrl} onChange={e=>setPhotoUrl(e.target.value)}/></label><button type="button" className="soft-button" disabled={!photoUrl.trim()||d.images.length>=6} onClick={()=>void addPhotoUrl()}><Plus size={16}/> Adicionar foto</button></div></div>
    </section>
    <section className="content-editor-card"><header><h2>3. Descrição do produto</h2><p>Escreva uma descrição completa. A IA gera sugestões para revisão, nunca publica automaticamente.</p></header><label>Descrição do produto<textarea rows={9} maxLength={30000} placeholder="Características, medidas, uso e informações verificadas…" value={d.productDescription} onChange={e=>updateDraft("productDescription",e.target.value)}/></label>
     <div className="adm-deal-ai"><label>Informações adicionais verificadas (opcional)<textarea rows={3} maxLength={3000} value={aiContext} onChange={e=>setAIContext(e.target.value)} placeholder="Informe fatos e características para orientar a IA. Não invente dados."/></label><div className="adm-deals-actions"><button type="button" className="soft-button" disabled={aiConfigured!==true||!d.title.trim()} onClick={()=>void suggestDescription("generate")}><Sparkles size={16}/>{busy==="ia-generate"?"Gerando…":"Gerar com IA"}</button><button type="button" className="soft-button" disabled={aiConfigured!==true||!d.title.trim()||!d.productDescription.trim()} onClick={()=>void suggestDescription("rewrite")}><RefreshCw size={16}/>{busy==="ia-rewrite"?"Reescrevendo…":"Reescrever com IA"}</button></div>{aiConfigured===false&&<small>Configure o provedor principal no Integrador de IA.</small>}
      {aiSuggestion&&<div className="adm-deal-ai-review"><h3>Sugestão de descrição</h3><textarea rows={8} readOnly value={aiSuggestion}/><Toggle checked={aiReviewed} onChange={setAIReviewed}>Conferi o texto e as características com a fonte original.</Toggle><div className="adm-deals-actions"><button type="button" className="primary-button" disabled={!aiReviewed} onClick={()=>{updateDraft("productDescription",aiSuggestion);setAISuggestion("");setAIReviewed(false);setNotice("Descrição revisada aplicada ao rascunho.");}}>Aplicar texto revisado</button><button type="button" className="soft-button" onClick={()=>{setAISuggestion("");setAIReviewed(false);}}>Descartar</button></div></div>}
     </div>
    </section>
    <section className="content-editor-card"><header><h2>4. Categoria e exibição</h2><p>Organize a oferta em Achadinhos e relacione às categorias cadastradas do portal.</p></header><div className="content-editor-grid"><label>Categoria de Achadinhos<select value={d.categoryId} onChange={e=>updateDraft("categoryId",e.target.value)}><option value="">Sem categoria</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><div className="adm-deal-placement"><span>Exibir a oferta em</span><Toggle checked={d.showHome} onChange={v=>updateDraft("showHome",v)}>Página inicial</Toggle><Toggle checked={d.showDetail} onChange={v=>updateDraft("showDetail",v)}>Página de detalhes dos anúncios</Toggle><Toggle checked={d.showCategory} onChange={v=>updateDraft("showCategory",v)}>Páginas de categorias do portal</Toggle></div><fieldset className="wide adm-deal-portal-cats"><legend>Categorias cadastradas do portal (múltipla escolha)</legend>{portalCategories.length?<div>{portalCategories.map(c=><Toggle key={c} checked={d.portalCategories.includes(c)} onChange={v=>updateDraft("portalCategories",v?[...d.portalCategories,c]:d.portalCategories.filter(x=>x!==c))}>{c}</Toggle>)}</div>:<small>Nenhuma categoria disponível.</small>}<small>Selecione ao menos uma categoria para exibir a oferta em páginas de detalhes ou categorias do portal.</small></fieldset></div>
     <div className="adm-deal-mode"><h3>Comportamento ao clicar na oferta</h3><label className={d.publishMode==="product"?"selected":""}><input type="radio" name="publishMode" checked={d.publishMode==="product"} onChange={()=>updateDraft("publishMode","product")}/><span><strong>Página própria de produto no Balcão</strong><small>Mostra descrição, galeria e botão de compra.</small></span></label><label className={d.publishMode==="direct"?"selected":""}><input type="radio" name="publishMode" checked={d.publishMode==="direct"} onChange={()=>updateDraft("publishMode","direct")}/><span><strong>Acesso direto ao produto ou afiliado</strong><small>O clique abre o anúncio original ou a loja parceira, sem página intermediária.</small></span></label></div>
    </section>
    <section className="content-editor-card"><header><h2>5. Conferência, destaque e publicação</h2><p>Registre a conferência e defina um prazo real, caso queira mostrar a contagem regressiva.</p></header><div className="content-editor-grid"><label className="wide">Conferência do preço<span>{new Date(d.foundAt).toLocaleString("pt-BR")}</span><button className="soft-button" type="button" disabled={d.isDemo} onClick={()=>{if(window.confirm("Você conferiu o preço e a disponibilidade agora?"))updateDraft("foundAt",new Date().toISOString());}}>Registrar nova conferência</button><small>O preço pesquisado deixa de ser exibido após 24 horas sem nova conferência.</small></label>
     <div className="wide adm-deals-highlight-field"><Toggle checked={d.countdownEnabled} onChange={v=>updateDraft("countdownEnabled",v)}>Exibir contagem regressiva do destaque</Toggle>{d.countdownEnabled&&<><label>Prazo do destaque no Balcão<input type="datetime-local" step="1" value={d.highlightUntilLocal} onChange={e=>updateDraft("highlightUntilLocal",e.target.value)}/><small>Horário local do dispositivo; não é a validade do preço ou da oferta na loja.</small></label><div className="adm-deals-actions"><button type="button" className="soft-button" onClick={()=>updateDraft("highlightUntilLocal",highlightLocal(new Date(Date.now()+24*60*60*1000).toISOString()))}>24 horas a partir de agora</button><button type="button" className="soft-button" onClick={()=>updateDraft("highlightUntilLocal","")}>Usar prazo automático</button></div></>}<small>{d.countdownEnabled?"Se ficar vazio, um prazo individual de até 24 horas será definido na aprovação.":"Sem contagem regressiva para esta oferta."}</small></div>
     <label className="wide adm-deals-demo-field"><span><input type="checkbox" checked={d.isDemo} onChange={e=>changeDemo(e.target.checked)}/> Exemplo demonstrativo (sem oferta verificada)</span><small>Desmarque somente depois de conferir o produto e o preço reais. Exemplos não exibem preços.</small></label><div className="wide adm-deal-approval"><strong>Publicação exige aprovação</strong><p>Ao salvar, a oferta ficará pendente. Use Aprovar na lista para publicá-la no portal.</p></div></div></section>
   </fieldset><ContentEditorFooter {...editorActions}/></form></section>;
 }
 if(view==="categories")return <section className="admin-section adm-deals content-editor-page"><header className="content-editor-header"><div><button className="content-editor-back" type="button" onClick={()=>changeView("offers")}><ChevronLeft size={17}/> Achadinhos Balcão</button><h1>Categorias de Achadinhos</h1><p>Crie e organize as categorias exclusivas da vitrine de ofertas.</p></div><button className="primary-button" disabled={disabled} onClick={()=>setCategoryEditor({name:""})}><Plus size={17}/> Nova categoria</button></header>{notices}
   {categoryEditor&&<form onSubmit={saveCategory} className="panel-card adm-deals-category-editor"><h2>{categoryEditor.id?"Editar categoria":"Nova categoria"}</h2><label>Nome da categoria<input required maxLength={100} value={categoryEditor.name} onChange={e=>setCategoryEditor(c=>c?{...c,name:e.target.value}:null)}/></label><div className="adm-deals-actions"><button className="primary-button" disabled={disabled}>Salvar categoria</button><button type="button" className="soft-button" disabled={disabled} onClick={()=>{if(confirmAdminDiscard())setCategoryEditor(null);}}>Cancelar</button></div></form>}
   <div className="panel-card adm-deals-list"><h2>Categorias cadastradas</h2><p>{categories.length} categoria(s).</p>{!categories.length?<p>Nenhuma categoria cadastrada.</p>:<div className="adm-deal-category-list">{categories.map(c=><article key={c.id}><Tag size={20}/><div><strong>{c.name}</strong><small>{deals.filter(d=>d.categoryId===c.id).length} oferta(s) associadas</small></div><button className="soft-button" type="button" disabled={disabled} onClick={()=>setCategoryEditor({id:c.id,name:c.name})}><Pencil size={15}/> Editar</button><button className="soft-button danger" type="button" disabled={disabled} onClick={()=>removeCategory(c)}><Trash2 size={15}/> Excluir</button></article>)}</div>}</div>
  </section>;
 return <section className="admin-section adm-deals">
  <header className="adm-deals-title"><div><h1>Achadinhos Balcão</h1><p>Gerencie ofertas e produtos, vitrines, categorias e pesquisas com IA.</p></div><div className="adm-deals-actions"><button className="soft-button" disabled={disabled} onClick={()=>changeView("categories")}><Tag size={16}/> Categorias</button><a className="soft-button" href="/achadinhos" target="_blank" rel="noopener noreferrer">Ver página pública <ExternalLink size={15}/></a></div></header>
  <div className="panel-card adm-deals-publisher"><strong>Publicador oficial: {publisher?.name||"Achadinhos Balcão"}</strong><p>As ofertas aprovadas aparecem no perfil oficial e na vitrine. O prazo de destaque não indica a validade da oferta na loja. {publisher?.slug&&<a href={"/anunciante/"+encodeURIComponent(publisher.slug)} target="_blank" rel="noopener noreferrer">Ver perfil oficial</a>}</p>{(!publisher||!deals.some(d=>Boolean(d.isDemo)))&&<button type="button" className="soft-button" disabled={disabled} onClick={()=>void action("preparar perfil",{action:"setup-achadinhos"})}>Preparar perfil e 12 demonstrações</button>}</div>
  <div className="adm-deals-stats">{(["all","pending","approved","rejected"] as Filter[]).map(s=><button className={`adm-deals-stat ${filter===s?"selected":""}`} key={s} onClick={()=>{setFilter(s);setSelected([]);setPage(0);}}><span>{s==="all"?"Total":statuses[s]}</span><strong>{stats[s]}</strong></button>)}</div>
  {notices}
  <div className="panel-card adm-deals-list"><div className="adm-deals-title"><div><h2>Lista de ofertas</h2><p>Gerencie as ofertas cadastradas, aprove a publicação ou retire do portal. Indicadores desde o início da coleta: acessos = pageviews + cliques; links diretos registram cliques, não pageviews.</p></div><div className="adm-deals-actions"><button className="soft-button" disabled={disabled} onClick={()=>openEditor(undefined,true)}><Link2 size={16}/> Importar por URL</button><button className="primary-button" disabled={disabled} onClick={()=>openEditor()}><Plus size={16}/> Nova oferta manual</button></div></div>
   <div className="adm-deals-toolbar adm-deals-filters"><input placeholder="Buscar título ou loja" aria-label="Buscar ofertas cadastradas" value={keyword} onChange={e=>{setKeyword(e.target.value);setSelected([]);setPage(0);}}/><select aria-label="Filtrar situação" value={filter} onChange={e=>{setFilter(e.target.value as Filter);setSelected([]);setPage(0);}}><option value="all">Todas as situações</option><option value="pending">Pendentes</option><option value="approved">Aprovadas</option><option value="rejected">Rejeitadas</option></select><select aria-label="Filtrar categoria" value={categoryFilter} onChange={e=>{setCategoryFilter(e.target.value);setSelected([]);setPage(0);}}><option value="">Todas as categorias</option><option value="none">Sem categoria</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><select aria-label="Ordenar ofertas" value={sort} onChange={e=>{setSort(e.target.value);setPage(0);}}><option value="recent">Mais recentes</option><option value="oldest">Mais antigas</option><option value="title">Título A–Z</option></select><button type="button" className="soft-button" disabled={disabled} onClick={()=>void action("atualizar")}><RefreshCw size={15}/> Atualizar</button></div>
   <div className="adm-deals-bulk"><label><input type="checkbox" checked={shown.length>0&&shown.every(d=>selected.includes(d.id))} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,...shown.map(d=>d.id)])].slice(0,100):prev.filter(id=>!shown.some(d=>d.id===id)))}/> Selecionar página ({selectedVisible.length})</label><button className="soft-button" disabled={!selectedVisible.length||disabled} onClick={()=>mark(selectedVisible,"approved")}><Check size={15}/> Aprovar selecionadas</button><button className="soft-button" disabled={!selectedVisible.length||disabled} onClick={()=>mark(selectedVisible,"rejected")}>Rejeitar selecionadas</button></div>
   {busy==="carregar"?<p>Carregando ofertas…</p>:!visible.length?<p>Nenhuma oferta encontrada.</p>:<><div className="adm-deals-table-wrap" role="region" aria-label="Tabela de ofertas e indicadores" tabIndex={0}><table className="adm-deals-table"><thead><tr><th scope="col"><span className="adm-deal-sr-only">Selecionar</span></th><th scope="col">Foto</th><th scope="col">Oferta</th><th scope="col">Total de acessos</th><th scope="col">Sessões</th><th scope="col">Pageviews</th><th scope="col">Cliques</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead><tbody>{shown.map(d=>{const destination=dealExternalDestination(d),highlight=highlightState(d,clock),category=categories.find(c=>c.id===d.categoryId);return <tr key={d.id}><td>
    <input type="checkbox" aria-label={`Selecionar ${d.title}`} checked={selected.includes(d.id)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,d.id].slice(0,100):prev.filter(id=>id!==d.id))}/></td><td>
    <Thumb key={d.imageUrl} url={d.imageUrl} title={d.title}/></td><td><div className="adm-deal-data"><strong>{d.title}</strong>{Boolean(d.isDemo)&&<span className="adm-deals-demo-badge">Exemplo demonstrativo</span>}<span>{d.merchant} · {d.priceCents===null||d.isDemo?"Consultar preço":formatDealPrice(d.priceCents)} · {category?.name||"Sem categoria"}</span><small>{d.publishMode==="product"?"Página de produto":destination.external?"Link direto da loja":"Anúncio interno"} · {d.source}</small><div className="adm-deal-chips">{d.showHome!==false&&<span>Home</span>}{d.showDetail&&<span>Detalhes</span>}{d.showCategory&&<span>Categorias</span>}</div>{d.countdownEnabled!==false&&<small className={"adm-deals-highlight "+highlight.kind}>{highlight.label}</small>}<a href={d.publishMode==="product"&&d.slug&&d.status==="approved"?"/promocoes/"+encodeURIComponent(d.slug):destination.href} target="_blank" rel="noopener noreferrer">Conferir {d.publishMode==="product"?"produto":"destino"} <ExternalLink size={12}/></a></div></td><td className="adm-deal-metric">{metric(d.accessCount)}</td><td className="adm-deal-metric">{metric(d.sessions)}</td><td className="adm-deal-metric">{metric(d.pageviews)}</td><td className="adm-deal-metric">{metric(d.clicks)}</td><td><span className={`adm-deal-status ${d.status}`}>{statuses[d.status]}</span></td><td><div className="adm-deal-row-actions"><button type="button" className="soft-button" disabled={disabled} onClick={()=>openEditor(d)}><Pencil size={14}/> Editar</button>{d.status!=="approved"&&<button type="button" className="primary-button" disabled={disabled} onClick={()=>mark([d.id],"approved")}>Aprovar</button>}{d.status!=="rejected"&&<button type="button" className="soft-button" disabled={disabled} onClick={()=>mark([d.id],"rejected")}>{d.status==="approved"?"Retirar":"Rejeitar"}</button>}<button type="button" className="soft-button danger" disabled={disabled} onClick={()=>removeDeal(d)}><Trash2 size={14}/> Excluir</button></div></td></tr>;})}</tbody></table></div><div className="adm-deal-pagination"><small>{visible.length} oferta(s) · Página {currentPage+1} de {Math.ceil(visible.length/pageSize)}</small><button className="soft-button" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={16}/> Anterior</button><button className="soft-button" disabled={(currentPage+1)*pageSize>=visible.length} onClick={()=>setPage(currentPage+1)}>Próxima <ChevronRight size={16}/></button></div></>}
  </div>
  <div className="panel-card adm-deals-search"><h2><Sparkles size={20}/> Buscar ofertas com a IA principal</h2><p>Pesquise na internet com fontes verificáveis. Os resultados entram como pendentes, e a pesquisa pode consumir créditos da API.</p>{aiConfigured===false&&<p className="adm-deals-warning">IA principal não configurada. Acesse o Integrador de IA.</p>}{aiProvider==="tokenshop"&&<p className="adm-deals-warning">O TokenShop não disponibiliza busca web com fontes verificáveis neste integrador. Selecione um modelo compatível.</p>}<form onSubmit={e=>{e.preventDefault();void action("pesquisa",{action:"search",query,count,domains});}}><label>O que deseja encontrar?<textarea value={query} rows={2} required maxLength={500} onChange={e=>setQuery(e.target.value)}/></label><fieldset><legend>Lojas (nenhuma selecionada = busca em várias lojas)</legend><div className="adm-deals-stores">{dealStores.map(([name,domain])=><label key={domain}><input type="checkbox" checked={domains.includes(domain)} onChange={e=>setDomains(prev=>e.target.checked?[...prev,domain]:prev.filter(d=>d!==domain))}/>{name}</label>)}</div></fieldset><div className="adm-deals-actions"><label>Quantidade máxima<select value={count} onChange={e=>setCount(Number(e.target.value))}>{[5,10,15,20,30].map(n=><option key={n} value={n}>{n} ofertas</option>)}</select></label><button className="primary-button" disabled={disabled||aiConfigured!==true||aiProvider==="tokenshop"}><Sparkles size={17}/>{busy==="pesquisa"?"Pesquisando na web…":"Buscar ofertas"}</button><button type="button" className="soft-button" disabled={disabled} onClick={()=>void action("seed",{action:"seed"})}>Importar 30 sugestões demonstrativas</button></div></form></div>
 </section>;
}
