import type { WordPressNewsPost } from "./wordpress-news";
import { plainNewsText, sanitizeNewsArticleHtml } from "./news-publication";
import { validNewsImage, canonicalNewsSource, newsCategoryOptions, resolveNewsCategory } from "./news-editor";

export function editableNewsFields(input: Partial<WordPressNewsPost>, categories: string[], existing?: WordPressNewsPost) {
 const value=(field:"title"|"subtitle"|"content"|"image"|"imageAlt"|"category"|"sourceName"|"sourceLink",max:number)=>
   typeof input[field]==="string"?input[field]!.slice(0,max):String(existing?.[field]||"").slice(0,max);
 const title=plainNewsText(value("title",500)).slice(0,180);
 const subtitle=plainNewsText(value("subtitle",1000)).slice(0,320);
 const content=sanitizeNewsArticleHtml(value("content",100_000));
 const image=value("image",2000).trim();
 const imageAlt=plainNewsText(value("imageAlt",600)).slice(0,300);
 const chosen=plainNewsText(value("category",200));
 const category=resolveNewsCategory(chosen,categories)||((chosen===existing?.category)?chosen:"");
 const sourceName=plainNewsText(value("sourceName",300)).slice(0,150);
 const sourceLink=value("sourceLink",2000).trim();
 if(!title||!plainNewsText(content))throw new Error("Informe o título e o conteúdo da matéria.");
 if(!validNewsImage(image))throw new Error("Informe uma URL HTTPS ou envie a imagem.");
 if(chosen&&!category)throw new Error("Selecione uma categoria cadastrada ou deixe o campo em branco.");
 if(sourceLink&&!canonicalNewsSource(sourceLink))throw new Error("Informe um link de origem HTTP ou HTTPS válido, sem credenciais.");
 return {title,subtitle,content,image,imageAlt,category,sourceName,sourceLink,excerpt:subtitle||plainNewsText(content).slice(0,320)};
}

export function categoriesFromSettings(settings:Record<string,unknown>){
 return newsCategoryOptions(settings.news_categories ?? settings.categories);
}
