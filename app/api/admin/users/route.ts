import { NextResponse } from "next/server";
import { getAdminFromRequest, listAdminAccounts, setCustomerAdminAccess } from "../../../../db/admin-auth";
import { createCustomerFromAdmin, isValidCnpj, isValidCpf, listCustomersForAdmin, onlyDigits, updateCustomerFromAdmin } from "../../../../db/customer-auth";
import { saveVirtualStoreFromAdmin, virtualStorePlans, type StorePlanCode } from "../../../../db/stores";
import { normalizePublicProfile } from "../../../../lib/public-profile";
import { savePublicProfile } from "../../../../db/public-profiles";
import { assertAdvertiserSlugAvailable, ensureAdvertiserSlug, listAdvertiserSlugCandidates, setAdvertiserSlug } from "../../../../db/advertisers";
import { validateImportInput,pendingContactFields,isInternalDocument,internalImportDocument,hasImportEmail } from "../../../../lib/customer-import";
import { sendWelcomeAccountEmail } from "../../../../db/verification-delivery";
import { advertiserMetricsSql, type AdminAdvertiserMetrics } from "../../../../db/admin-advertiser-metrics";
import { adminHistoryActor,recordUserHistoryEvent } from "../../../../db/user-history";

function normalizeInput(value: Record<string, unknown>) {
  const accountType = value.accountType === "empresa" ? "empresa" : "particular";
  const taxId = onlyDigits(String(value.taxId || ""));
  const whatsapp = onlyDigits(String(value.whatsapp || ""));
  const email = String(value.email || "").trim().toLowerCase();
  const name = String(value.name || "").trim();
  const password = String(value.password || "");
  const profileImageUrl = value.profileImageUrl===undefined?undefined:String(value.profileImageUrl || "").trim() || null;
  const isAdmin = value.isAdmin === true;
  if (!name || !email || !email.includes("@")) throw new Error("Informe nome e e-mail válidos.");
  if (accountType === "particular" ? !isValidCpf(taxId) : !isValidCnpj(taxId)) throw new Error(`${accountType === "particular" ? "CPF" : "CNPJ"} inválido.`);
  if (whatsapp.length < 10 || whatsapp.length > 11) throw new Error("Informe um WhatsApp válido com DDD.");
  return { accountType, taxId, whatsapp, email, name, password, profileImageUrl, isAdmin } as const;
}

type CorrectionAccount={id:number;name:string;email:string;whatsapp:string;taxId:string;accountType:string;verifiedAt:string;isAdmin:number|boolean};
function contactPending(customer:CorrectionAccount){
 const row=validateImportInput({...customer,taxId:isInternalDocument(customer.taxId)?"":customer.taxId},isValidCpf,isValidCnpj);
 return pendingContactFields(row);
}
function allowIncompleteCorrection(customer:CorrectionAccount){
 return !customer.isAdmin&&customer.verifiedAt===""&&contactPending(customer).length>0;
}
async function normalizeIncompleteInput(value:Record<string,unknown>,current:CorrectionAccount){
 const row=validateImportInput({name:String(value.name||""),email:String(value.email||""),whatsapp:String(value.whatsapp||""),taxId:String(value.taxId||""),accountType:String(value.accountType||"")},isValidCpf,isValidCnpj);
 if(!hasImportEmail(row))throw new Error("Informe um e-mail válido.");
 const accountType=row.accountType==="empresa"?"empresa":"particular";
 const taxId=row.missing.includes("CPF/CNPJ")||row.invalid.includes("CPF/CNPJ")?(isInternalDocument(current.taxId)?current.taxId:internalImportDocument()):row.taxId;
 const whatsapp=row.missing.includes("WhatsApp")||row.invalid.includes("WhatsApp")?"":row.whatsapp;
 const isAdmin=value.isAdmin===true;
 if(isAdmin&&contactPending({...current,...row,taxId,whatsapp,isAdmin:false}).length)throw new Error("Corrija os dados pendentes antes de liberar acesso administrativo.");
 return {accountType,taxId,whatsapp,email:row.email,name:row.name,password:String(value.password||""),profileImageUrl:value.profileImageUrl===undefined?undefined:String(value.profileImageUrl||"").trim()||null,isAdmin} as const;
}

