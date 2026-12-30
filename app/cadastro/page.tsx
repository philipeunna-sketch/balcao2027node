"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowRight, Building2, Loader2, MessageCircle, User, X } from "lucide-react";
import { AuthField, AuthShell, PasswordInput } from "../auth-shell";
import { DEFAULT_AVATAR } from "../../lib/avatar-defaults";
import SocialLoginChoices,{useSocialLoginStatus} from "../entrar/social-login";

function registrationStoreReturn() {
  const value = new URLSearchParams(window.location.search).get("returnTo") || "";
  return /^\/lojista\/contratar(?:\?plano=|\/)store-(free|pro|unlimited)$/.test(value) ? value : null;
}

type AccountType = "particular" | "empresa";
type VerificationState = {
  registrationId: string;
  whatsapp: string;
  welcomeEmailSent:boolean;
};

function digits(value: string) {
  return value.replace(/\D/g, "");
}

function maskCpf(value: string) {
  return digits(value).slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function maskCnpj(value: string) {
  return digits(value).slice(0, 14)
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

function maskPhone(value: string) {
  const raw = digits(value);
  const number = (raw.startsWith("55") && raw.length >= 12 ? raw.slice(2) : raw).slice(0, 11);
  if (number.length <= 10) return number.replace(/(\d{2})(\d{0,4})(\d{0,4})/, (_, ddd, first, last) => `(${ddd}${ddd.length === 2 ? ") " : ""}${first}${last ? `-${last}` : ""}`);
  return number.replace(/(\d{2})(\d{0,5})(\d{0,4})/, (_, ddd, first, last) => `(${ddd}) ${first}${last ? `-${last}` : ""}`);
}

function maskDestinationPhone(value: string) {
  const number = digits(value);
  return number.length >= 4 ? `(**) *****-${number.slice(-4)}` : value;
}

const accountTypes = [
  { value: "particular" as const, label: "Particular", description: "Pessoa física", icon: User },
  { value: "empresa" as const, label: "Empresa", description: "Loja ou imobiliária", icon: Building2 },
];

export default function RegisterPage() {
  const socialStatus=useSocialLoginStatus();
  const [socialReturnTo,setSocialReturnTo]=useState("/anunciar");
  useEffect(()=>{setSocialReturnTo(registrationStoreReturn()||"/anunciar");},[]);
  const [accountType, setAccountType] = useState<AccountType>("particular");
  const [taxId, setTaxId] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [verification, setVerification] = useState<VerificationState | null>(null);
  const [code, setCode] = useState("");
  const [resendAfter,setResendAfter]=useState(0);
  const [resendNotice,setResendNotice]=useState("");
  useEffect(()=>{
    const query=new URLSearchParams(location.search);if(query.get("activation")==="whatsapp-required")setError("Confirme o código enviado ao WhatsApp na tela de cadastro. O e-mail não ativa a conta.");
  },[]);
  useEffect(()=>{if(!verification||resendAfter<=0)return;const timer=window.setTimeout(()=>setResendAfter(value=>Math.max(0,value-1)),1000);return()=>window.clearTimeout(timer);},[verification,resendAfter]);
  const documentLabel = accountType === "particular" ? "CPF" : "CNPJ";

  const chooseType = (value: AccountType) => {
    setAccountType(value);
    setTaxId("");
    setError("");
  };

  const updateTaxId = (event: ChangeEvent<HTMLInputElement>) => {
    setTaxId(accountType === "particular" ? maskCpf(event.target.value) : maskCnpj(event.target.value));
  };

  const closeVerification = () => {
    setVerification(null);
    setCode("");
    setResendAfter(0);setResendNotice("");
    setError("");
  };

  const startRegistration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/customer/register/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountType,
        profileImageUrl:DEFAULT_AVATAR,
        taxId,
        email: form.get("email"),
        name: form.get("name"),
        whatsapp,
        password: form.get("password"),
      }),
    }).catch(() => null);
    const result = response ? await response.json().catch(() => ({})) as Record<string, unknown> : {};
    if (!response?.ok) {
      setError(typeof result.error === "string" ? result.error : "Não foi possível iniciar o cadastro.");
      setBusy(false);
      return;
    }
    if(result.verificationRequired!==true||!Array.isArray(result.deliveryChannels)||!result.deliveryChannels.includes("whatsapp")||typeof result.registrationId!=="string"){
      setError("Não foi possível iniciar a confirmação pelo WhatsApp. Tente novamente.");setBusy(false);return;
    }
    setVerification({registrationId:result.registrationId,whatsapp:String(result.whatsapp||whatsapp),welcomeEmailSent:result.welcomeEmailSent===true});
    setResendAfter(60);setResendNotice("");setBusy(false);
  };

  const resendCode=async()=>{
    if(!verification||busy||resendAfter>0)return;setBusy(true);setError("");setResendNotice("");setCode("");
    const response=await fetch("/api/customer/register/resend",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({registrationId:verification.registrationId})}).catch(()=>null);
    const result=response?await response.json().catch(()=>({})):{};setResendAfter(60);
    if(!response?.ok)setError(typeof result.error==="string"?result.error:"Não foi possível reenviar o código. Tente novamente.");
    else setResendNotice("Novo código enviado ao mesmo WhatsApp. Use apenas o código mais recente.");
    setBusy(false);
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!verification) return;
    setBusy(true);
    setError("");
    const response = await fetch("/api/customer/register/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ registrationId: verification.registrationId, code }),
    }).catch(() => null);
    const result = response ? await response.json().catch(() => ({})) as Record<string, unknown> : {};
    if (!response?.ok) {
      setError(typeof result.error === "string" ? result.error : "Não foi possível validar o código.");
      setBusy(false);
      return;
    }
    window.location.assign(registrationStoreReturn() || (typeof result.redirect === "string" ? result.redirect : "/anunciar"));
  };

  return (
    <>
      <AuthShell
        publicRegistration
        eyebrow=""
        title="Crie sua conta grátis"
        subtitle="Confirme seu WhatsApp para ativar a conta e publicar seus anúncios."
        titleId="register-title"
        footer={<p>Já tem uma conta? <a href="/entrar">Entrar</a></p>}
      >
        <form className="bx-auth-form" onSubmit={startRegistration}>
          <fieldset className="bx-segment">
            <legend className="bx-field-label">Tipo de cadastro</legend>
            {accountTypes.map(({ value, label, description, icon: Icon }) => (
              <button key={value} className={accountType === value ? "active" : ""} type="button" onClick={() => chooseType(value)} aria-pressed={accountType === value}>
                <Icon aria-hidden="true" />
                <span><strong>{label}</strong><small>{description}</small></span>
              </button>
            ))}
          </fieldset>
          <AuthField label={accountType === "particular" ? "Nome completo" : "Nome da empresa"}>
            <input name="name" type="text" autoComplete="name" placeholder={accountType === "particular" ? "Seu nome completo" : "Razão social ou nome fantasia"} maxLength={120} required />
          </AuthField>
          <div className="bx-auth-row">
            <AuthField label={documentLabel}>
              <input name="taxId" value={taxId} onChange={updateTaxId} inputMode="numeric" autoComplete="off" placeholder={accountType === "particular" ? "000.000.000-00" : "00.000.000/0000-00"} required />
            </AuthField>
            <AuthField label="WhatsApp">
              <input name="whatsapp" type="tel" value={whatsapp} onChange={(event) => setWhatsapp(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(31) 99999-9999" required />
            </AuthField>
          </div>
          <AuthField label="E-mail">
            <input name="email" type="email" autoComplete="email" placeholder="voce@email.com" required />
          </AuthField>
          <AuthField label="Senha" hint="Mínimo de 8 caracteres, com letras e números.">
            <PasswordInput name="password" autoComplete="new-password" placeholder="Crie uma senha" minLength={8} required />
          </AuthField>
          {!verification && error ? <div className="bx-auth-error" role="alert">{error}</div> : null}
          <SocialLoginChoices status={socialStatus} returnTo={socialReturnTo} disabled={busy||!!verification} mode="register"/>
          <button className="bx-auth-submit" type="submit" disabled={busy}>
            {busy ? <><Loader2 className="bx-spin" aria-hidden="true" />Enviando código…</> : <>Criar conta grátis<ArrowRight aria-hidden="true" /></>}
          </button>
          <p className="bx-auth-legal">Ao criar a conta, você concorda com os termos de uso do Portal Balcão.</p>
        </form>
      </AuthShell>
      {verification ? (
        <div className="bx-modal" role="presentation">
          <section className="bx-modal-card" role="dialog" aria-modal="true" aria-labelledby="verification-title" aria-describedby="verification-description">
            <button className="bx-modal-close" type="button" aria-label="Fechar e corrigir os dados" onClick={closeVerification} disabled={busy}><X aria-hidden="true" /></button>
            <span className="bx-modal-icon" aria-hidden="true"><MessageCircle /></span>
            <h2 id="verification-title">Confirme seu WhatsApp</h2>
            <p id="verification-description">Seu cadastro está pendente. Digite o código de 4 dígitos enviado pelo WhatsApp para ativar a conta.</p>
            <div className="bx-modal-destinations"><strong>WhatsApp {maskDestinationPhone(verification.whatsapp)}</strong></div>
            {verification.welcomeEmailSent&&<p>O e-mail de boas-vindas foi encaminhado, mas não ativa a conta.</p>}
            {resendNotice&&<p role="status">{resendNotice}</p>}
            <form className="bx-auth-form" onSubmit={verifyCode}>
              <label className="bx-field">
                <span className="bx-field-label">Código de ativação</span>
                <input className="bx-code-input" value={code} onChange={(event) => setCode(digits(event.target.value).slice(0, 4))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4}" maxLength={4} placeholder="0000" autoFocus required />
              </label>
              {error ? <div className="bx-auth-error" role="alert">{error}</div> : null}
              <button className="bx-auth-submit" type="submit" disabled={busy || code.length !== 4}>
                {busy ? <><Loader2 className="bx-spin" aria-hidden="true" />Validando…</> : "Ativar minha conta"}
              </button>
            </form>
            <button className="bx-modal-back" type="button" onClick={()=>void resendCode()} disabled={busy||resendAfter>0}>{resendAfter>0?`Reenviar código em ${resendAfter}s`:"Reenviar código pelo WhatsApp"}</button>
            <button className="bx-modal-back" type="button" onClick={closeVerification} disabled={busy}>Corrigir meus dados</button>
          </section>
        </div>
      ) : null}
    </>
  );
}
