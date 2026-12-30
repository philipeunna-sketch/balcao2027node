import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountShell } from "../../account-shell";
import { getCustomerTickets } from "../../../db/customer-account";
import { CUSTOMER_SESSION_COOKIE, getCustomerBySessionToken } from "../../../db/customer-auth";
import { listUserListings } from "../../../db/listings";
import { listUserPayments } from "../../../db/payments";
import { getOwnerContactAnalytics, getUnreadChatCount } from "../../../db/contact-chat";
import { listUserInvoices } from "../../../db/invoices";
import { getVirtualStoreByUser } from "../../../db/stores";

export const dynamic = "force-dynamic";

const sections = ["anuncios", "videos", "importador-ia", "mensagens", "favoritos", "planos", "loja", "ao-vivo", "pagamentos", "faturas", "relatorios", "configuracoes", "avaliacoes", "cupons", "ajuda"] as const;

export default async function CustomerAccountSection({ params,searchParams }: { params: Promise<{ section: string }>;searchParams?:Promise<{plano?:string}> }) {
  const { section } = await params;
  if(section==="loja"){const plan=(await searchParams)?.plano;redirect(plan&&["store-free","store-pro","store-unlimited"].includes(plan)?`/lojista/contratar/${plan}`:"/lojista");}
  if (!sections.includes(section as (typeof sections)[number])) notFound();
  const cookieStore = await cookies();
  const customer = await getCustomerBySessionToken(cookieStore.get(CUSTOMER_SESSION_COOKIE)?.value);
  if (!customer) redirect("/entrar");
  const [tickets, listings, payments, invoices, contactAnalytics, unreadMessages, store] = await Promise.all([section === "ajuda" ? getCustomerTickets(customer.id) : [], listUserListings(customer.id), listUserPayments(customer.id), listUserInvoices(customer.id), getOwnerContactAnalytics(customer.id), getUnreadChatCount(customer.id), getVirtualStoreByUser(customer.id)]);
  if (section === "ao-vivo" && !store?.planCurrent) redirect("/lojista");
  return <AccountShell customer={customer} section={section as (typeof sections)[number]} tickets={tickets} listings={listings} payments={payments} invoices={invoices} contactAnalytics={contactAnalytics} unreadMessages={unreadMessages} liveEnabled={Boolean(store?.planCurrent)} />;
}
