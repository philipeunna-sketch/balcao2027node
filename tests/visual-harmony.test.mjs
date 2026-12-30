import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import postcss from "postcss";
const read=file=>readFileSync(new URL("../app/"+file,import.meta.url),"utf8");
const files=["globals.css","design-system.css","premium.css","premium-forms.css","achadinhos/deals.css","admin/deals-manager.css","admin/leads-manager.css"];
test("rectangular radius tokens and explicit pixel radii use a maximum of five pixels",()=>{
 for(const f of files){const root=postcss.parse(read(f));root.walkDecls(d=>{if(!/^border(?:-[a-z]+)*-radius$|^--[\w-]*radius[\w-]*$/i.test(d.prop))return;for(const m of d.value.matchAll(/\b(\d+(?:\.\d+)?)px\b/g))assert.ok(Number(m[1])<=5,f+" "+d.prop+": "+d.value);});}
 assert.match(read("premium.css"),/\.bx-fav\s*\{[^}]*border-radius:\s*50%/); // actual icon remains circular
});
const root=postcss.parse(read("premium.css"));
function declaration(selector,key){let val;root.walkRules(r=>{if(r.parent.type==="root"&&r.selectors.includes(selector))r.walkDecls(key,d=>val=d.value);});return val;}
test("all home titles share typography and allow complete wrapping",()=>{
 for(const s of [".market-home .home-deals-card-body h4",".market-home .home-instagram .home-instagram-post h3",".market-home .bx-video-body h3",".market-home .latest-news h3",".market-home .bx-card-title"]){
  assert.equal(declaration(s,"font-size"),"var(--bx-card-title-size)",s);
  assert.equal(declaration(s,"-webkit-line-clamp"),"unset",s);
  assert.equal(declaration(s,"overflow"),"visible",s);
  assert.equal(declaration(s,"white-space"),"normal",s);
 }
});
test("location and posting date have individual wrapping rows; video and news share the photo ratio",()=>{
 assert.equal(declaration(".bx-card-meta","display"),"grid");
 assert.equal(declaration(".bx-card-meta > span","grid-template-columns"),"15px minmax(0,1fr)");
 assert.equal(declaration(".bx-card-meta > span > span","overflow"),"visible");
 assert.equal(declaration(".bx-card-meta > span > span","white-space"),"normal");
 for(const selector of [".market-home .bx-card-media",".market-home .bx-video-card .bx-video-media",".market-home .home-instagram .bx-offers img",".market-home .home-deals-photo",".market-home .latest-news .news-grid > a > picture"]){
  assert.equal(declaration(selector,"aspect-ratio"),"4/3",selector);
 }
 assert.match(read("home-sections.tsx"),/<span className="bx-card-meta-item"><MapPin aria-hidden="true" \/><span>\{item.location/);
 assert.match(read("home-sections.tsx"),/<span className="bx-card-meta-item"><Clock aria-hidden="true" \/><span>\{item.age\}/);
});
