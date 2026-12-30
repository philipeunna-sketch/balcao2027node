import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("admin sidebar fills viewport, keeps brand/footer fixed within it and independently scrolls the navigation",()=>{
 const global=read("app/globals.css"),css=read("app/premium.css"),page=read("app/admin/dashboard-client.tsx");
 assert.doesNotMatch(global,/\.admin-layout \.admin-sidebar\{height:auto!important;min-height:100vh!important;[^}]*position:static!important/);
 const block=css.match(/\.admin-layout\.bx-admin>\.admin-sidebar\.bx-side\s*\{([^}]+)\}/)?.[1]||"";
 assert.match(block,/height:100dvh!important/);assert.match(block,/min-height:0!important/);assert.match(block,/position:sticky!important/);assert.match(block,/overflow:hidden!important/);
 assert.match(css,/nav\.bx-side-nav\s*\{[\s\S]*?min-height:0;[\s\S]*?overflow-y:auto!important/);
 assert.match(css,/\.bx-side-foot\s*\{flex:0 0 auto/);
 assert.match(css,/max-width:960px\)\{\s*\.admin-layout\.bx-admin>\.admin-sidebar\.bx-side\s*\{\s*position:fixed!important/);
 assert.match(page,/aria-label="Menu administrativo"/);assert.match(page,/className="bx-side-nav"/);assert.match(page,/className="bx-side-foot"/);
});
