import {storeListingPath,storeItemSlug} from "./listing-url.ts";

/** Public demo entries are never real commerce. Legacy demonstration cards
 * have the reserved demo-<store-slug>-NN ID; new entries use source=demo. */
type DemoStoreScope={id:string;slug:string;isDemo:boolean;active:boolean;accessEnabled?:boolean};
type DemoListingScope={id:string;storeId:string;source:string;status:string;slug?:string|null;title?:string};
export function demoStoreItemPath(store:DemoStoreScope,listing:DemoListingScope):string{
 if(!store.isDemo||!store.active||!store.accessEnabled||listing.storeId!==store.id||listing.status!=="active")return "";
 if(!/^[a-z0-9][a-z0-9_-]{0,159}$/i.test(store.slug)||!/^[a-z0-9][a-z0-9_-]{0,199}$/i.test(listing.id))return "";
 const prefix="demo-"+store.slug+"-";
 const legacy=listing.id.startsWith(prefix)&&/^\d{2,4}$/.test(listing.id.slice(prefix.length));
 if(listing.source!=="demo"&&!legacy)return "";
 return storeListingPath(store.slug,storeItemSlug(listing));
}

function safeDemoImage(value:unknown):string{
 if(typeof value!=="string"||value.length>2048||/[\u0000-\u001f\u007f]/.test(value))return "";
 try{
  if(value.startsWith("/")&&!value.startsWith("//")){
   const url=new URL(value,"https://demo.invalid");
   const path=decodeURIComponent(url.pathname);
   if(url.origin!=="https://demo.invalid"||path.includes("..")||path.includes("\\"))return "";
   if(/^\/api\/media\//.test(path)){
    const key=path.slice("/api/media/".length);
    if(!key||key.startsWith("_private_")||key.startsWith("ai-call-campaigns/"))return "";
    return /\.(?:jpe?g|png|webp|avif|gif)$/i.test(key)?url.pathname+url.search:"";
   }
   return /^\/(?:demo-stores|assets|images|video-social|balcao-ofertas|category-icons|site-antigo\/wp-content\/uploads)\/[a-z0-9_%/(). -]+\.(?:jpe?g|png|webp|avif|gif|svg)$/i.test(path)?url.pathname+url.search:"";
  }
  const url=new URL(value),host=url.hostname.toLowerCase().replace(/\.$/,"");
  if(url.protocol!=="https:"||url.username||url.password||url.port||!host.includes(".")||/^[\d.]+$/.test(host)||host.includes(":")||/\.(?:local|internal|localhost|test|invalid)$/.test(host))return "";
  return url.toString();
 }catch{return "";}
}

export function demoStoreItemImage(listing:{coverImage?:string|null;imagesJson?:string|null}):string{
 let gallery:unknown[]=[];
 try{const parsed=JSON.parse(listing.imagesJson||"[]");if(Array.isArray(parsed))gallery=parsed;}catch{/* fall back to cover */}
 for(const value of [listing.coverImage,...gallery]){const image=safeDemoImage(value);if(image)return image;}
 return "/listing-no-photo.svg";
}
