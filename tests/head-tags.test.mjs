import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {Miniflare} from "miniflare";
import {validateHeadTags} from "../lib/head-tags.ts";

test("head fragments preserve HTML syntax and reject content that leaves the head", () => {
  const markup = '<!-- serviço -->\n<meta name="test" content="a &amp; b" />\n<script>const text = "</head>";</script>';
  assert.equal(validateHeadTags(markup), markup);
  for (const invalid of ["</head><body>", "<img src='/x'>", "<script>unclosed", "<style>p{}", "<meta><div></div>", null]) {
    assert.throws(() => validateHeadTags(invalid));
  }
});

test("an administrator can save, reload, replace and remove tags from the original public HTML", async t => {
  const root = path.resolve("dist/server");
  const files = await fs.readdir(root, {recursive:true});
  const names = ["index.js", ...files.filter(name=>name.endsWith(".js") && name !== "index.js")];
  const email = "head-settings@example.invalid", password = randomUUID();
  const mf = new Miniflare({
    modulesRoot:root, modules:await Promise.all(names.map(async name=>({
      type:"ESModule", path:path.join(root,name), contents:await fs.readFile(path.join(root,name),"utf8")
    }))),
    compatibilityDate:"2026-05-15", compatibilityFlags:["nodejs_compat"],
    d1Databases:["DB"], r2Buckets:["BUCKET"], bindings:{BOOTSTRAP_ADMIN_EMAIL:email, BOOTSTRAP_ADMIN_PASSWORD:password}
  });
  t.after(()=>mf.dispose());
  const {origin} = await mf.ready;
  const route = origin + "/api/admin/head-tags";
  const login = await mf.dispatchFetch(origin+"/api/admin/login", {method:"POST", headers:{"content-type":"application/json"},body:JSON.stringify({email,password})});
  assert.equal(login.status,200);
  const cookie=login.headers.get("set-cookie").split(";")[0];
  const save=(markup, extra={})=>mf.dispatchFetch(route,{method:"POST",headers:{cookie,origin,"content-type":"application/json",...extra},body:JSON.stringify({markup})});
  const read=async()=> (await mf.dispatchFetch(route,{headers:{cookie}})).json();
  const html=async page=>{const response=await mf.dispatchFetch(origin+page,{headers:{Accept:"text/html"}});assert.equal(response.status,200);return response.text();};
  const markup='<meta name="jb-test-head" content="primeira">\n<link rel="preconnect" href="https://example.invalid"><script>window.jbHeadTest=1;</script>';
  assert.equal((await mf.dispatchFetch(route)).status,401);
  assert.equal((await save(markup,{cookie:""})).status,401);
  assert.equal((await save(markup,{origin:"https://example.invalid"})).status,403);
  assert.equal((await save(markup)).status,200);
  assert.equal((await read()).markup,markup);
  for (const page of ["/","/anuncios"]) {
    const document = await html(page);
    const head = document.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
    assert.ok(head?.includes(markup),page);
    assert.equal(document.split(markup).length,2);
  }
  assert.ok(!(await html("/admin/login")).includes(markup));
  assert.equal((await save("</head><div>erro</div>")).status,400);
  assert.equal((await read()).markup,markup);
  const replacement='<meta name="jb-test-head" content="segunda">';
  assert.equal((await save(replacement)).status,200);
  const revised=await html("/");
  assert.ok(revised.includes(replacement) && !revised.includes(markup));
  assert.equal((await save("")).status,200);
  assert.equal((await read()).markup,"");
  assert.ok(!(await html("/")).includes(replacement));
});
