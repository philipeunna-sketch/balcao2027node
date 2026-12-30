import {permanentRedirect} from "next/navigation";
import {storefrontPath} from "../../storefront";
export const dynamic="force-dynamic";
export default async function LegacyShopPage({params,searchParams}:{params:Promise<{slug:string}>;searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 const {slug}=await params,query=await searchParams||{},search=new URLSearchParams();
 for(const [key,value] of Object.entries(query))if(typeof value==="string")search.append(key,value);else if(Array.isArray(value))for(const item of value)search.append(key,item);
 permanentRedirect(storefrontPath(slug)+(search.size?"?"+search.toString():""));
}
