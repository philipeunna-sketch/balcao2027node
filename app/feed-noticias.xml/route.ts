import {readPublicNewsFeed} from "../../lib/news-public-feed";
import {newsRssXml} from "../../lib/news-publication";
export const dynamic="force-dynamic";
export async function GET(){return new Response(newsRssXml(await readPublicNewsFeed()),{headers:{"Content-Type":"application/rss+xml; charset=utf-8","Cache-Control":"public, max-age=60, s-maxage=60"}});}
