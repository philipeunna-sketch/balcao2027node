import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const shell=readFileSync("app/admin/catalog-editor-page.tsx","utf8");
const css=readFileSync("app/admin/catalog-editor-page.css","utf8");
const dashboard=readFileSync(process.env.CATALOG_EDITOR_TEST_SNAPSHOT||"app/admin/dashboard-client.tsx","utf8");
const newsEditor=readFileSync("app/admin/news-article-editor.tsx","utf8");
const store=readFileSync("app/admin/store-manager.tsx","utf8");

test("shared catalog editor has one form, submit and cancel actions at both ends, and normal-flow responsive layout",()=>{
 assert.equal((shell.match(/<form\b/g)||[]).length,1);
 assert.match(shell,/form=\{formId\} type="submit"/);
 assert.match(shell,/<footer[^>]*>[\s\S]*type="submit"/);
 assert.equal((shell.match(/>Cancelar<\/button>/g)||[]).length,2);
 assert.doesNotMatch(shell,/role="dialog"|aria-modal/);
 assert.match(shell,/scrollIntoView/);
 assert.match(css,/@media\(max-width:680px\)/);
});

test("store, category, subscriber and article editors replace their lists while open",()=>{
 assert.match(dashboard,/section === "lojas" && <AdminStoresManager/);assert.match(store,/if\(draft\)\{/);assert.match(store,/<CatalogEditorPage/);
 assert.match(dashboard,/section === "categorias" && \(categoryCreating\|\|editingCategory!==null \? \(/);
 assert.match(dashboard,/section === "assinantes" && \(subscriberCreating \? <CatalogEditorPage/);
 assert.match(dashboard,/section === "noticias" && <NewsManager/);
 assert.match(readFileSync("app/admin/news-manager.tsx","utf8"),/if\(editing\)return <NewsArticleEditor/);
 assert.match(store,/onClick=\{\(\)=>open\(store\)\}/);
 assert.match(dashboard,/onSave=\{categoryCreating\?saveCategory:\(event\)=>updateCategory/);
});

test("catalog editors keep real submission paths and required ownership and parent selection",()=>{
 assert.match(store,/fetch\("\/api\/admin\/stores",\{method:"POST"/);
 assert.match(store,/value=\{ownerId\(u\)\}/);
 assert.match(dashboard,/name="parent" required defaultValue=""/);
 assert.match(dashboard,/parentValue === "" \? -1 : Number\(parentValue\)/);
 assert.match(dashboard,/setSubscriberCreating\(false\)/);
 assert.match(newsEditor,/fetch\(creating\?"\/api\/admin\/news-settings\/articles":"\/api\/admin\/news-settings", \{ method: creating\?"POST":"PUT"/);
});
