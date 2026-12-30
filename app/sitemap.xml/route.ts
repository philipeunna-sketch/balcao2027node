import sitemap from '../../lib/sitemap-data';
import {sitemapXml,sitemapIndex,SITEMAP_PAGE_SIZE} from '../../lib/sitemap-xml';
export const dynamic='force-dynamic';
export async function GET(){const entries=await sitemap();return new Response(entries.length>SITEMAP_PAGE_SIZE?sitemapIndex(entries.length):sitemapXml(entries),{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=60'}});}
