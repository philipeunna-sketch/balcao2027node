import sitemap from '../../../lib/sitemap-data';
import {sitemapXml,SITEMAP_PAGE_SIZE} from '../../../lib/sitemap-xml';
export const dynamic='force-dynamic';
export async function GET(_request:Request,context:{params:Promise<{page:string}>}){const {page}=await context.params;if(!/^\d+\.xml$/.test(page))return new Response('Não encontrado',{status:404});const index=Number(page.split('.')[0]);const entries=await sitemap();const slice=entries.slice(index*SITEMAP_PAGE_SIZE,(index+1)*SITEMAP_PAGE_SIZE);if(!slice.length)return new Response('Não encontrado',{status:404});return new Response(sitemapXml(slice),{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=60'}});}
