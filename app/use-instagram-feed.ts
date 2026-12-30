"use client";
import {useEffect,useState} from "react";
import {BALCAO_OFERTAS_POSTS} from "../lib/balcao-ofertas-posts";
import {shuffleHome} from "../lib/home-random";

export type InstagramFeedPost={id:string;title:string;imageUrl:string;permalink:string;timestamp:string};
export type InstagramFeed={posts:InstagramFeedPost[];source:"official"|"fallback";updatedAt:string;stale:boolean};
export const localInstagramPosts:InstagramFeedPost[]=BALCAO_OFERTAS_POSTS.map(([id,title])=>({id,title,imageUrl:`/balcao-ofertas/${id}.webp`,permalink:`https://www.instagram.com/p/${id}/`,timestamp:""}));
export function normalizeInstagramFeedResponse(value:unknown):InstagramFeed|null{
 if(!value||typeof value!=="object")return null;
 const payload=value as Record<string,unknown>;
 if(payload.source!=="official"&&payload.source!=="fallback"||!Array.isArray(payload.posts))return null;
 if(payload.source==="fallback")return {posts:[],source:"fallback",updatedAt:"",stale:false};
 const seen=new Set<string>(),posts:InstagramFeedPost[]=[];
 for(const raw of payload.posts as Record<string,unknown>[]){
  try{
   if(!raw||typeof raw.id!=="string"||!raw.id||seen.has(raw.id)||typeof raw.title!=="string"||typeof raw.imageUrl!=="string"||typeof raw.permalink!=="string"||typeof raw.timestamp!=="string"||!Number.isFinite(Date.parse(raw.timestamp)))continue;
   const image=new URL(raw.imageUrl),link=new URL(raw.permalink);
   const allowedImageHost=(host:string)=>["cdninstagram.com","fbcdn.net"].some(domain=>host===domain||host.endsWith("."+domain));
   if(image.protocol!=="https:"||image.username||image.password||image.port||!allowedImageHost(image.hostname))continue;
   if(link.protocol!=="https:"||link.username||link.password||link.port||!["www.instagram.com","instagram.com"].includes(link.hostname)||!/^\/(?:p|reel|tv)\/[A-Za-z0-9_-]+\/?$/.test(link.pathname))continue;
   seen.add(raw.id);posts.push({id:raw.id,title:raw.title.trim().slice(0,150)||"Publicação do Balcão Ofertas",imageUrl:image.href,permalink:link.href,timestamp:raw.timestamp});
  }catch{/* Ignore malformed provider links without exposing them. */}
 }
 // The provider's real publication date, not request order, defines latest.
 posts.sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp)||b.id.localeCompare(a.id));
 return {posts:posts.slice(0,5),source:"official",updatedAt:typeof payload.updatedAt==="string"?payload.updatedAt:"",stale:payload.stale===true};
}
const fallback=(random=false):InstagramFeed=>({posts:(random?shuffleHome(localInstagramPosts):localInstagramPosts).slice(0,5),source:"fallback",updatedAt:"",stale:false});
export function useInstagramFeed(active:boolean,randomFallback=false){
 const [feed,setFeed]=useState<InstagramFeed>(()=>fallback(false));
 useEffect(()=>{
  if(!active)return;
  let alive=true;let controller:AbortController|null=null,lastAttempt=0;
  if(randomFallback)setFeed(current=>current.source==="fallback"?fallback(true):current);
  const refresh=()=>{
   if(document.visibilityState==="hidden")return;
   lastAttempt=Date.now();controller?.abort();const current=new AbortController();controller=current;
   void fetch("/api/instagram-feed",{cache:"no-store",credentials:"same-origin",signal:current.signal}).then(async res=>{
    if(!res.ok)return null;return normalizeInstagramFeedResponse(await res.json());
   }).then(value=>{if(!alive||current.signal.aborted||!value)return;if(value.source==="official")setFeed(value);else setFeed(fallback(randomFallback));}).catch(()=>undefined);
  };
  refresh();
  const onVisible=()=>{if(document.visibilityState==="visible"&&Date.now()-lastAttempt>=15*60*1000)refresh();};
  document.addEventListener("visibilitychange",onVisible);
  const timer=window.setInterval(refresh,15*60*1000);
  return()=>{alive=false;controller?.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible);};
 },[active,randomFallback]);
 return feed;
}
