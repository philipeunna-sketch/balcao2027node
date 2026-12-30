"use client";
/* eslint-disable @next/next/no-html-link-for-pages */

import { FormEvent, useState } from "react";
import { AuthField, AuthShell, PasswordInput } from "../../auth-shell";
import { ArrowRight, Loader2 } from "lucide-react";

export default function CommercialLoginPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/commercial/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: data.get("email"), password: data.get("password"), remember: data.get("remember") === "on" }),
    }).catch(() => null);
    if (response?.ok) { location.href = "/comercial"; return; }
    const payload = response ? await response.json().catch(() => ({})) as { error?: string } : {};
    setError(payload.error || "Não foi possível entrar.");
    setBusy(false);
  }
  return (
    <AuthShell staff eyebrow="Acesso profissional" title="Comercial e Telemarketing" subtitle="Área exclusiva para cadastrar anunciantes, criar anúncios, vender destaques e realizar aprovações." titleId="commercial-login-title" footer={<p><a href="/admin/login">Acesso administrativo</a> · <a href="/">Voltar ao site</a></p>}>
      <form className="bx-auth-form" onSubmit={login}>
        <AuthField label="E-mail comercial"><input name="email" type="email" autoComplete="username" required /></AuthField>
        <AuthField label="Senha"><PasswordInput name="password" autoComplete="current-password" required /></AuthField>
        <label className="bx-check"><input name="remember" type="checkbox" defaultChecked/><span>Manter conectado</span></label>
        {error && <div className="bx-auth-error" role="alert">{error}</div>}
        <button className="bx-auth-submit" type="submit" disabled={busy}>{busy ? <><Loader2 className="bx-spin" aria-hidden="true" />Entrando…</> : <>Entrar na área comercial<ArrowRight aria-hidden="true" /></>}</button>
      </form>
    </AuthShell>
  );
}
