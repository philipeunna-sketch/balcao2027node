"use client";

import { ChevronLeft, ImageIcon, MapPin, LayoutDashboard } from "lucide-react";
import { LISTING_IMAGE_PLACEHOLDER } from "../../lib/listing-images";
import "./listing-workspace.css";

export function AdminListingTopbar() {
  return <header className="al-workspace-topbar"><a className="al-workspace-brand" href="/admin"><LayoutDashboard size={20} aria-hidden="true"/><span>Jornal Balcão<small>Administração</small></span></a><a className="al-workspace-back" href="/admin?section=anuncios"><ChevronLeft size={17} aria-hidden="true"/> Todos os anúncios</a></header>;
}

export function AdminListingPreview({ title, category, subcategory, address, image, priceLabel }: { title: string; category: string; subcategory?: string; address: string; image?: string; priceLabel: string }) {
  return <section className="al-card al-preview-card"><header><h2>Pré-visualização do anúncio</h2><p>Confira como o anúncio aparecerá no catálogo.</p></header>
    <div className="al-preview-media">{image ? <img src={image} alt="Foto principal do anúncio" onError={event=>{event.currentTarget.onerror=null;if(event.currentTarget.getAttribute("src")!==LISTING_IMAGE_PLACEHOLDER)event.currentTarget.src=LISTING_IMAGE_PLACEHOLDER;}}/> : <span><ImageIcon size={34} aria-hidden="true"/> Foto de destaque</span>}</div>
    <div className="al-preview-body"><small>{[category,subcategory].filter(Boolean).join(" / ")||"Categoria"}</small><h3>{title.trim()||"Título do anúncio"}</h3><strong>{priceLabel}</strong><p><MapPin size={15} aria-hidden="true"/>{address||"Localização"}</p></div>
  </section>;
}

export function adminListingStatus(status:string) {
  return ({active:"Publicado",pending_review:"Pendente de aprovação",awaiting_payment:"Aguardando pagamento",rejected:"Rejeitado",closed:"Retirado",expired:"Expirado"} as Record<string,string>)[status]||status||"Sem status";
}
