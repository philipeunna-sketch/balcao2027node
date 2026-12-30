"use client";

import {useInstagramFeed} from "./use-instagram-feed";
import {useNearViewport} from "./use-near-viewport";

import {BALCAO_OFERTAS_PROFILE as profileUrl} from "../lib/balcao-ofertas-posts";

export default function Instagram() {
  // Official new posts replace the five local fallback covers once requested near the viewport.
  const {ref,near}=useNearViewport<HTMLElement>(true,350);
  const feed=useInstagramFeed(near,true),visiblePosts=feed.posts;
  return <section ref={ref} className="home-instagram" data-progressive-section="instagram" data-feed-source={feed.source}>
    <div className="bx-offers"><div className="home-follow">
      <div className="home-follow-title"><a className="home-instagram-icon" href={profileUrl} aria-label="Instagram de Balcão Ofertas" title="Instagram de Balcão Ofertas" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.5" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg></a><div className="home-follow-copy"><strong>Balcão Ofertas</strong><span>@balcao.ofertas</span></div></div>
      <a className="bx-btn bx-btn-primary" href={profileUrl} target="_blank" rel="noopener noreferrer">Seguir agora</a>
    </div>{visiblePosts.map(post => <a className="home-instagram-post" key={post.id} href={post.permalink} target="_blank" rel="noopener noreferrer">
      <div className="home-instagram-preview">{near?<img src={post.imageUrl} alt={post.title} referrerPolicy="no-referrer" width={576} height={1024} loading="lazy" decoding="async"/>:<span aria-hidden="true" className="home-instagram-skeleton"/>}</div><h3>{post.title}</h3>
    </a>)}</div>
  </section>;
}
