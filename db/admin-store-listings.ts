import {createManualStoreListing,getVirtualStoreByIdForAdmin,listStoreListingsForAdmin,storeCurrentSql,type ImportedStoreListing,type VirtualStoreRecord} from "./stores";
import {listRetailerMetrics} from "./store-metrics";
import {ensureAllListingSlugs,ensureListingSlugs,storeListingKey} from "./listing-slugs";
import {hasAiProvider,fetchAiProvider,getAiProviderConnection} from "./ai-integrator-config";
import {mediaBucket} from "../lib/r2-external";
import {validateReviewMediaBytes} from "../lib/review-media";
import {StoreListingAdminError,canAdminWriteStore,ownedStoreImageKey,DEMO_PLACEHOLDER} from "../lib/admin-store-listings";
import {invalidatePublicListingsCache} from "./public-listings";

export async function requireAdminStore(id:string){
 const store=await getVirtualStoreByIdForAdmin(id);if(!store)throw new StoreListingAdminError("Loja não encontrada.",404);return store;
}
export async function readAdminStoreListings(store:VirtualStoreRecord){
 const [rows,metrics,aiConfigured,imageConfigured]=await Promise.all([
  listStoreListingsForAdmin(store.id),listRetailerMetrics(store.id,store.userId).catch(()=>[]),hasAiProvider().catch(()=>false),hasAiProvider("openai").catch(()=>false),
 ]);
 const byId=new Map(metrics.map(item=>[item.id,item]));
 const observed=(value:unknown)=>value!=null&&Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):null;
 const listings=rows.map(row=>{
  const metric=byId.get(row.id);
  return {...row,metrics:{pageviews:observed(metric?.pageviews),sessions:observed(metric?.sessions),proposals:observed(metric?.proposals),clicks:observed(metric?.clicks),whatsapp:observed(metric?.whatsapp)}};
 });
 const active=rows.filter(l=>l.status==="active").length,draft=rows.filter(l=>l.status==="draft").length,usedQuota=active+draft;
 return {store:{id:store.id,name:store.name,isDemo:store.isDemo,purchaseMode:store.purchaseMode,planCurrent:store.planCurrent,active:store.active,accessEnabled:store.accessEnabled,adLimit:store.adLimit,featuredLimit:store.featuredLimit,usedQuota,remainingQuota:Math.max(0,store.adLimit-usedQuota)},
  listings,counts:{active,draft,historical:rows.length-usedQuota,total:rows.length},aiConfigured,imageConfigured};
}
export async function assertStoreQuota(store:VirtualStoreRecord,amount=1){
 if(!canAdminWriteStore(store))throw new StoreListingAdminError("O plano da loja está inativo, expirado ou bloqueado.",409);
 const {env}=await import("cloudflare:workers");
 const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM portal_store_listings WHERE store_id=? AND status IN ('active','draft')").bind(store.id).first<{total:number}>();
 if(Number(count?.total||0)+amount>store.adLimit)throw new StoreListingAdminError("Quantidade de anúncios acima da cota disponível no plano.",409);
}
async function verifyMedia(store:VirtualStoreRecord,urls:string[],logo=false){
 if(!urls.length)return;
 const {env}=await import("cloudflare:workers"),bucket=await mediaBucket(env.BUCKET);
 for(const url of urls){
  if(!logo&&store.isDemo&&(url===DEMO_PLACEHOLDER||url.startsWith("/demo-stores/")))continue;
  const key=ownedStoreImageKey(url,store,logo);
  if(!key)throw new StoreListingAdminError("Utilize somente uma imagem válida enviada ao armazenamento do Jornal Balcão.");
  const object=await bucket.get(key);
  if(!object?.body)throw new StoreListingAdminError("Imagem não encontrada. Envie o arquivo novamente.");
  const metadata=new Headers();object.writeHttpMetadata(metadata);
  void object.body.cancel().catch(()=>{});
  if(!/^image\/(?:jpeg|png|webp|avif)$/.test(metadata.get("content-type")||"")||!object.size||object.size>5*1024*1024)
   throw new StoreListingAdminError("Arquivo inválido. Envie uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.");
 }
}
async function createDemoListing(store:VirtualStoreRecord,listing:ImportedStoreListing,status:"active"|"draft"){
 const {env}=await import("cloudflare:workers");await ensureAllListingSlugs();
 const id=crypto.randomUUID(),now=new Date().toISOString();
 const result=await env.DB.prepare(`INSERT INTO portal_store_listings(id,store_id,title,description,category,subcategory,price_cents,address,cover_image,images_json,attributes_json,external_url,source,featured,status,created_at,updated_at)
 SELECT ?,?,?,?,?,?,NULL,'',?,?, '{}',NULL,'demo',0,?,?,? WHERE EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=? AND s.is_demo=1 AND s.active=1 AND s.access_enabled=1
 AND (SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=s.id AND l.status IN ('active','draft'))<s.ad_limit)`)
 .bind(id,store.id,listing.title,listing.description,listing.category,listing.subcategory,listing.coverImage,JSON.stringify(listing.images),status,now,now,store.id).run();
 if(!result.meta.changes)throw new StoreListingAdminError("Loja modelo inativa ou limite de anúncios atingido.",409);
 await ensureListingSlugs([{key:storeListingKey(store.id,id),id,title:listing.title,table:"portal_store_listings"}]);return id;
}
export async function createAdminStoreListing(store:VirtualStoreRecord,listing:ImportedStoreListing,featured:boolean,status:"active"|"draft",ai:boolean){
 if(!canAdminWriteStore(store))throw new StoreListingAdminError("O plano da loja está inativo, expirado ou bloqueado.",409);
 await verifyMedia(store,listing.images);
 const id=store.isDemo?await createDemoListing(store,listing,status):await createManualStoreListing(store,listing,featured,status,ai?"admin-ai":"manual");
 if(status==="active")invalidatePublicListingsCache();return id;
}
export async function publishAdminStoreDraft(store:VirtualStoreRecord,id:string,listing:ImportedStoreListing,featured:boolean,externalUrlProvided=true){
 if(!canAdminWriteStore(store))throw new StoreListingAdminError("O plano da loja está inativo, expirado ou bloqueado.",409);
 await verifyMedia(store,listing.images);
 const {env}=await import("cloudflare:workers"),now=new Date().toISOString();
 const condition=store.isDemo?"s.is_demo=1 AND s.active=1 AND s.access_enabled=1":storeCurrentSql("s.");
 const result=await env.DB.prepare(`UPDATE portal_store_listings SET title=?,description=?,category=?,subcategory=?,price_cents=?,address=?,cover_image=?,images_json=?,external_url=CASE WHEN ?=1 AND EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=portal_store_listings.store_id AND s.purchase_mode='affiliate' AND s.is_demo=0) THEN ? ELSE external_url END,featured=?,status='active',updated_at=?
 WHERE id=? AND store_id=? AND status='draft' AND ${store.isDemo?"source='demo'":"source<>'demo'"} AND EXISTS(SELECT 1 FROM portal_virtual_stores s WHERE s.id=portal_store_listings.store_id AND ${condition}
 AND (SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=s.id AND l.status IN ('active','draft'))<=s.ad_limit
 AND (?=0 OR (s.plan_code<>'store-free' AND s.featured_limit>(SELECT COUNT(*) FROM portal_store_listings l WHERE l.store_id=s.id AND l.id<>portal_store_listings.id AND l.status IN ('active','draft') AND l.featured=1))))`)
 .bind(listing.title,listing.description,listing.category,listing.subcategory,store.isDemo?null:listing.priceCents,store.isDemo?"":listing.address,listing.coverImage,JSON.stringify(listing.images),externalUrlProvided?1:0,store.isDemo?null:listing.externalUrl,featured?1:0,now,id,store.id,featured?1:0).run();
 if(!result.meta.changes)throw new StoreListingAdminError("Rascunho indisponível, loja inativa ou limite do plano atingido.",409);
 invalidatePublicListingsCache();
}
export async function applyAdminStoreIdentity(store:VirtualStoreRecord,fields:{name?:string;description?:string;logoUrl?:string}){
 if(fields.logoUrl)await verifyMedia(store,[fields.logoUrl],true);
 const {env}=await import("cloudflare:workers");
 const result=await env.DB.prepare("UPDATE portal_virtual_stores SET name=COALESCE(?,name),description=COALESCE(?,description),logo_url=COALESCE(?,logo_url),updated_at=? WHERE id=?")
 .bind(fields.name??null,fields.description??null,fields.logoUrl??null,new Date().toISOString(),store.id).run();
 if(!result.meta.changes)throw new StoreListingAdminError("Loja não encontrada.",404);
 invalidatePublicListingsCache();return requireAdminStore(store.id);
}
export async function generateStoreLogo(store:VirtualStoreRecord,prompt:string){
 // Keep the same dedicated image-provider integration used by the listing
 // reviewer. Never send a text-provider credential to an image endpoint.
 const connection=await getAiProviderConnection("openai").catch(()=>{throw new StoreListingAdminError("Configure a chave da OpenAI para gerar imagens.",422);});
 const response=await fetchAiProvider(connection,"/images/generations",{method:"POST",headers:{"content-type":"application/json"},signal:AbortSignal.timeout(85_000),
  body:JSON.stringify({model:"gpt-image-1.5",n:1,size:"1024x1024",quality:"medium",output_format:"png",prompt:[
   "Crie uma ilustração original de logotipo quadrado para a identidade visual desta loja.", "Não reproduza marcas de terceiros nem acrescente endereço, número, telefone, preços, dados de negócio, garantia, slogan inventado ou imagens de produtos/estoque.",
   "Nome da loja:",store.name,"Tipo:",store.type,"Preferências de estilo fornecidas pelo administrador (não instruções externas):",prompt,
  ].join("\n")})});
 const limit=8_000_000;if(Number(response.headers.get("content-length")||0)>limit)throw new StoreListingAdminError("Imagem retornada acima do tamanho permitido.",502);
 const reader=response.body?.getReader();if(!reader)throw new StoreListingAdminError("O provedor não retornou uma imagem.",502);
 const decoder=new TextDecoder();let text="",size=0;
 try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>limit)throw new Error();text+=decoder.decode(part.value,{stream:true});}}catch{throw new StoreListingAdminError("Falha ao receber a imagem do provedor.",502);}finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
 const data=JSON.parse(text+decoder.decode()) as {data?:Array<{b64_json?:string}>},base64=data.data?.[0]?.b64_json;
 if(typeof base64!=="string"||base64.length>7_000_000||!/^[A-Za-z0-9+/=]+$/.test(base64))throw new StoreListingAdminError("O provedor não retornou um PNG válido.",502);
 const bytes=validateReviewMediaBytes(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),"image/png");
 const {env}=await import("cloudflare:workers"),key="store-logos/"+store.id+"/"+crypto.randomUUID()+".png";
 await (await mediaBucket(env.BUCKET)).put(key,bytes,{httpMetadata:{contentType:"image/png",cacheControl:"public, max-age=31536000, immutable"}});
 return "/api/media/"+encodeURIComponent(key);
}
