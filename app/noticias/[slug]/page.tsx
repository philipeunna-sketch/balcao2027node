import type {Metadata} from "next";
import {cache} from "react";
import {notFound} from "next/navigation";
import {readPortalSettings} from "../../../db/settings";
import {SITE_URL} from "../../../lib/site-url";
import type {WordPressNewsPost} from "../../../lib/wordpress-news";
import {lookupNewsArticleSlug,resolvePublicWordPressArticles} from "../../../db/news-articles";
import {fetchPublicWordPressPosts} from "../../../lib/wordpress-news-fetch";
import {categoriesFromSettings} from "../../../lib/news-article-input";
import {resolveNewsCategory} from "../../../lib/news-editor";
import {newsPublication,newsPublicUrl,plainNewsText,newsImageUrl,validatedNewsDate} from "../../../lib/news-publication";
import {readPublicNewsFeed} from "../../../lib/news-public-feed";
import {OptimizedImage,PortalFooter,PortalHeader} from "../../shared";
import BannerSlot from "../../banner-slot";
import {ListenArticleButton,NewsCommentForm} from "./news-interactions";

const getPost=cache(async (slug:string):Promise<WordPressNewsPost|null>=>{
 const settings=await readPortalSettings();
 let decodedSlug=slug;
 try{decodedSlug=decodeURIComponent(slug);}catch{return null;}
 const stored=await lookupNewsArticleSlug(decodedSlug);
 // Found includes a deletion tombstone: never fall back to WordPress.
 if(stored.found)return stored.post;
 const base=typeof settings.wordpress_api_url==="string"&&settings.wordpress_api_url.trim()?settings.wordpress_api_url.trim():"https://balcaonews.com.br";
 try{
  const fetched=await fetchPublicWordPressPosts(base,{slug:decodedSlug,limit:1});
  const categories=categoriesFromSettings(settings);
  const visible=await resolvePublicWordPressArticles(fetched.map(post=>({...post,category:resolveNewsCategory(post.category||"",categories)})),base);
  return visible[0]||null;
 }catch{return null;}
});
export const dynamic="force-dynamic";
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
 const post=await getPost((await params).slug);
 if(!post)return {title:"Notícia não encontrada",robots:{index:false,follow:false}};
 const p=newsPublication(post),image=p.image||SITE_URL+"/logo-balcao.jpg";
 return {
  title:p.headline,description:p.description,alternates:{canonical:p.canonical,types:{"application/rss+xml":SITE_URL+"/feed-noticias.xml"}},
  robots:{index:true,follow:true,googleBot:{index:true,follow:true,"max-image-preview":"large","max-snippet":-1,"max-video-preview":-1}},
  authors:[{name:p.authorName}],
  openGraph:{type:"article",siteName:"Jornal Balcão",locale:"pt_BR",title:p.headline,description:p.description,url:p.canonical,publishedTime:p.datePublished,modifiedTime:p.dateModified,images:[{url:image,alt:p.imageAlt}]},
  twitter:{card:"summary_large_image",title:p.headline,description:p.description,images:[image]},
 };
}
const dateLabel=(date:string)=>new Date(date).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
export default async function NewsDetailPage({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const [post,feed]=await Promise.all([getPost(slug),readPublicNewsFeed(20)]);
 if(!post)notFound();
 const publication=newsPublication(post);
 const related=feed.filter(item=>item.slug!==post.slug).slice(0,4);
 const latest=feed.filter(item=>item.slug!==post.slug).slice(0,10);
 const whatsappUrl="https://wa.me/?text="+encodeURIComponent(publication.headline+" "+publication.canonical);
 const facebookUrl="https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(publication.canonical);
 const schema=JSON.stringify(publication.schema).replace(/</g,"\\u003c");
 return <main><PortalHeader/>
  <article className="news-article page-shell news-article-editorial">
   <script type="application/ld+json" dangerouslySetInnerHTML={{__html:schema}}/>
   <BannerSlot placement="NOTICIA_TOPO_DESKTOP" mobilePlacement="NOTICIA_TOPO_MOBILE" className="news-article-ad news-article-ad-top" priority/>
   <div className="news-editorial-cover">{publication.image?<OptimizedImage className="news-article-cover" src={publication.image} alt={publication.imageAlt} width={1200} height={675} sizes="(max-width: 760px) 96vw, 1040px" responsiveWidths={[480,640,960,1200]} loading="eager" fetchPriority="high"/>:null}</div>
   <header className="news-editorial-heading">
    <span>Balcão News</span>
    <h1>{publication.headline}</h1>
    {publication.subtitle?<p className="news-editorial-subtitle">{publication.subtitle}</p>:null}
    <div className="news-editorial-byline"><strong>{publication.authorName}</strong>{publication.datePublished?<time dateTime={publication.datePublished}>Publicado em {dateLabel(publication.datePublished)}</time>:null}{publication.dateModified&&publication.dateModified!==publication.datePublished?<time dateTime={publication.dateModified}>Atualizado em {dateLabel(publication.dateModified)}</time>:null}</div>
    <div className="news-editorial-actions"><div className="news-share-row"><a href={whatsappUrl} target="_blank" rel="noopener noreferrer">WhatsApp</a><a href={facebookUrl} target="_blank" rel="noopener noreferrer">Facebook</a></div><ListenArticleButton text={plainNewsText(publication.headline+". "+publication.subtitle+". "+publication.content).slice(0,18000)}/></div>
   </header>
   <div className="news-article-content news-editorial-content">
    <div className="news-editorial-copy" dangerouslySetInnerHTML={{__html:publication.content}}/>
    {related.length?<aside className="news-read-more"><h2>Leia também:</h2><div>{related.map(item=><a key={item.slug} href={newsPublicUrl(item)}><OptimizedImage src={newsImageUrl(item)||"/logo-balcao.jpg"} alt={plainNewsText(item.imageAlt)} width={96} height={72} loading="lazy"/><strong>{plainNewsText(item.title)}</strong></a>)}</div></aside>:null}
    <BannerSlot placement="NOTICIA_COMENTARIOS_DESKTOP" mobilePlacement="NOTICIA_COMENTARIOS_MOBILE" className="news-article-ad news-article-ad-comments"/>
    <NewsCommentForm postSlug={post.slug}/>
   </div>
   {latest.length?<section className="news-latest-block"><header><span>Balcão News</span><h2>Últimas matérias</h2></header><div>{latest.map(item=><a key={item.slug} href={newsPublicUrl(item)}><OptimizedImage src={newsImageUrl(item)||"/logo-balcao.jpg"} alt={plainNewsText(item.imageAlt)} width={320} height={180} loading="lazy"/><strong>{plainNewsText(item.title)}</strong>{validatedNewsDate(item.date)?<time dateTime={validatedNewsDate(item.date)}>{new Date(validatedNewsDate(item.date)!).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}</time>:null}</a>)}</div></section>:null}
  </article><PortalFooter/></main>;
}
