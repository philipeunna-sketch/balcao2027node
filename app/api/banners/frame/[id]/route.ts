import { getBanner } from "../../../../../db/banners";
import { bannerStatus, scriptDocument } from "../../../../../lib/banner-pro";

export async function GET(_request:Request, context:{params:Promise<{id:string}>}) {
  const { id } = await context.params;
  const banner = await getBanner(id);
  if (!banner || banner.type !== "script" || bannerStatus(banner) !== "active") {
    return new Response(null, {status:404, headers:{"Cache-Control":"no-store"}});
  }
  return new Response(scriptDocument(banner), {
    headers: {
      "Content-Type":"text/html; charset=utf-8",
      "Content-Security-Policy":"sandbox allow-scripts allow-popups; frame-ancestors 'self'",
      "Cache-Control":"no-store",
      "Referrer-Policy":"strict-origin-when-cross-origin",
      "X-Content-Type-Options":"nosniff",
    },
  });
}
