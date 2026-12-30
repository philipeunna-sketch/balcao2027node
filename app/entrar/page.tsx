"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { AuthField, AuthShell, PasswordInput } from "../auth-shell";
import SocialLoginChoices,{safeCustomerReturnTo,socialLoginMessage,useSocialLoginStatus} from "./social-login";

export default function SignInPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [returnTo,setReturnTo]=useState("/minha-conta");
  const socialStatus=useSocialLoginStatus();
  const [socialError,setSocialError]=useState("");
  const [socialPending,setSocialPending]=useState(false);
  useEffect(()=>{
    const query=new URLSearchParams(window.location.search);
    setReturnTo(safeCustomerReturnTo(query.get("returnTo")));
    setSocialError(socialLoginMessage(query.get("socialError")));
    setSocialPending(query.has("socialPending"));
  },[]);

  const enterAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/customer/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: data.get("email"),
        password: data.get("password"),
        remember: data.get("remember") === "on",
      }),
    }).catch(() => null);
    const result = response ? await response.json().catch(() => ({})) as { error?: string } : {};
    if (!response?.ok) {
      setError(result.error || "Não foi possível entrar.");
      setBusy(false);
      return;
    }
    window.location.assign(returnTo);
  };

  return (
    <AuthShell
      eyebrow=""
      publicLogin
      title="Bem-vindo de volta"
      subtitle="Entre para gerenciar seus anúncios, mensagens e favoritos."
      titleId="customer-login-title"
      footer={<p>Ainda não tem uma conta? <a href="/cadastro">Cadastre-se grátis</a></p>}
    >
      <form className="bx-auth-form" onSubmit={enterAccount}>
        <AuthField label="E-mail">
          <input name="email" type="email" autoComplete="email" placeholder="voce@email.com" required />
        </AuthField>
        <AuthField label="Senha">
          <PasswordInput name="password" autoComplete="current-password" placeholder="Digite sua senha" required />
        </AuthField>
        <div className="bx-auth-options">
          <label className="bx-check"><input name="remember" type="checkbox" /><span>Manter conectado</span></label>
          <a href="/recuperar-senha">Esqueci minha senha</a>
        </div>
        {socialError&&<div className="bx-auth-error" role="alert">{socialError}</div>}
        {socialPending&&<p className="bx-social-notice" role="status">Para vincular sua conta social, conclua o cadastro ou confirme sua conta com e-mail e senha.</p>}
        {error ? <div className="bx-auth-error" role="alert">{error}</div> : null}
        <SocialLoginChoices status={socialStatus} returnTo={returnTo} disabled={busy}/>
        <button className="bx-auth-submit" type="submit" disabled={busy}>
          {busy ? <><Loader2 className="bx-spin" aria-hidden="true" />Entrando…</> : <>Entrar na minha conta<ArrowRight aria-hidden="true" /></>}
        </button>
      </form>
    </AuthShell>
  );
}
