import { listingPath } from '../lib/listing-url';
import { SITE_URL } from '../lib/site-url';
import { sendTransactionalEvents, type EmailEvent } from './transactional-email';

type ListingEmailRow = {
  id: string; slug: string | null; title: string; category: string; price: number | null;
  status: string; publication: string; payment: string | null;
  name: string; email: string; phone: string;
};

const snapshotSql = `SELECT l.id, l.slug, l.title, l.category, l.price_cents AS price, l.status,
  l.publication_type AS publication, l.payment_status AS payment, u.name, u.email, u.whatsapp AS phone
  FROM portal_listings l JOIN portal_users u ON u.id = l.user_id`;

function highlighted(row: ListingEmailRow | undefined) {
  return row?.status === 'active' && row.payment === 'paid' && ['featured', 'super_featured'].includes(row.publication);
}

function finished(row: ListingEmailRow | undefined) {
  return row?.status === 'closed' || row?.status === 'expired';
}

export function listingEmailEvents(before?: ListingEmailRow, after?: ListingEmailRow): EmailEvent[] {
  const row = after ?? before;
  if (!row?.email) return [];
  const codes = [];
  if (!after) codes.push('anuncio_excluido');
  if (after?.status === 'active' && before?.status !== 'active') codes.push('anuncio_publicado');
  if (finished(after) && !finished(before)) codes.push('anuncio_finalizado');
  if (highlighted(after) && !highlighted(before)) codes.push('destaque_ativado');
  const accountUrl = SITE_URL + '/minha-conta/anuncios';
  const values = {
    'cliente.nome': row.name, 'cliente.email': row.email, 'cliente.telefone': row.phone || '',
    'anuncio.id': row.id, 'anuncio.titulo': row.title, 'anuncio.categoria': row.category,
    'anuncio.valor': row.price == null ? 'A combinar' : (row.price / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
    'anuncio.status': !after ? 'Excluído' : finished(after) ? 'Finalizado' : 'Publicado',
    'anuncio.url': after?.status === 'active' && row.slug ? SITE_URL + listingPath(row.slug) : accountUrl,
  };
  return codes.map(code => ({ code, to: row.email, values }));
}

async function deliver(events: EmailEvent[]) {
  if (!events.length) return;
  try {
    await sendTransactionalEvents(events);
  } catch {
    console.error('Falha no envio de notificação de anúncio.');
  }
}

// Read both states in the same transaction as the change. Repeated edits and
// concurrent approvals then observe only the transition they actually made.
export async function changeListingWithEmail(db: D1Database, id: string, statements: D1PreparedStatement[]) {
  const snapshot = db.prepare(snapshotSql + ' WHERE l.id=?').bind(id);
  const results = await db.batch<ListingEmailRow>([snapshot, ...statements, snapshot]);
  await deliver(listingEmailEvents(results[0].results[0], results[results.length - 1].results[0]));
  return results.slice(1, -1);
}

export async function approvePendingWithEmail(db: D1Database, update: D1PreparedStatement) {
  const [pending, result] = await db.batch<ListingEmailRow>([
    db.prepare(snapshotSql + " WHERE l.status='pending_review'"), update,
  ]);
  await deliver(pending.results.flatMap(row => listingEmailEvents(row, { ...row, status: 'active' })));
  return result.meta.changes;
}
