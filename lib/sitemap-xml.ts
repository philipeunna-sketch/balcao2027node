import type {MetadataRoute} from 'next';
import {SITE_URL} from './site-url';
export const SITEMAP_PAGE_SIZE=10000;
export const xmlEscape=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
export function sitemapXml(entries:MetadataRoute.Sitemap){return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+entries.map(e=>'<url><loc>'+xmlEscape(e.url)+'</loc>'+(e.lastModified&&Number.isFinite(new Date(e.lastModified).getTime())?'<lastmod>'+new Date(e.lastModified).toISOString()+'</lastmod>':'')+'</url>').join('')+'</urlset>';}
export function sitemapIndex(count:number){return '<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+Array.from({length:Math.ceil(count/SITEMAP_PAGE_SIZE)},(_,i)=>`<sitemap><loc>${SITE_URL}/sitemaps/${i}.xml</loc></sitemap>`).join('')+'</sitemapindex>';}
