'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { CreditCard, QrCode, ShieldCheck, ArrowLeft, Store } from 'lucide-react';
import { encryptMercadoPagoCard, MercadoPagoCardFields } from '../../mercadopago-card';
import './store-checkout.css';

type Plan = { code: string; name: string; priceCents: number; adLimit: number };
type Payment = { method?: string; amountCents?:number; qrCodeText?:string; qrCodeImage?:string; expiresAt?:string; paid?:boolean; paymentStatus?:string };
type Response = { ok?:boolean; error?:string; message?:string; requestId?:string; id?:string; status?:string; method?:string|null; payment?:Payment; planCode?:string; requestedPlanCode?:string; planCurrent?:boolean };
type StoreResponse = { store?:{ planCode:string; name:string }; planCurrent?:boolean; pendingRequest?:Response; paymentConfig?:{ enabled:boolean; configured:boolean; pixEnabled:boolean; cardEnabled:boolean } };
const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const statusText=(status?:string)=>({pending:'Pagamento pendente. A ativação depende da confirmação do Mercado Pago.',paid:'Pagamento confirmado. Confira a vigência da sua loja no painel.',declined:'Pagamento não aprovado. Você pode tentar novamente.',expired:'A cobrança expirou. Gere uma nova cobrança.',failed:'Não foi possível concluir a cobrança.'}[status||'']||'');
export function StoreCheckout({plan,customerName}:{plan:Plan;customerName:string}) {
  const [config,setConfig]=useState<StoreResponse|null>(null);
  const [loadError,setLoadError]=useState('');
  const [selected,setSelected]=useState<'pix'|'card'>('pix');
  const [result,setResult]=useState<Response|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [checkBusy,setCheckBusy]=useState(false);
  const [copied,setCopied]=useState(false);
  const free=plan.priceCents===0;
  const requestId=result?.requestId||result?.id;
  async function load(){
    try{
      const response=await fetch('/api/customer/store',{cache:'no-store'});
      if(!response.ok)throw new Error(response.status===401?'Sessão expirada. Entre novamente.':'Não foi possível consultar os planos.');
      const data=await response.json() as StoreResponse;setConfig(data);setLoadError('');
      if(!data.paymentConfig?.pixEnabled&&data.paymentConfig?.cardEnabled)setSelected('card');
      if(data.pendingRequest && (data.pendingRequest.planCode||data.pendingRequest.requestedPlanCode)===plan.code)setResult(data.pendingRequest);
    }catch(error){setLoadError(error instanceof Error?error.message:'Não foi possível carregar o pagamento.');}
  }
  useEffect(()=>{void load()},[plan.code]);
  async function verify(id:string){
    setCheckBusy(true);
    try{
      const response=await fetch(`/api/customer/store/payment-status?requestId=${encodeURIComponent(id)}`,{cache:'no-store'});
      const data=await response.json() as Response;
      if(!response.ok)throw new Error(data.error||'Não foi possível consultar o pagamento.');
      setResult(current=>({...current,...data,requestId:id,payment:{...current?.payment,...data.payment}}));setMessage('');
    }catch(error){setMessage(error instanceof Error?error.message:'Não foi possível consultar o pagamento.');}
    finally{setCheckBusy(false);}
  }
  useEffect(()=>{if(!requestId||result?.status!=='pending'||!(result.method||result.payment?.method))return; void verify(requestId); const interval=window.setInterval(()=>{if(document.visibilityState==='visible')void verify(requestId)},15000);return()=>window.clearInterval(interval)},[requestId,result?.status,result?.method,result?.payment?.method]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy||!config)return;setBusy(true);setMessage('');setCopied(false);
    const form=event.currentTarget;
    try{
      const payload=free?{}:selected==='card'?await encryptMercadoPagoCard(new FormData(form)):{};
      const response=await fetch('/api/customer/store',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'subscribe',planCode:plan.code,...(!free?{method:selected,...payload,cardInstallments:1}:{})})});
      const data=await response.json() as Response;
      if(!response.ok){if(data.status==='pending')void load();throw new Error(data.error||'Não foi possível contratar a loja.');}
      setResult(data);setMessage(data.message||'');
      if(selected==='card')form.reset();
      if(free&&data.ok&&data.planCurrent!==false)window.location.assign('/lojista');
    }catch(error){setMessage(error instanceof Error?error.message:'Não foi possível concluir a contratação.');}
    finally{setBusy(false);}
  }
  const paymentReady=Boolean(config?.paymentConfig?.enabled&&(config.paymentConfig.pixEnabled||config.paymentConfig.cardEnabled));
  const pending=result?.status==='pending'&&Boolean(result.method||result.payment?.method); const paid=result?.status==='paid';
  return <section className="shop-checkout"><a className="shop-checkout-back" href="/lojas-virtuais"><ArrowLeft size={16}/> Voltar aos planos</a><header><Store aria-hidden="true"/><div><span>Contratação mensal</span><h1>{plan.name}</h1><p>Olá, {customerName}. Confirme seu plano para configurar sua vitrine.</p></div></header><div className="shop-checkout-grid"><form className="shop-checkout-card" onSubmit={submit}><h2>{free?'Ativar loja gratuita':'Forma de pagamento'}</h2>{loadError?<div role="alert"><p>{loadError}</p><button type="button" className="secondary-button" onClick={()=>void load()}>Tentar novamente</button></div>:!config?<p role="status">Carregando disponibilidade…</p>:null}{free?<p>Sem mensalidade. Você poderá cadastrar até 50 anúncios.</p>:<><p>O plano é mensal. A loja paga será liberada apenas após a confirmação do pagamento e ficará inativa ao fim da vigência se não for renovada.</p>{config&&!paymentReady?<div className="shop-payment-note" role="status">O pagamento está indisponível no momento. Aguarde a ativação do Mercado Pago pelo administrador.</div>:null}{paymentReady&&!pending&&!paid?<><div className="shop-payment-options">{config?.paymentConfig?.pixEnabled?<label><input type="radio" name="method" checked={selected==='pix'} onChange={()=>setSelected('pix')}/><QrCode/> Pix</label>:null}{config?.paymentConfig?.cardEnabled?<label><input type="radio" name="method" checked={selected==='card'} onChange={()=>setSelected('card')}/><CreditCard/> Cartão</label>:null}</div>{selected==='card'?<div className="shop-card-fields"><MercadoPagoCardFields/><small>A mensalidade é paga em uma única parcela. Os dados do cartão são tokenizados pelo Mercado Pago.</small></div>:<p>Gere o QR Code e pague pelo aplicativo do seu banco.</p>}</>:null}</>}
  {result?<div className="shop-payment-note" role="status"><h3>{result.status==='pending'&&!pending?'Solicitação registrada. Escolha a forma de pagamento.':statusText(result.status)||'Solicitação registrada.'}</h3>{requestId?<small>Referência: {requestId}</small>:null}{pending&&result.payment?.qrCodeImage?<img className="shop-pix-qr" src={result.payment.qrCodeImage} alt="QR Code Pix"/>:null}{pending&&result.payment?.qrCodeText?<><label>Pix Copia e Cola<textarea readOnly value={result.payment.qrCodeText}/></label><button type="button" className="secondary-button" onClick={async()=>{try{await navigator.clipboard.writeText(result.payment!.qrCodeText!);setCopied(true)}catch{setMessage('Selecione e copie o código manualmente.')}}}>{copied?'Copiado!':'Copiar código Pix'}</button></>:null}{pending&&requestId?<button className="secondary-button" type="button" disabled={checkBusy} onClick={()=>void verify(requestId)}>{checkBusy?'Consultando…':'Consultar pagamento'}</button>:null}{paid?<a className="primary-button" href="/lojista">Ir ao painel lojista</a>:null}</div>:null}
  {message?<p role="status" className="shop-payment-message">{message}</p>:null}{!pending&&!paid?<button className="primary-button" disabled={busy||!config||(!free&&!paymentReady)} type="submit">{busy?'Processando…':free?'Ativar loja essencial':selected==='pix'?`Gerar Pix de ${money(plan.priceCents)}`:`Pagar ${money(plan.priceCents)} com cartão`}</button>:null}<p className="shop-secure"><ShieldCheck size={18}/> Pagamento processado pelo Mercado Pago. Sem ativação indevida.</p></form><aside className="shop-checkout-card shop-checkout-summary"><h2>Seu plano</h2><strong>{plan.name}</strong><span className="shop-plan-money">{free?'Grátis':money(plan.priceCents)}{!free?<small>/mês</small>:null}</span><ul><li>{plan.adLimit>=999999?'Anúncios ilimitados':`${plan.adLimit} anúncios`}</li><li>Perfil e catálogo próprio</li><li>Gerenciador de loja e métricas</li><li>Contato direto com clientes</li></ul><a href="/lojista">Já tenho loja: abrir meu painel</a></aside></div></section>;
}