export async function GET(request: Request) {
  if (!(await getAdminFromRequest(request))) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }
  const [admins, customers, slugCandidates] = await Promise.all([listAdminAccounts(), listCustomersForAdmin(),listAdvertiserSlugCandidates()]);
  const {env}=await import("cloudflare:workers");
  const counts=(await env.DB.prepare("SELECT user_id AS id, SUM(CASE WHEN json_valid(attributes_json) AND COALESCE(json_extract(attributes_json,'$.videoUrl'),'')<>'' THEN 1 ELSE 0 END) AS videos, SUM(CASE WHEN json_valid(attributes_json) AND COALESCE(json_extract(attributes_json,'$.videoUrl'),'')<>'' THEN 0 ELSE 1 END) AS listings FROM portal_listings GROUP BY user_id").all<{id:number;videos:number;listings:number}>()).results;
  const banners=(await env.DB.prepare("SELECT json_extract(payload,'$.userId') AS id,COUNT(*) AS total FROM portal_banners_pro WHERE deleted_at IS NULL GROUP BY json_extract(payload,'$.userId')").all<{id:number;total:number}>()).results;
  const now = new Date().toISOString();
  const metrics = new Map((await env.DB.prepare(advertiserMetricsSql).bind(now,now,now).all<AdminAdvertiserMetrics>()).results.map(row=>[row.id,row]));
  const contentById=new Map(counts.map(row=>[row.id,row])),bannersById=new Map(banners.map(row=>[Number(row.id),row.total]));
  const customerEmails = new Set(customers.map((customer) => customer.email.toLowerCase()));
  return NextResponse.json({
    users: [
      ...admins.filter((admin) => !customerEmails.has(admin.email.toLowerCase())).map((admin) => ({
        id: `admin-${admin.id}`,
        name: admin.email === "admin@balcao.com.br"
          ? "Administrador Balcão"
          : admin.email === (process.env.BOOTSTRAP_ADMIN_EMAIL||"").trim().toLowerCase()
            ? "Administrador"
            : admin.email.split("@")[0],
        email: admin.email,
        role: "Administrador",
        status: admin.status === "active" ? "Ativo" : "Pendente",
        systemAdmin: true,
        createdAt: admin.createdAt,
      })),
      ...customers.map((customer) => ({
        id: `customer-${customer.id}`,
        name: customer.name,
        email: customer.email,
        role: customer.isAdmin ? "Administrador" : "Anunciante",
        status: customer.status === "active" ? "Ativo" : customer.status === "blocked" ? "Bloqueado" : "Pendente",
        accountType: customer.accountType,
        planName: customer.planName,
        planCode: metrics.get(customer.id)?.planCode,
        adLimit: customer.adLimit,
        activeAds: (metrics.get(customer.id)?.regularActiveAds||0)+(metrics.get(customer.id)?.storeActiveAds||0),
        outstandingInvoices: metrics.get(customer.id)?.outstandingInvoices||0,
        outstandingAmountCents: metrics.get(customer.id)?.outstandingAmountCents||0,
        contentCounts:{listings:contentById.get(customer.id)?.listings||0,videos:contentById.get(customer.id)?.videos||0,banners:bannersById.get(customer.id)||0},
        createdAt: customer.createdAt,
        taxId: isInternalDocument(customer.taxId)?"":customer.taxId,
        pendingFields: customer.isAdmin||customer.verifiedAt!==""?[]:contactPending(customer),
        allowIncompleteEdit: allowIncompleteCorrection(customer),
        whatsapp: customer.whatsapp,
        profileImageUrl: customer.profileImageUrl,
        publicSlug: slugCandidates.get(customer.id)||customer.publicSlug,
        isAdmin: customer.isAdmin,
      })),
    ],
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const admin=await getAdminFromRequest(request);
  if (!admin) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const input = normalizeInput(body);
    const requestedSlug=typeof body.publicSlug==="string"&&body.publicSlug.trim()?await assertAdvertiserSlugAvailable(body.publicSlug):null;
    if (input.password.length < 8) return NextResponse.json({ error: "A senha deve ter no mínimo 8 caracteres." }, { status: 400 });
    const storePlan = body.storePlan ? String(body.storePlan) as StorePlanCode : null;
    if (storePlan && !Object.hasOwn(virtualStorePlans,storePlan)) return NextResponse.json({error:"Plano de loja inválido."},{status:400});
    const publicProfile=body.publicProfile && typeof body.publicProfile==="object"?normalizePublicProfile(body.publicProfile as Record<string,unknown>):null;
    const created = await createCustomerFromAdmin({ ...input, password: input.password });
    const warnings:string[]=[];
    // Record the account creation, which has already succeeded, independently of optional follow-up steps.
    await recordUserHistoryEvent({userId:created.id,type:"account_admin_created",detail:"Conta cadastrada pelo administrador.",actor:adminHistoryActor(admin)}).catch(()=>warnings.push("Conta criada, mas não foi possível registrar a ação no histórico."));
    await setCustomerAdminAccess({ email: created.email, passwordSalt: created.salt, passwordHash: created.passwordHash, enabled: input.isAdmin });
    const autoSlug=await ensureAdvertiserSlug(created.id);
    if(requestedSlug&&requestedSlug!==autoSlug){try{await setAdvertiserSlug(created.id,requestedSlug);}catch{warnings.push("Conta criada, mas o endereço escolhido está ocupado; foi gerado um endereço exclusivo automaticamente.");}}
    if (publicProfile && Object.entries(publicProfile).some(([key,value])=>key!=="visible" && typeof value==="string"&&value.trim())) {try{await savePublicProfile(created.id,publicProfile,"admin:"+admin.id);}catch{warnings.push("Conta criada, mas o perfil público precisa ser salvo na ficha.");}}
    if (storePlan) {
      const start=new Date(),end=new Date(start.getTime()+30*86400000);
      try {await saveVirtualStoreFromAdmin({userId:created.id,email:created.email,planCode:storePlan,adLimit:virtualStorePlans[storePlan].adLimit,planStartedAt:start.toISOString(),planEndsAt:end.toISOString(),active:true});} catch {warnings.push("Conta criada, mas a loja precisa ser configurada em Lojas virtuais.");}
    }
    const welcomeEmailSent = body.sendWelcomeEmail === true
      ? await sendWelcomeAccountEmail({ email: created.email, name: input.name }).catch(() => false)
      : false;
    return NextResponse.json({ ok: true, id: created.id, welcomeEmailSent, warning:warnings.join(" ") });
  } catch (error) {
    const message = error instanceof Error && /UNIQUE|constraint/i.test(error.message) ? "CPF/CNPJ ou e-mail já cadastrado." : error instanceof Error ? error.message : "Não foi possível cadastrar o usuário.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PUT(request: Request) {
  const admin=await getAdminFromRequest(request);
  if (!admin) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Usuário inválido." }, { status: 400 });
    const {env}=await import("cloudflare:workers");
    const current=await env.DB.prepare("SELECT id,name,email,whatsapp,tax_id AS taxId,account_type AS accountType,verified_at AS verifiedAt,is_admin AS isAdmin FROM portal_users WHERE id=?").bind(id).first<CorrectionAccount>();
    if(!current)return NextResponse.json({error:"Usuário não localizado."},{status:404});
    const input = allowIncompleteCorrection(current)?await normalizeIncompleteInput(body,current):normalizeInput(body);
    const currentSlug=await ensureAdvertiserSlug(id);
    const requestedSlug=typeof body.publicSlug==="string"&&body.publicSlug.trim()?await assertAdvertiserSlugAvailable(body.publicSlug,id):currentSlug;
    if (input.password && input.password.length < 8) return NextResponse.json({ error: "A nova senha deve ter no mínimo 8 caracteres." }, { status: 400 });
    const updated = await updateCustomerFromAdmin(id, input);
    if (!updated) return NextResponse.json({ error: "Usuário não localizado." }, { status: 404 });
    const warning=await recordUserHistoryEvent({userId:id,type:"account_admin_updated",detail:"Dados cadastrais salvos pelo administrador.",actor:adminHistoryActor(admin)}).then(()=>undefined).catch(()=>"Dados salvos, mas não foi possível registrar a ação no histórico.");
    if(requestedSlug&&requestedSlug!==currentSlug)await setAdvertiserSlug(id,requestedSlug);
    await setCustomerAdminAccess({ oldEmail: updated.oldEmail, email: updated.email, passwordSalt: updated.salt, passwordHash: updated.passwordHash, enabled: input.isAdmin });
    return NextResponse.json({ ok: true,...(warning?{warning}:{}) });
  } catch (error) {
    const message = error instanceof Error && /UNIQUE|constraint/i.test(error.message) ? "CPF/CNPJ ou e-mail já cadastrado." : error instanceof Error ? error.message : "Não foi possível editar o usuário.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const admin=await getAdminFromRequest(request);
  if(!admin)return NextResponse.json({error:"Não autorizado."},{status:401});
  const body=await request.json().catch(()=>({}));
  const id=Number(body.id);
  if(!Number.isSafeInteger(id)||id<=0||!["active","blocked"].includes(body.status))return NextResponse.json({error:"Situação inválida."},{status:400});
  const {env}=await import("cloudflare:workers");
  const user=await env.DB.prepare("SELECT id,email,is_admin AS isAdmin,status FROM portal_users WHERE id=?").bind(id).first<{id:number;email:string;isAdmin:number;status:string}>();
  if(!user)return NextResponse.json({error:"Usuário não localizado."},{status:404});
  const staff=await env.DB.prepare("SELECT id FROM portal_admins WHERE lower(email)=lower(?) LIMIT 1").bind(user.email).first();
  if(staff||user.isAdmin||/^(importacao@|admin@balcao\.com\.br$)/i.test(user.email))return NextResponse.json({error:"Conta administrativa ou técnica protegida."},{status:403});
  if(body.status==="active"&&user.status!=="blocked")return NextResponse.json({error:"Apenas contas bloqueadas podem ser reativadas aqui."},{status:400});
  await env.DB.batch([env.DB.prepare("UPDATE portal_users SET status=?,updated_at=? WHERE id=?").bind(body.status,new Date().toISOString(),id),env.DB.prepare("DELETE FROM portal_customer_sessions WHERE user_id=?").bind(id)]);
  const warning=user.status===body.status?undefined:await recordUserHistoryEvent({userId:id,type:"account_status_changed",detail:body.status==="blocked"?"Conta bloqueada pelo administrador.":"Conta reativada pelo administrador.",actor:adminHistoryActor(admin)}).then(()=>undefined).catch(()=>"Situação salva, mas não foi possível registrar a ação no histórico.");
  return NextResponse.json({ok:true,status:body.status==="blocked"?"Bloqueado":"Ativo",...(warning?{warning}:{})});
}
export const dynamic = "force-dynamic";
