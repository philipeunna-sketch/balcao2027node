"use client";

import { useState } from "react";
import { Link2, Mail, MessageCircle, Share2 } from "lucide-react";
import { listingPath } from "../../../lib/listing-url";
import { SITE_URL } from "../../../lib/site-url";

export function ListingShare({ slug, title }: { slug: string; title: string }) {
  const shareUrl = `${SITE_URL}${listingPath(slug)}`;
  const [feedback, setFeedback] = useState("");
  const encodedUrl = encodeURIComponent(shareUrl);
  const emailSubject = encodeURIComponent(`Anúncio no Portal Balcão: ${title}`);
  const emailBody = encodeURIComponent(`Veja este anúncio no Portal Balcão:\n\n${title}\n${shareUrl}`);

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(shareUrl); setFeedback("Link copiado."); }
    catch { setFeedback("Não foi possível copiar o link."); }
  };

  return (
    <div className="bx-share" id="compartilhar">
      <div className="bx-share-head">
        <strong>Compartilhar</strong>
        <span role="status">{feedback}</span>
      </div>
      <div className="bx-share-actions">
        <a href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${shareUrl}`)}`} target="_blank" rel="noopener noreferrer" aria-label="Compartilhar no WhatsApp"><MessageCircle aria-hidden="true" /></a>
        <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`} target="_blank" rel="noopener noreferrer" aria-label="Compartilhar no Facebook"><b aria-hidden="true">f</b></a>
        <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`} target="_blank" rel="noopener noreferrer" aria-label="Compartilhar no LinkedIn"><b aria-hidden="true">in</b></a>
        <a href={`mailto:?subject=${emailSubject}&body=${emailBody}`} aria-label="Compartilhar por e-mail"><Mail aria-hidden="true" /></a>
        <button type="button" onClick={copyLink} aria-label="Copiar link do anúncio"><Link2 aria-hidden="true" /></button>
        <button type="button" onClick={() => {
          if (typeof navigator.share === "function") void navigator.share({ title, url: shareUrl }).catch(() => undefined);
          else void copyLink();
        }} aria-label="Mais opções de compartilhamento"><Share2 aria-hidden="true" /></button>
      </div>
    </div>
  );
}
