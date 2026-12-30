import {listNewsArticles} from "../db/news-articles";
import {getSynchronizedNews} from "../db/news";
import type {WordPressNewsPost} from "./wordpress-news";

export async function readPublicNewsFeed(limit=100):Promise<WordPressNewsPost[]>{
 // The dedicated archive is authoritative; deleted rows do not appear here.
 const stored=await listNewsArticles({limit});
 if(stored.length)return stored;
 // Initial empty archive may synchronize normally; tombstones are checked
 // by persistence before any WordPress response can become visible.
 return (await getSynchronizedNews({limit:Math.min(100,limit)})).posts;
}
