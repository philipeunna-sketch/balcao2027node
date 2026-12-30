import assert from "node:assert/strict";
import test from "node:test";

test("renders production portal metadata", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  const html = await response.text();
  assert.match(html, /<meta[^>]+name=["']application-name["'][^>]+content=["']Portal Balcão["']/i);
  assert.doesNotMatch(html, /name=["']codex-preview["']/i);
  assert.doesNotMatch(html, /\/workspace\/scratch\/[^"']*\.woff2/);
  assert.match(html, /href="\/fonts\/inter-85f3b60b\.woff2"/);
  assert.doesNotMatch(html, /id="home-hero-title"|href="\/admin\/login"/);
  assert.match(html, /href="\/comercial\/login"/);
  assert.match(html, /Anúncios de Imóveis/);
  assert.match(html, /Anúncios de Veículos/);
  assert.equal((html.match(/data-placement="HOME_TOP"/g)||[]).length,1);
  assert.equal((html.match(/data-placement="HOME_RODAPE"/g)||[]).length,1);
  assert.equal((html.match(/<img[^>]+src="\/category-icons\//g)||[]).length,0);
  const initialRealEstate=html.indexOf('aria-label="Anúncios de Imóveis"'), categoryTiles=html.indexOf('aria-label="Navegar por categoria"'), initialVehicles=html.indexOf('aria-label="Anúncios de Veículos"');
  assert.ok(initialRealEstate>0&&initialRealEstate<html.indexOf('data-placement="HOME_ANUNCIOS"')&&html.indexOf('data-placement="HOME_ANUNCIOS"')<initialVehicles);
  assert.equal((html.match(/data-placement="HOME_ANUNCIOS"/g)||[]).length,1);
  assert.equal((html.match(/data-placement="HOME_MOBILE_ANUNCIOS"/g)||[]).length,1);
  assert.equal(categoryTiles,-1);
  assert.equal((html.match(/<img[^>]+src="\/balcao-ofertas\//g)||[]).length,0);
  // Keep the category strip hidden and existing Instagram cards without the two redundant headings.
  assert.doesNotMatch(html, /<h2[^>]*>(?:Navegar por categoria|Acompanhe também no(?: nosso)? Instagram)<\/h2>/);
  assert.match(html, /<a[^>]*class="home-instagram-icon"[^>]*href="https:\/\/www\.instagram\.com\/balcao\.ofertas\/"[^>]*>/);
  // The same tracked middle placement must occur once, directly before the home video section.
  const middleBanners=[...html.matchAll(/<aside[^>]*class="[^"]*home-second-banner[^"]*"[^>]*data-placement="HOME_MEIO"[^>]*>/g)];
  assert.equal(middleBanners.length,1);
  assert.match(html, /data-progressive-section="catalog"/);
  assert.match(html, /data-progressive-section="videos"/);
  assert.doesNotMatch(html, /<article[^>]+class="bx-(?:card|video-card)(?: |")/);
  assert.match(html.slice(middleBanners[0].index), /<\/aside><\/div><div class="home-video-wrapper"[^>]*><section[^>]*id="itatiaia-anunciou-vendeu"/);


});

test("www redirects directly to the canonical host with the original path and query", async () => {
  const {default: worker} = await import("../dist/server/index.js");
  for (const path of ["/", "/anuncio/onix?utm_source=campanha", "//imagem?origem=a%2Fb"]) {
    const res = await worker.fetch(new Request("https://www.jornalbalcao.com.br" + path), {}, {});
    assert.equal(res.status, 308);
    assert.equal(res.headers.get("Location"), "https://jornalbalcao.com.br" + path);
  }
});


test("premium authentication routes and staff redirect guards render without a session", async () => {
  const {default: worker} = await import("../dist/server/index.js");
  const env = { ASSETS: { fetch: async () => new Response("Not found", {status: 404}) } };
  const ctx = {waitUntil() {}, passThroughOnException() {}};
  for (const [path, title] of [["/admin/login", "Acesso administrativo"], ["/comercial/login", "Comercial e Telemarketing"], ["/entrar", "Bem-vindo de volta"], ["/cadastro", "Criar"]]) {
    const response = await worker.fetch(new Request("http://localhost"+path, {headers:{accept:"text/html"}}), env, ctx);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /class="bx-auth"/);
    assert.ok(html.includes(title), path);
    assert.match(html, /Mostrar senha/);
  }
  for (const path of ["/admin", "/comercial"]) {
    const response = await worker.fetch(new Request("http://localhost"+path), env, ctx);
    assert.equal(response.status, 307);
    assert.equal(new URL(response.headers.get("location")).pathname, path+"/login");
  }
  for (const path of ["/anunciar","/categoria/veiculos","/busca?busca=onix"]) {
    const response = await worker.fetch(new Request("http://localhost"+path,{headers:{accept:"text/html"}}), env, ctx);
    assert.equal(response.status,200, path);
  }
});
