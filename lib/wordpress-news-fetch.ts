import { assertPublicProviderDns } from "./ai-provider-network";
import { normalizeWordPressPost, wordpressPostsEndpoint, type WordPressNewsPost } from "./wordpress-news";
const suffixes=[".localhost",".local",".internal",".lan",".home",".test",".invalid",".example",".onion",".arpa",".corp"];

function publicHttpsUrl(value:string) {
 const url=new URL(value);
 const host=url.hostname.toLowerCase();
 if(url.protocol!=="https:"||url.username||url.password||url.port||host.endsWith(".")||
   !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(host)||
   suffixes.some(s=>host.endsWith(s))||/(?:^|\.)localhost(?:\.|$)/.test(host))throw new Error("Informe uma URL HTTPS pública do WordPress.");
 return url;
}

export function normalizeWordPressBase(value:string){
 if(typeof value!=="string"||value.length>500||/[\s\\\u0000-\u001f]/.test(value.trim()))throw new Error("Informe uma URL HTTPS pública do WordPress.");
 const url=publicHttpsUrl(value.trim());
 if(url.search||url.hash||/%|\\/.test(url.pathname))throw new Error("Informe o endereço HTTPS público do WordPress ou da API REST.");
 return url.toString().replace(/\/+$/,"");
}

/** Verify public DNS for every redirect; neither HTTP nor internal IP literals
 * nor URLs carrying credentials can reach the network. */
export async function fetchPublicWordPressPosts(base:string,options:{limit:number;search?:string;slug?:string}):Promise<WordPressNewsPost[]>{
 let target=wordpressPostsEndpoint(normalizeWordPressBase(base),options);
 for(let redirect=0;redirect<=3;redirect++){
   const url=publicHttpsUrl(target);
   await assertPublicProviderDns(url.origin);
   const response=await fetch(url,{headers:{Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(12_000)});
   if(response.status>=300&&response.status<400){
     const location=response.headers.get("location");
     if(!location||redirect===3)throw new Error("Redirecionamento WordPress inválido.");
     target=new URL(location,url).toString();
     continue;
   }
   if(!response.ok)throw new Error(`WORDPRESS_${response.status}`);
   const length=Number(response.headers.get("content-length")||0);
   if(length>8*1024*1024)throw new Error("Resposta WordPress muito grande.");
   const data:unknown=await response.json();
   return Array.isArray(data)?data.filter(item=>item&&typeof item==="object").map(normalizeWordPressPost):[];
 }
 throw new Error("Não foi possível consultar o WordPress.");
}
