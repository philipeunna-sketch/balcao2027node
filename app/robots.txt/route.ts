import { readPortalSettings } from '../../db/settings';
import { defaultRobots } from '../../lib/seo-admin';
import { SITE_URL } from '../../lib/site-url';
export const dynamic='force-dynamic';
export async function GET(){const s=await readPortalSettings();let text=String(s.seo_robots_txt??defaultRobots);if(!text.includes(`${SITE_URL}/sitemap.xml`))text+=`\nSitemap: ${SITE_URL}/sitemap.xml\n`;if(!text.includes(`${SITE_URL}/news-sitemap.xml`))text+=`\nSitemap: ${SITE_URL}/news-sitemap.xml\n`;return new Response(text,{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-cache'}});}
