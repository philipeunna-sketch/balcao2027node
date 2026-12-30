import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { ensureLeadsSchema } from "../../../../db/leads";
export const dynamic="force-dynamic";
const statuses=["novo","contatado","negociacao","convertido","perdido"] as const;
const columns="id,name,email,whatsapp,notes,status,created_at AS createdAt,updated_at AS updatedAt,created_by AS createdBy,customer_id AS customerId";
const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(request:Request){if(!await getAdminFromRequest(request))return response({error:"Não autorizado."},401);const db=await ensureLeadsSchema();const id=new URL(request.url).searchParams.get("id");if(id){const lead=await db.prepare(`SELECT ${columns} FROM portal_leads WHERE id=?`).bind(id).first();if(!lead)return response({error:"Lead não localizado."},404);const events=(await db.prepare("SELECT id,event_type AS eventType,detail,actor,created_at AS createdAt FROM portal_lead_events WHERE lead_id=? ORDER BY created_at DESC,id DESC LIMIT 250").bind(id).all()).results;return response({lead,events});}return response({leads:(await db.prepare(`SELECT ${columns} FROM portal_leads ORDER BY updated_at DESC`).all()).results});}
export async function POST(request:Request){
 const admin=await getAdminFromRequest(request);if(!admin)return response({error:"Não autorizado."},401);
 try{
 const b=await request.json(),db=await ensureLeadsSchema(),now=new Date().toISOString(),actor=admin.email||"Administrador";
 const event=(leadId:string,type:string,detail:string)=>db.prepare("INSERT INTO portal_lead_events (id,lead_id,event_type,detail,actor,created_at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),leadId,type,detail,actor,now);
 if(b.action==="note"){
  const id=String(b.id||""),note=String(b.note||"").trim().slice(0,4000);if(!note)return response({error:"Escreva uma observação."},400);
  if(!await db.prepare("SELECT id FROM portal_leads WHERE id=?").bind(id).first())return response({error:"Lead não localizado."},404);
  await db.batch([event(id,"note",note),db.prepare("UPDATE portal_leads SET updated_at=? WHERE id=?").bind(now,id)]);return response({ok:true});
 }
 const name=String(b.name||"").trim().slice(0,200),email=String(b.email||"").trim().toLowerCase().slice(0,254),whatsapp=String(b.whatsapp||"").replace(/\D/g,"").slice(0,15),notes=String(b.notes||"").trim().slice(0,10000),status=String(b.status||"novo");
 if(!name||(!email&&!whatsapp))return response({error:"Informe nome e pelo menos um contato."},400);if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return response({error:"E-mail inválido."},400);if(whatsapp&&!(/^[0-9]{10,11}$/.test(whatsapp)||/^55[0-9]{10,11}$/.test(whatsapp)))return response({error:"WhatsApp inválido."},400);if(!statuses.includes(status as typeof statuses[number]))return response({error:"Situação inválida."},400);
 if(b.id){const id=String(b.id),previous=await db.prepare("SELECT status,notes,customer_id AS customerId FROM portal_leads WHERE id=?").bind(id).first<{status:string;notes:string;customerId:number|null}>();if(!previous)return response({error:"Lead não localizado."},404);
 const effective=previous.customerId?"convertido":status;
 const statements=[db.prepare("UPDATE portal_leads SET name=?,email=?,whatsapp=?,notes=?,status=?,updated_at=? WHERE id=?").bind(name,email,whatsapp,notes,effective,now,id),event(id,"updated","Dados do lead atualizados.")];
 if(previous.status!==effective)statements.push(event(id,"status",previous.status+" → "+effective));if(previous.notes!==notes&&notes)statements.push(event(id,"note",notes));await db.batch(statements);return response({ok:true});}
 const id=crypto.randomUUID();const statements=[db.prepare("INSERT INTO portal_leads(id,name,email,whatsapp,notes,status,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,name,email,whatsapp,notes,status,now,now,actor),event(id,"created","Lead cadastrado.")];if(notes)statements.push(event(id,"note",notes));await db.batch(statements);return response({ok:true,id},201);
 }catch{return response({error:"Não foi possível salvar o lead."},400);}
}
