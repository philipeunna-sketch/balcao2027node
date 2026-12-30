import type { WordPressNewsPost } from "./wordpress-news";

export function configuredNewsPosts(value: unknown): WordPressNewsPost[] {
  return Array.isArray(value) ? value.filter((post): post is WordPressNewsPost =>
    Boolean(post) && typeof post === "object" && typeof (post as { slug?: unknown }).slug === "string" &&
    Number.isFinite(Number((post as { id?: unknown }).id))
  ) : [];
}

/** Preserve the identity of an imported article and every manual editorial change.
 * The unedited import window stays bounded; an edited article is no longer disposable. */
export function mergeImportedNewsPosts(previous: WordPressNewsPost[], incoming: WordPressNewsPost[]) {
  if (!incoming.length) return previous.slice();
  const byId = new Map(previous.map(post => [post.id, post]));
  const bySlug = new Map(previous.map(post => [post.slug, post]));
  const used = new Set<number>(), slugs = new Set<string>();
  const merged: WordPressNewsPost[] = [];
  for (const fresh of incoming) {
    const existing = byId.get(fresh.id) || bySlug.get(fresh.slug);
    const row = existing ? (existing.editorEditedAt
      ? { ...fresh, ...existing }
      : { ...fresh, id: existing.id, slug: existing.slug, link: existing.link, date: existing.date || fresh.date, sourceLink: existing.sourceLink || fresh.sourceLink }) : fresh;
    if (!row.id || used.has(row.id) || slugs.has(row.slug)) continue;
    merged.push(row); used.add(row.id); slugs.add(row.slug);
  }
  for (const old of previous) {
    if (!old.editorEditedAt || used.has(old.id) || slugs.has(old.slug)) continue;
    merged.push(old); used.add(old.id); slugs.add(old.slug);
  }
  return merged;
}

export function validNewsImage(value: string) {
  if (!value) return true;
  if (value.length > 2000 || /[\s\\\u0000-\u001F]/.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}


export function newsCategoryKey(value:string){return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLocaleLowerCase("pt-BR");}

export function newsCategoryOptions(value:unknown):string[]{
 if(!Array.isArray(value))return [];
 return [...new Set(value.map(item=>typeof item==="string"?item.trim():item&&typeof item==="object"&&typeof (item as {name?:unknown}).name==="string"?String((item as {name:string}).name).trim():"").filter(Boolean))];
}

export function resolveNewsCategory(value:string,options:string[]){
 if(!value.trim())return "";
 const key=newsCategoryKey(value);
 return options.find(option=>newsCategoryKey(option)===key)||"";
}

export function canonicalNewsSource(value:string):string|null {
 if(!value||/[\s\\\u0000-\u001f]/.test(value))return null;
 try{
   const url=new URL(value);
   if(!["http:","https:"].includes(url.protocol)||url.username||url.password)return null;
   url.protocol="https:";url.hostname=url.hostname.replace(/^www\./,"");url.hash="";
   for(const key of [...url.searchParams.keys()])if(/^utm_|^fbclid$|^gclid$/i.test(key))url.searchParams.delete(key);
   url.searchParams.sort();if(url.pathname.length>1)url.pathname=url.pathname.replace(/\/+$/,"");
   return url.toString();
 }catch{return null;}
}

export function slugifyNewsTitle(title:string){
 return title.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,110).replace(/-+$/,"")||"materia";
}
