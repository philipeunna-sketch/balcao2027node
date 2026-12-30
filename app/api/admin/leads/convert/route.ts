import { DEFAULT_AVATAR } from "../../../../../lib/avatar-defaults";
import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../../db/admin-auth";
import { ensureCustomerTables, isValidCpf, isValidCnpj } from "../../../../../db/customer-auth";
import { ensureLeadsSchema } from "../../../../../db/leads";

export const dynamic = "force-dynamic";
const response = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

type Lead = { id: string; name: string; email: string; whatsapp: string; customerId: number | null };
type Account = { id: number; email: string; taxId: string; accountType: string; status: string; isAdmin: number };

const accountColumns = "id,email,tax_id AS taxId,account_type AS accountType,status,is_admin AS isAdmin";
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

async function credentials(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  if (!password) return { salt: encode(salt), hash: encode(crypto.getRandomValues(new Uint8Array(32))) };
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100_000 }, key, 256);
  return { salt: encode(salt), hash: encode(new Uint8Array(bits)) };
}

export async function POST(request: Request) {
  const admin = await getAdminFromRequest(request);
  if (!admin) return response({ error: "Não autorizado." }, 401);
  try {
    const body = await request.json() as Record<string, unknown>;
    const leadId = typeof body.leadId === "string" ? body.leadId.trim() : "";
    if (!leadId || leadId.length > 200) return response({ error: "Lead inválido." }, 400);

    await ensureCustomerTables();
    await ensureLeadsSchema();
    const { env } = await import("cloudflare:workers");
    const db = env.DB;
    const lead = await db.prepare("SELECT id,name,email,whatsapp,customer_id AS customerId FROM portal_leads WHERE id=?").bind(leadId).first<Lead>();
    if (!lead) return response({ error: "Lead não localizado." }, 404);

    // The conversion is durable and repeated requests cannot create a new account.
    if (lead.customerId != null) {
      const linked = await db.prepare(`SELECT ${accountColumns} FROM portal_users WHERE id=?`).bind(lead.customerId).first<Account>();
      if (!linked || linked.isAdmin) return response({ error: "O lead possui um vínculo que precisa de revisão administrativa." }, 409);
      return response({ ok: true, customerId: linked.id, existing: true, blocked: linked.status !== "active", alreadyConverted: true });
    }

    const get = (key: string, fallback = "") => typeof body[key] === "string" ? body[key] as string : fallback;
    const name = get("name", lead.name).trim();
    const email = get("email", lead.email).trim().toLowerCase();
    let whatsapp = get("whatsapp", lead.whatsapp).replace(/\D/g, "");
    if (whatsapp.startsWith("55") && (whatsapp.length === 12 || whatsapp.length === 13)) whatsapp = whatsapp.slice(2);
    const taxId = get("taxId").replace(/\D/g, "");
    const accountType = get("accountType");
    const password = get("password");
    if (!name || name.length > 120) return response({ error: "Informe o nome (até 120 caracteres)." }, 400);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response({ error: "Informe um e-mail válido." }, 400);
    if (!/^[1-9]\d{9,10}$/.test(whatsapp)) return response({ error: "Informe o WhatsApp válido com DDD." }, 400);
    if (!["particular", "empresa"].includes(accountType)) return response({ error: "Selecione o tipo de pessoa." }, 400);
    if (!(accountType === "empresa" ? isValidCnpj(taxId) : isValidCpf(taxId))) return response({ error: accountType === "empresa" ? "Informe um CNPJ válido." : "Informe um CPF válido." }, 400);
    if (password && (password.length < 8 || password.length > 256)) return response({ error: "A senha deve ter entre 8 e 256 caracteres, ou ficar em branco." }, 400);

    // An address/CPF collision by itself does not establish identity. Never edit an existing customer.
    if (await db.prepare("SELECT id FROM portal_admins WHERE lower(email)=? LIMIT 1").bind(email).first()) {
      return response({ error: "O e-mail está reservado a uma conta administrativa. Não é possível converter." }, 409);
    }
    const matches = (await db.prepare(`SELECT ${accountColumns} FROM portal_users WHERE lower(email)=? OR tax_id=?`).bind(email, taxId).all<Account>()).results;
    const existing = matches.length === 1 && matches[0].email.toLowerCase() === email && matches[0].taxId === taxId && matches[0].accountType === accountType && !matches[0].isAdmin ? matches[0] : null;
    if (matches.length && !existing) return response({ error: "E-mail ou CPF/CNPJ já cadastrado, mas os dados não correspondem à mesma conta de anunciante. Revise os dados antes de converter." }, 409);

    const secret = await credentials(existing ? "" : password);
    const now = new Date().toISOString();
    const accountStatus = password ? "active" : "blocked";
    const actor = admin.email || String(admin.id);
    const eventId = `lead-conversion:${leadId}`;
    // A D1 batch is a transaction. Every statement checks the live relationship/identity,
    // so a concurrent conversion cannot create an orphan or link to a mismatched account.
    const result = await db.batch([
      db.prepare(`INSERT OR IGNORE INTO portal_users
        (account_type,tax_id,email,name,whatsapp,password_salt,password_hash,status,plan_code,plan_name,ad_limit,active_ads,verified_at,created_at,updated_at,is_admin,profile_image_url)
        SELECT ?,?,?,?,?,?,?,?,'free-10','Plano Gratuito',10,0,?,?,?,0,?
        WHERE ?=1
          AND EXISTS(SELECT 1 FROM portal_leads WHERE id=? AND customer_id IS NULL)
          AND NOT EXISTS(SELECT 1 FROM portal_users WHERE lower(email)=? OR tax_id=?)
          AND NOT EXISTS(SELECT 1 FROM portal_admins WHERE lower(email)=?)`)
        .bind(accountType,taxId,email,name,whatsapp,secret.salt,secret.hash,accountStatus,password ? now : "",now,now,DEFAULT_AVATAR,existing ? 0 : 1,leadId,email,taxId,email),
      db.prepare(`UPDATE portal_leads SET
        customer_id=(SELECT id FROM portal_users WHERE lower(email)=? AND tax_id=? AND account_type=? AND is_admin=0),
        status='convertido',email=CASE WHEN trim(email)='' THEN ? ELSE email END,
        whatsapp=CASE WHEN trim(whatsapp)='' THEN ? ELSE whatsapp END,updated_at=?
        WHERE id=? AND customer_id IS NULL
          AND (SELECT count(*) FROM portal_users WHERE lower(email)=? OR tax_id=?)=1
          AND EXISTS(SELECT 1 FROM portal_users WHERE lower(email)=? AND tax_id=? AND account_type=? AND is_admin=0)
          AND NOT EXISTS(SELECT 1 FROM portal_admins WHERE lower(email)=?)`)
        .bind(email,taxId,accountType,email,whatsapp,now,leadId,email,taxId,email,taxId,accountType,email),
      db.prepare(`INSERT OR IGNORE INTO portal_lead_events(id,lead_id,event_type,detail,actor,created_at)
        SELECT ?,l.id,'convertido','Lead convertido em anunciante #' || u.id,?,?
        FROM portal_leads l JOIN portal_users u ON u.id=l.customer_id
        WHERE l.id=? AND l.status='convertido' AND lower(u.email)=? AND u.tax_id=? AND u.account_type=? AND u.is_admin=0
          AND NOT EXISTS(SELECT 1 FROM portal_admins WHERE lower(email)=?)`)
        .bind(eventId,actor,now,leadId,email,taxId,accountType,email),
      db.prepare(`SELECT u.id,u.email,u.tax_id AS taxId,u.account_type AS accountType,u.status,u.is_admin AS isAdmin
        FROM portal_leads l JOIN portal_users u ON u.id=l.customer_id WHERE l.id=?`).bind(leadId),
    ]);
    const linked = result[3].results[0] as Account | undefined;
    if (!linked || linked.email?.toLowerCase() !== email || linked.taxId !== taxId || linked.accountType !== accountType || linked.isAdmin) {
      return response({ error: "Não foi possível concluir: houve uma alteração concorrente ou um cadastro duplicado. Recarregue o lead e confira os dados." }, 409);
    }
    return response({ ok: true, customerId: linked.id, existing: result[0].meta.changes === 0, blocked: linked.status !== "active", alreadyConverted: result[1].meta.changes === 0 });
  } catch {
    return response({ error: "Não foi possível converter o lead. Nenhum dado de acesso será exibido." }, 500);
  }
}
