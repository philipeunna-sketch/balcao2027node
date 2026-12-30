import { getAdminFromRequest } from "../../../../../db/admin-auth";
import { getCustomerBySessionToken, readCustomerCookie } from "../../../../../db/customer-auth";
import { getReviewMediaForAccess } from "../../../../../db/reviews";
import { isReviewMediaRecord, validReviewMediaId } from "../../../../../lib/review-media";
import { mediaByteRange } from "../../../../../lib/media-range";

export const dynamic = "force-dynamic";
const noStore = {
  "Cache-Control": "private, no-store, max-age=0",
  "Cloudflare-CDN-Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
};
const absent = () => new Response("Mídia não encontrada.", { status: 404, headers: noStore });
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  if (!validReviewMediaId(id) || process.env.APP_RUNTIME === "vercel") return absent();
  try {
    const media = await getReviewMediaForAccess(id);
    if (!media || media.id !== id || !isReviewMediaRecord(media)) return absent();
    if (media.status !== "approved") {
      if (media.status !== "pending" && media.status !== "rejected") return absent();
      const [customer, admin] = await Promise.all([
        getCustomerBySessionToken(readCustomerCookie(request)).catch(() => null),
        getAdminFromRequest(request).catch(() => null),
      ]);
      if (!admin && (!customer || customer.id !== media.authorUserId)) return absent();
    }
    // Every access, including approved media, rechecks current moderation.
    // The private bucket is accessed directly, never through mediaBucket().
    const { env } = await import("cloudflare:workers");
    const headers = new Headers(noStore);
    headers.set("Content-Type", media.contentType);
    const rangeHeader = media.kind === "video" ? request.headers.get("range") : null;
    if (media.kind === "video") headers.set("Accept-Ranges", "bytes");
    // Do not honor If-Range without a public validator. A full response is the
    // correct fallback, and every read still checks the moderation status.
    const range = rangeHeader && !request.headers.has("if-range") ? mediaByteRange(rangeHeader, media.size) : null;
    if (rangeHeader && !request.headers.has("if-range") && !range) {
      headers.set("Content-Range", "bytes */" + media.size);
      return new Response(null, { status: 416, headers });
    }
    const object = await env.BUCKET.get(media.objectKey, range ? { range } : undefined);
    if (!object?.body) return absent();
    const actual = new Headers();
    object.writeHttpMetadata(actual);
    if (object.size !== media.size || actual.get("content-type") !== media.contentType) {
      void object.body.cancel().catch(() => undefined);
      return absent();
    }
    if (range) {
      headers.set("Content-Range", "bytes " + range.offset + "-" + (range.offset + range.length - 1) + "/" + media.size);
      headers.set("Content-Length", String(range.length));
      return new Response(object.body, { status: 206, headers });
    }
    headers.set("Content-Length", String(media.size));
    return new Response(object.body, { headers });
  } catch { return absent(); }
}
