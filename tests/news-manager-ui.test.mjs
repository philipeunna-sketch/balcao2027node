import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("news dashboard has publication and AI buttons, grouped real metrics, source and protected removal",()=>{
 const src=read("../app/admin/news-manager.tsx"),dash=read("../app/admin/dashboard-client.tsx");
 assert.match(dash,/section === "noticias" && <NewsManager/);
 const settings=dash.slice(dash.indexOf('section === "configuracoes"'));assert.match(settings,/<NewsWordPressSettings/);
 for(const v of ["Adicionar nova matéria","Gerar matéria com IA","Origem","Sessões","Pageviews","Ver matéria","Editar","Remover"])assert.ok(src.includes(v),v);
 assert.match(src,/fetch\("\/api\/admin\/news-metrics"/);
 assert.match(src,/metrics===null\?"—":format/);
 assert.match(src,/confirm\(/);assert.match(src,/method:"DELETE"/);
 assert.match(src,/fetch\("\/api\/admin\/news-settings\/articles\?id="/);
 assert.doesNotMatch(src.slice(0,src.indexOf("export function NewsWordPressSettings")),/URL do WordPress ou endpoint/);
});
test("new and existing articles share the editor, with source choice, category, review and optional rights",()=>{
 const s=read("../app/admin/news-article-editor.tsx");
 assert.match(s,/creating=post.id===0/);assert.match(s,/creating\?"POST":"PUT"/);
 assert.match(s,/Categoria \(opcional\)/);
 assert.match(s,/\/api\/admin\/news-settings\/from-url/);assert.match(s,/mode,keepTitle/);
 assert.match(s,/Manter título original/);assert.match(s,/Reescrever o título com IA/);
 assert.match(s,/imageReferenceOnly===false/);
 assert.match(s,/Tenho autorização para exibir a imagem da fonte/);
 assert.match(s,/aiApplied && !reviewed/);
});
test("category page displays only the assigned news using the category query",()=>{
 const category=read("../app/anuncios/results-client.tsx"),shared=read("../app/shared.tsx");
 assert.match(category,/categoryPage&&initialParams.category/);
 assert.match(category,/LatestNews category=\{initialParams.category\}/);
 assert.match(shared,/category\?"&category="\+encodeURIComponent\(category\)/);
 assert.match(shared,/hideWhenEmpty&&loaded&&!posts.length/);
});
