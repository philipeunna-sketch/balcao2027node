import { readPublicInstagramFeed } from "../../../db/instagram-feed";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
export async function GET() {
  try { return Response.json(await readPublicInstagramFeed(), { headers }); }
  catch {
    // Storage failure is not evidence that the account was never configured;
    // don't silently fabricate a current official feed from local examples.
    return Response.json({ posts: [], source: "official", updatedAt: "", stale: true }, { headers });
  }
}
