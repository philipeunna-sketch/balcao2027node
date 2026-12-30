// Read-only aggregate of current listings and genuine, positive unpaid invoices.
// An account's active_ads counter represents quota consumption, not public ads.
export const advertiserMetricsSql = `WITH regular AS (
  SELECT user_id, COUNT(*) AS total FROM portal_listings
  WHERE status='active' AND (expires_at IS NULL OR expires_at='' OR julianday(expires_at)>=julianday(?))
  GROUP BY user_id
), stores AS (
  SELECT s.user_id, COUNT(*) AS total FROM portal_store_listings l
  JOIN portal_virtual_stores s ON s.id=l.store_id
  WHERE l.status='active' AND s.active=1 AND s.is_demo=0
    AND (s.plan_started_at IS NULL OR julianday(s.plan_started_at)<=julianday(?))
    AND (s.plan_ends_at IS NULL OR julianday(s.plan_ends_at)>=julianday(?))
  GROUP BY s.user_id
), outstanding AS (
  SELECT i.user_id, COUNT(*) AS total, SUM(i.amount_cents) AS amount
  FROM portal_invoices i
  WHERE i.status IN ('pending','failed') AND i.amount_cents>0
    AND NOT EXISTS (SELECT 1 FROM portal_payments p
      WHERE p.user_id=i.user_id AND p.listing_id=i.listing_id
        AND p.status='paid' AND p.amount_cents>=i.amount_cents)
  GROUP BY i.user_id
)
SELECT u.id,u.plan_code AS planCode,
  COALESCE(r.total,0) AS regularActiveAds,COALESCE(s.total,0) AS storeActiveAds,
  COALESCE(o.total,0) AS outstandingInvoices,COALESCE(o.amount,0) AS outstandingAmountCents
FROM portal_users u LEFT JOIN regular r ON r.user_id=u.id
LEFT JOIN stores s ON s.user_id=u.id LEFT JOIN outstanding o ON o.user_id=u.id`;

export type AdminAdvertiserMetrics = {
  id: number;
  planCode: string;
  regularActiveAds: number;
  storeActiveAds: number;
  outstandingInvoices: number;
  outstandingAmountCents: number;
};
