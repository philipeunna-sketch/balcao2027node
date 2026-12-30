import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildPublicSearchIndex,searchPublicIndex,listingSearchTerms,matchesListingSearch} from "../lib/public-listing-search.ts";
const one=(id,date,fields={})=>({id,title:"Fiat Pálio",category:"Veículos",status:"active",createdAt:date,...fields});
const catalogue=[
 one("regular-1","2025-01-01",{locationLabel:null}),
 one("store-2","2026-03-01",{title:"Fiat Palio Fire",locationLabel:"Contagem, MG"}),
 one("legacy-3","2026-02-01",{title:"PALIO 1.0",locationLabel:""}),
 one("regular-4","2026-04-01",{title:"Fiat usado",attributes:{model:"Pálio"},locationLabel:null}),
 one("legacy-5","2026-05-01",{title:"Palio seminovo"}),
 one("store-6","2026-06-01",{title:"Palio 2012"}),
 one("private","2026-07-01",{status:"blocked"}),
 one("pending","2026-08-01",{status:"pending_review"}),
 one("unrelated","2026-09-01",{title:"Chevrolet Onix"}),
 one("regular-1","2025-01-01",{title:"Fiat Palio",locationLabel:null}),
];
test("search spans all public sources, ignores accents and missing location, returns five newest and exact count",()=>{
 const index=buildPublicSearchIndex(catalogue);
 const result=searchPublicIndex(index,"palio",{limit:5});
 assert.equal(result.total,6);
 assert.deepEqual(result.data.map(x=>x.id),["store-6","legacy-5","regular-4","store-2","legacy-3"]);
 assert.deepEqual(searchPublicIndex(index,"PÁLIO",{limit:5,offset:5}).data.map(x=>x.id),["regular-1"]);
});
test("multiword search and location filter only when explicitly supplied, no technical or private attributes",()=>{
 const index=buildPublicSearchIndex(catalogue);
 assert.equal(searchPublicIndex(index,"Fiat Pálio",{limit:10}).total,3);
 assert.equal(searchPublicIndex(index,"Palio",{city:"Contagem"}).total,1);
 assert.equal(searchPublicIndex(index,"",{limit:5}).total,0);
 assert.equal(matchesListingSearch(one("x","",{title:"Veículo",attributes:{email:"privado@example.com",phone:"123",model:"Palio"}}),listingSearchTerms("privado")),false);
});
test("header has no location dropdown, queries five results and links to paginated grid",()=>{
 const header=readFileSync(new URL("../app/shared.tsx",import.meta.url),"utf8");
 const part=header.slice(header.indexOf("export function InstantSearch"),header.indexOf("export function PortalHeader"));
 assert.doesNotMatch(part,/search-city|cityParam|BH e região|name="cidade"/);
 assert.match(part,/fetchSearchPreview\(normalizedQuery,controller.signal\)/);
 const endpoint=readFileSync(new URL("../app/api/public-search/route.ts",import.meta.url),"utf8");
 assert.match(endpoint,/searchPublicGlobal\(term,\{limit:5,offset:0\}\)/);
 assert.doesNotMatch(endpoint,/getAdminFromRequest|includePending/);
 assert.match(part,/Ver todos os resultados/);
 assert.match(part,/action=\{variant === "header" \? "\/anuncios"/);
 const page=readFileSync(new URL("../app/anuncios/page.tsx",import.meta.url),"utf8");
 assert.match(page,/if\(query&&!category&&!subcategory&&!videoOnly\)/);
 const grid=readFileSync(new URL("../app/anuncios/listing-search-grid.tsx",import.meta.url),"utf8");
 assert.match(grid,/searchPublicGlobal\(query/);assert.match(grid,/grid-view listing-search-grid/);assert.match(grid,/SEARCH_RESULTS_PER_PAGE=48/);
 const css=readFileSync(new URL("../app/premium.css",import.meta.url),"utf8");assert.match(css,/\.all-search-results\s*\{[^}]*color:#fff;background:var\(--bx-brand\)/);
});
test("instant search reopens after dismissal and never closes on a stale blur timer",()=>{
 const header=readFileSync(new URL("../app/shared.tsx",import.meta.url),"utf8");
 const part=header.slice(header.indexOf("export function InstantSearch"),header.indexOf("export function PortalHeader"));
 assert.match(part,/onChange=\{\(event\) => \{ setQuery\(event.target.value\); setFocused\(true\); \}\}/);
 assert.match(part,/onClick=\{\(\) => setFocused\(true\)\}/);
 assert.doesNotMatch(part,/onBlur=\{\(\) => window.setTimeout\(\(\) => setFocused\(false\)/);
 assert.match(part,/event.relatedTarget && !event.currentTarget.contains\(event.relatedTarget as Node\)/);
 assert.match(part,/document.addEventListener\("pointerdown", closeOutside, true\)/);
 assert.match(part,/document.removeEventListener\("pointerdown", closeOutside, true\)/);
 assert.match(part,/searchInput.current\?\.focus\(\);\s*setFocused\(false\);/);
});
