"use client";
import "./premium-forms.css";

import { createContext, useContext, useEffect, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { BadgeCheck, Eye, EyeOff, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import { MiniLogo, OptimizedImage } from "./shared";

const DEFAULT_IMAGE = "/banner-home-classificados.webp";
const AuthImageContext = createContext<string | null>(null);
// Server layouts provide the final image before the first render; do not
// fetch and replace it after hydration.
export function AuthImageProvider({ image, children }: { image: string; children: ReactNode }) {
  return <AuthImageContext.Provider value={image}>{children}</AuthImageContext.Provider>;
}

const highlights = [
  { icon: Sparkles, title: "Anuncie grátis", text: "10 anúncios incluídos no plano gratuito." },
  { icon: MessageCircle, title: "Contato direto", text: "Compradores falam com você pelo WhatsApp." },
  { icon: ShieldCheck, title: "Anúncios revisados", text: "Cada anúncio passa pela nossa equipe." },
];

type AuthShellProps = {
  eyebrow: string;
  title: string;
  subtitle: string;
  titleId: string;
  footer: ReactNode;
  staff?: boolean;
  adminImage?: boolean;
  publicLogin?: boolean;
  publicRegistration?: boolean;
  children: ReactNode;
};

export function AuthShell({ eyebrow, title, subtitle, titleId, footer, children, staff = false, adminImage = false, publicLogin = false, publicRegistration = false }: AuthShellProps) {
  const publicSplit=publicLogin||publicRegistration;
  const configuredImage = useContext(AuthImageContext);
  const [legacyImage, setImage] = useState(DEFAULT_IMAGE);
  const image = configuredImage ?? legacyImage;

  useEffect(() => {
    if (configuredImage !== null) return;
    fetch("/api/settings")
      .then((response) => response.json())
      .then((settings: { login_image_url?: unknown; admin_login_image_url?: unknown }) => {
        const selected = adminImage && settings.admin_login_image_url ? settings.admin_login_image_url : settings.login_image_url;
        if (typeof selected === "string" && selected) setImage(selected);
      })
      .catch(() => undefined);
  }, [adminImage, configuredImage]);

  return (
    <main className="bx-auth" data-public-login={publicLogin?true:undefined} data-public-registration={publicRegistration?true:undefined}>
      <div className="bx-auth-frame">
        <aside className="bx-auth-brand" aria-hidden={publicSplit?true:undefined} aria-label={publicSplit?undefined:staff ? "Acesso profissional do Jornal Balcão" : "Por que anunciar no Portal Balcão"}>
          <OptimizedImage className="bx-auth-brand-image" src={image} alt="" width="1320" height="900" loading="eager" decoding="async" fetchPriority="high" />
          {!publicSplit&&<div className="bx-auth-brand-content">
            <p className="bx-auth-brand-kicker"><BadgeCheck aria-hidden="true" />{staff ? "Acesso profissional" : "Classificados de Belo Horizonte"}</p>
            <p className="bx-auth-brand-title">Anunciou, vendeu.</p>
            {!staff && <ul className="bx-auth-highlights">
              {highlights.map(({ icon: Icon, title: itemTitle, text }) => (
                <li key={itemTitle}>
                  <span aria-hidden="true"><Icon /></span>
                  <div><strong>{itemTitle}</strong><small>{text}</small></div>
                </li>
              ))}
            </ul>}
          </div>}
        </aside>
        <section className="bx-auth-panel" aria-labelledby={titleId}>
          <div className="bx-auth-panel-inner">
            <MiniLogo />
            <header className="bx-auth-head">
              {!publicLogin&&eyebrow&&<span className="bx-auth-eyebrow">{eyebrow}</span>}
              <h1 id={titleId}>{title}</h1>
              <p>{subtitle}</p>
            </header>
            {children}
            <div className="bx-auth-footer">{footer}</div>
          </div>
        </section>
      </div>
    </main>
  );
}

export function AuthField({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="bx-field">
      <span className="bx-field-label">{label}</span>
      {children}
      {hint ? <small className="bx-field-hint">{hint}</small> : null}
    </label>
  );
}

export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="bx-password">
      <input {...props} type={visible ? "text" : "password"} />
      <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Ocultar senha" : "Mostrar senha"} aria-pressed={visible}>
        {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </button>
    </span>
  );
}
