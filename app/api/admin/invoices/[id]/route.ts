import {getAdminFromRequest} from "../../../../../db/admin-auth";
import {getUserInvoice} from "../../../../../db/invoices";
import {invoicePdfResponse} from "../../../../../lib/invoice-pdf";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 if(!await getAdminFromRequest(request))return new Response("Não autorizado.",{status:401});
 const userId=Number(new URL(request.url).searchParams.get("userId"));
 if(!Number.isSafeInteger(userId)||userId<=0)return new Response("Informe o cliente.",{status:400});
 const {id}=await params;const invoice=await getUserInvoice(id,userId);
 if(!invoice)return new Response("Fatura não encontrada.",{status:404});
 const {env}=await import("cloudflare:workers");
 const user=await env.DB.prepare("SELECT name,tax_id AS taxId,email,whatsapp FROM portal_users WHERE id=?").bind(userId).first<{name:string;taxId:string;email:string;whatsapp:string}>();
 if(!user)return new Response("Cliente não encontrado.",{status:404});
 return invoicePdfResponse(invoice,user);
}
