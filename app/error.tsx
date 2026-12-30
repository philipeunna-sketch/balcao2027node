"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import { useEffect } from "react";
import { RotateCw } from "lucide-react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="bx-container bx-status-page">
      <section className="bx-empty" role="alert">
        <span className="bx-empty-icon" aria-hidden="true"><RotateCw /></span>
        <h1>Não foi possível carregar esta página</h1>
        <p>Tivemos um problema momentâneo. Tente novamente em alguns segundos ou volte para a página inicial.</p>
        <div className="bx-status-actions">
          <button type="button" className="bx-btn bx-btn-primary" onClick={reset}>Tentar novamente</button>
          <a className="bx-btn" href="/">Ir para o início</a>
        </div>
      </section>
    </main>
  );
}
