import {parseFragment,type DefaultTreeAdapterTypes as T} from "parse5";
import type {WordPressNewsPost} from "./wordpress-news";
import {SITE_URL} from "./site-url";

const esc=(value:string)=>value.replace(/[<>&'"]/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;","'":"&apos;",'"':"&quot;"}[c]||c));
const omitted=new Set(["script","style","template","noscript","iframe","object","embed","svg","math","form","input","button","textarea","select","video","audio"]);
const blocks=new Set(["p","div","section","article","h1","h2","h3","h4","h5","h6","ul","ol","li","blockquote","figure","figcaption","table","tr","td","th","br","hr"]);
function nodeText(node:T.Node):string{
 if(node.nodeName==="#text"&&"value" in node)return node.value;
 if("tagName" in node&&omitted.has(node.tagName))return "";
 if(!("childNodes" in node))return "";
 const content=node.childNodes.map(nodeText).join("");
 return "tagName" in node&&blocks.has(node.tagName)?" "+content+" ":content;
}
export function plainNewsText(value:string){
 let text=nodeText(parseFragment(String(value||"")));
 // Legacy import may have decoded only the first entity escaping layer.
 for(let i=0;i<2&&/&#(?:x[\da-f]+|\d+);|&[a-z][a-z\d]+;/i.test(text);i++)text=nodeText(parseFragment(text));
 return text.replace(/\u00a0/g," ").replace(/\s+/g," ").trim();
}
function safeUrl(input:string,kind:"link"|"image",base=SITE_URL){
 if(!input||/[\u0000-\u001f]/.test(input)||input.startsWith("//"))return "";
 if(kind==="link"&&input.startsWith("#"))return input;
 try{
  const url=new URL(input,base);
  if(url.username||url.password||!["https:","http:"].includes(url.protocol)||(kind==="image"&&url.protocol!=="https:"))return "";
  if(!/^https?:\/\//i.test(input)&&!input.startsWith("/"))return "";
  return input.startsWith("/")&&url.origin===SITE_URL?url.pathname+url.search+url.hash:url.href;
 }catch{return "";}
}
const allowed=new Set(["p","h2","h3","h4","h5","h6","strong","b","em","i","u","s","del","sub","sup","mark","blockquote","ul","ol","li","a","img","figure","figcaption","table","thead","tbody","tfoot","tr","td","th","br","hr","div","span","pre","code"]);
function cleanNode(node:T.Node):string{
 if(node.nodeName==="#text"&&"value" in node)return esc(node.value);
 if(!("tagName" in node))return "childNodes" in node?node.childNodes.map(cleanNode).join(""):"";
 if(omitted.has(node.tagName)||node.namespaceURI!=="http://www.w3.org/1999/xhtml")return "";
 const tag=node.tagName==="h1"?"h2":node.tagName;
 const content=node.childNodes.map(cleanNode).join("");
 if(!allowed.has(tag))return content;
 const attr=(name:string)=>node.attrs.find(a=>a.name===name)?.value||"";
 if(tag==="a"){const href=safeUrl(attr("href"),"link");return href?`<a href="${esc(href)}" rel="noopener noreferrer">${content}</a>`:content;}
 if(tag==="img"){const src=safeUrl(attr("src"),"image");if(!src)return "";return `<img src="${esc(src)}" alt="${esc(attr("alt"))}" loading="lazy" decoding="async">`;}
 if(tag==="br"||tag==="hr")return "<"+tag+">";
 return "<"+tag+">"+content+"</"+tag+">";
}
export function sanitizeNewsArticleHtml(html:string){
 return parseFragment(String(html||"").slice(0,200_000)).childNodes.map(cleanNode).join("").trim();
}
export function validatedNewsDate(value:string|undefined){
 if(!value)return undefined;
 // Older WordPress imports contain the local publication time, without offset.
 const normalized=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value)?value+"-03:00":value;
 const date=new Date(normalized);
 return Number.isFinite(date.getTime())?date.toISOString():undefined;
}
export function newsPublicUrl(post:Pick<WordPressNewsPost,"slug">){return SITE_URL+"/noticias/"+encodeURIComponent(post.slug);}
export function newsImageUrl(post:Pick<WordPressNewsPost,"image">){
 const safe=safeUrl(String(post.image||""),"image");
 if(!safe)return undefined;
 return new URL(safe,SITE_URL).href;
}
export function newsPublication(post:WordPressNewsPost){
 const headline=plainNewsText(post.title)||"Notícia";
 const subtitle=plainNewsText(post.subtitle||post.excerpt);
 const description=(subtitle||plainNewsText(post.content)).slice(0,160).trim();
 const image=newsImageUrl(post);
 const canonical=newsPublicUrl(post);
 const datePublished=validatedNewsDate(post.date);
 const modified=validatedNewsDate(post.modified);
 const dateModified=modified&&(!datePublished||modified>=datePublished)?modified:datePublished;
 const authorName=plainNewsText(post.author)||"Jornal Balcão";
 const authorType=/jornal|balcão|redação|agência|equipe|imprensa/i.test(authorName)?"Organization":"Person";
 const imageAlt=plainNewsText(post.imageAlt)||headline;
 const content=sanitizeNewsArticleHtml(post.content);
 const schema={"@context":"https://schema.org","@type":"NewsArticle",headline,description,url:canonical,mainEntityOfPage:{"@type":"WebPage","@id":canonical},inLanguage:"pt-BR",isAccessibleForFree:true,
  ...(image&&!/\/logo-balcao\.(?:jpg|webp|png)$/.test(image)?{image:[{"@type":"ImageObject",url:image,caption:imageAlt}]}:{}),
  ...(datePublished?{datePublished}:{}),...(dateModified?{dateModified}:{}),
  author:{"@type":authorType,name:authorName},publisher:{"@type":"Organization",name:"Jornal Balcão",url:SITE_URL,logo:{"@type":"ImageObject",url:SITE_URL+"/logo-balcao.jpg"}},
  articleBody:plainNewsText(content)};
 return {headline,subtitle,description,image,imageAlt,canonical,datePublished,dateModified,authorName,content,schema};
}
export function newsSitemapXml(posts:WordPressNewsPost[],now=Date.now()){
 const cutoff=now-48*60*60*1000;
 const unique=new Map<string,{post:WordPressNewsPost;date:string}>();
 for(const post of posts){const date=validatedNewsDate(post.date);if(!post.slug||!date||Date.parse(date)<cutoff||Date.parse(date)>now||!plainNewsText(post.title))continue;if(!unique.has(post.slug))unique.set(post.slug,{post,date});}
 const urls=[...unique.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,1000).map(({post,date})=>{
  const modified=validatedNewsDate(post.modified);const lastmod=modified&&modified>=date&&Date.parse(modified)<=now?`<lastmod>${esc(modified)}</lastmod>`:"";
  return `<url><loc>${esc(newsPublicUrl(post))}</loc>${lastmod}<news:news><news:publication><news:name>Jornal Balcão</news:name><news:language>pt</news:language></news:publication><news:publication_date>${esc(date)}</news:publication_date><news:title>${esc(plainNewsText(post.title))}</news:title></news:news></url>`;
 }).join("");
 return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">${urls}</urlset>`;
}
export function newsRssXml(posts:WordPressNewsPost[]){
 const now=Date.now();const sorted=[...new Map(posts.filter(p=>p.slug).map(p=>[p.slug,p])).values()].sort((a,b)=>Date.parse(validatedNewsDate(b.date)||"")-Date.parse(validatedNewsDate(a.date)||"")).slice(0,100);
 const items=sorted.flatMap(post=>{const p=newsPublication(post);if(!p.datePublished||Date.parse(p.datePublished)>now)return [];return [`<item><title>${esc(p.headline)}</title><link>${esc(p.canonical)}</link><guid isPermaLink="true">${esc(p.canonical)}</guid><description>${esc(p.description)}</description><pubDate>${esc(new Date(p.datePublished).toUTCString())}</pubDate>${p.image?`<media:content medium="image" url="${esc(p.image)}"/>`:""}</item>`];}).join("");
 return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Jornal Balcão - Balcão News</title><link>${SITE_URL}/noticias</link><description>Últimas matérias do Jornal Balcão.</description><language>pt-br</language>${items}</channel></rss>`;
}
