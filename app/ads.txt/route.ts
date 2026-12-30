import { readPortalSettings } from "../../db/settings";
export const dynamic="force-dynamic";
export async function GET(){
  const settings=await readPortalSettings();
  // Existing content is served unchanged; validation applies when editing it.
  const content=typeof settings.seo_ads_txt==="string"?settings.seo_ads_txt:"";
  return new Response(content,{headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"}});
}
