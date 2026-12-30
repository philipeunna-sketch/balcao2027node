"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { AuthField, AuthShell, PasswordInput } from "../../auth-shell";
import { ArrowRight, Loader2 } from "lucide-react";

const rememberedEmailKey = "jornalBalcao.admin.rememberedEmail";

function saveRememberedEmail(email: string) {
  try {
    if (email) localStorage.setItem(rememberedEmailKey, email);
    else localStorage.removeItem(rememberedEmailKey);
  } catch {
    // O navegador pode bloquear o armazenamento local.
  }
}

export default function AdminLoginPage() {
  const emailInput = useRef<HTMLInputElement>(null);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem(rememberedEmailKey);
      if (savedEmail && emailInput.current) {
        if (!emailInput.current.value) emailInput.current.value = savedEmail;
        setRemember(true);
      }
    } catch {
      // O formulário continua disponível sem armazenamento local.
    }
  }, []);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const email = String(data.get("admin_user") ?? "").trim();
    const password = String(data.get("admin_pass") ?? "");
    const shouldRemember = data.get("remember") === "on";
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, remember: shouldRemember }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        setError(payload.error || "Não foi possível entrar.");
        return;
      }
      saveRememberedEmail(shouldRemember ? email : "");
      if (shouldRemember && "PasswordCredential" in window && navigator.credentials) {
        try {
          const options = { password: { id: email, password } } as CredentialCreationOptions;
          const credential = await navigator.credentials.create(options);
          if (credential) await navigator.credentials.store(credential);
        } catch {
          // O gerenciador de senhas também pode usar o preenchimento nativo.
        }
      }
      location.href = "/admin";
    } catch {
      setError("Falha na conexão. Tente entrar novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthShell publicLogin staff adminImage eyebrow="Acesso profissional" title="Acesso administrativo" subtitle="Entre com suas credenciais para gerenciar o Jornal Balcão." titleId="admin-login-title" footer={<p><a href="/comercial/login">Comercial e Telemarketing</a> · <a href="/">Voltar ao site</a></p>}>
      <form className="bx-auth-form" onSubmit={login} autoComplete="on" method="post">
        <AuthField label="E-mail"><input name="admin_user" type="email" ref={emailInput} autoComplete="username" placeholder="Digite seu e-mail" required /></AuthField>
        <AuthField label="Senha"><PasswordInput name="admin_pass" placeholder="Digite sua senha" autoComplete="current-password" required /></AuthField>
        <label className="bx-check"><input name="remember" type="checkbox" checked={remember} disabled={busy} onChange={(event) => {setRemember(event.target.checked); if (!event.target.checked) saveRememberedEmail("");}}/><span>Lembrar meu acesso neste dispositivo</span></label>
        {error && <div className="bx-auth-error" role="alert">{error}</div>}
        <button className="bx-auth-submit" type="submit" disabled={busy}>{busy ? <><Loader2 className="bx-spin" aria-hidden="true" />Entrando…</> : <>Entrar no painel<ArrowRight aria-hidden="true" /></>}</button>
      </form>
    </AuthShell>
  );
}
