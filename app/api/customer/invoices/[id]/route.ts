import { getCustomerBySessionToken, readCustomerCookie } from "../../../../../db/customer-auth";
import { getUserInvoice } from "../../../../../db/invoices";

import { invoicePdfResponse } from "../../../../../lib/invoice-pdf";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const customer = await getCustomerBySessionToken(readCustomerCookie(request));
  if (!customer) return new Response("Sessão expirada", { status: 401 });
  const { id } = await params;
  const invoice = await getUserInvoice(id, customer.id);
  if (!invoice) return new Response("Fatura não encontrada", { status: 404 });
  return invoicePdfResponse(invoice,customer);
}
