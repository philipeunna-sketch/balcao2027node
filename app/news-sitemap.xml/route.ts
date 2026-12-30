import {readPublicNewsFeed} from "../../lib/news-public-feed";
import {newsSitemapXml} from "../../lib/news-publication";
export const dynamic="force-dynamic";
export async function GET(){return new Response(newsSitemapXml(await readPublicNewsFeed(1000)),{headers:{"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=60, s-maxage=60"}});}
