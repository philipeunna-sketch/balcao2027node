"use client";
import {BALCAO_OFERTAS_PROFILE} from "../../lib/balcao-ofertas-posts";
import {useInstagramFeed} from "../use-instagram-feed";
import {useNearViewport} from "../use-near-viewport";

export default function CatalogInstagramStrip(){
 const {ref,near}=useNearViewport<HTMLElement>(true,350);
 const feed=useInstagramFeed(near);
 return <section ref={ref} className="achadinhos-instagram" aria-labelledby="achadinhos-instagram-title" data-feed-source={feed.source}>
  <header><h2 id="achadinhos-instagram-title">Balcão Ofertas</h2><a href={BALCAO_OFERTAS_PROFILE} target="_blank" rel="noopener noreferrer">@balcao.ofertas</a></header>
  <div className="achadinhos-instagram-strip">{feed.posts.map(post=><a key={post.id} className="achadinhos-instagram-card" href={post.permalink} target="_blank" rel="noopener noreferrer" aria-label={post.title+" (Instagram, abre em nova aba)"}><img src={post.imageUrl} alt={post.title} width={576} height={1024} loading="lazy" decoding="async" referrerPolicy="no-referrer"/><span>{post.title}</span></a>)}</div>
  {!feed.posts.length?<p className="achadinhos-instagram-message">Confira as novas publicações no perfil do Balcão Ofertas.</p>:null}
 </section>;
}
