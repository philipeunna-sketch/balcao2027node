/* eslint-disable @next/next/no-html-link-for-pages */
import { SearchX } from "lucide-react";

export const metadata = { title: "Página não encontrada | Balcão" };

export default function NotFound() {
  return (
    <main className="bx-container bx-status-page">
      <section className="bx-empty">
        <span className="bx-empty-icon" aria-hidden="true"><SearchX /></span>
        <h1>Página não encontrada</h1>
        <p>O endereço pode ter mudado ou o anúncio já foi removido. Busque o que procura ou volte para a página inicial.</p>
        <div className="bx-status-actions">
          <a className="bx-btn bx-btn-primary" href="/">Ir para o início</a>
          <a className="bx-btn" href="/anuncios">Ver anúncios</a>
        </div>
      </section>
    </main>
  );
}
