/** Static public home JSON is independent of the RSC router and user session.
 * Only these exact URLs may bypass framework Vary; unknown variants stay uncached. */
const frameworkVary = [
  "rsc","accept","next-router-state-tree","next-router-prefetch","next-router-segment-prefetch","next-url",
  "x-vinext-interception-context","x-vinext-mounted-slots","x-vinext-rsc-render-mode"
];
const restrictedHeaders = [
  "cookie","authorization","range","origin","if-none-match","if-modified-since","if-range","if-match","if-unmodified-since",
  ...frameworkVary.filter(v=>v!=="accept")
];
export function isPublicHomeJsonRequest(request:Request,url=new URL(request.url)){
  const allowed=(url.pathname==="/api/home-catalog"&&url.search==="?view=initial")||
    (url.pathname==="/api/home-deals"&&!url.search)||
    (url.pathname==="/api/home-videos"&&url.search==="?view=initial");
  return request.method==="GET"&&allowed&&!restrictedHeaders.some(h=>request.headers.has(h))&&
    !/text\/x-component/i.test(request.headers.get("accept")||"")&&
    !/no-cache|no-store|max-age\s*=\s*0/i.test(request.headers.get("cache-control")||"")&&
    !/no-cache/i.test(request.headers.get("pragma")||"");
}
export function normalizePublicHomeJsonVary(request:Request, response:Response, headers:Headers){
  if(!isPublicHomeJsonRequest(request)||response.status!==200||headers.has("set-cookie")||
      headers.has("content-range")||!/^application\/json(?:\s*;|\s*$)/i.test(headers.get("content-type")||""))return;
  const cc=headers.get("cache-control")||"";
  const ttls=[...cc.matchAll(/(?:^|,)\s*s-maxage\s*=\s*(\d+)\s*(?=,|$)/gi)];
  const ttl=ttls.length===1?Number(ttls[0][1]):0;
  if(!/\bpublic\b/i.test(cc)||/private|no-store|no-cache/i.test(cc)||ttl<1||ttl>60)return;
  const vary=(headers.get("vary")||"").split(",").map(v=>v.trim()).filter(Boolean);
  if(!vary.every(v=>frameworkVary.includes(v.toLowerCase())||v.toLowerCase()==="accept-encoding"))return;
  const retained=vary.filter(v=>v.toLowerCase()==="accept-encoding");
  if(retained.length)headers.set("vary",retained.join(", "));
  else headers.delete("vary");
}
