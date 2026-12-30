import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {approvedSpacePlacement, mountSpacePlacement, spacePlacements} from "../lib/space-placement.ts";

test("only the two exact publisher placements can use the direct SDK", () => {
  assert.equal(approvedSpacePlacement({...spacePlacements.desktop}), spacePlacements.desktop);
  assert.equal(approvedSpacePlacement({...spacePlacements.mobile}), spacePlacements.mobile);
  assert.equal(approvedSpacePlacement({...spacePlacements.desktop, token:"another-campaign"}), undefined);
  assert.equal(approvedSpacePlacement({...spacePlacements.mobile, width:970}), undefined);
  assert.equal(approvedSpacePlacement(null), undefined);
});

test("one SDK, a fresh decision per mounted page and placement, and no decisions for abandoned or hidden views", async t => {
  class Element extends EventTarget {
    dataset = {};
    isConnected = true;
    children = [];
    appendChild(child) {
      this.children.push(child);
      child.parent = this;
      if (child.textContent) {
        document.currentScript = child;
        try { vm.runInNewContext(child.textContent, {window, space:window.space}); }
        finally { document.currentScript = null; }
      }
    }
    querySelector(name) { return this.children.find(child => child.tagName === name); }
    remove() {
      this.isConnected = false;
      if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
    }
    setAttribute(name, value) { this[name] = value; }
  }
  const document = Object.assign(new EventTarget(), {head:new Element(), createElement:tagName => Object.assign(new Element(), {tagName}), visibilityState:"hidden"});
  const window = Object.assign(new EventTarget(), {clearInterval() {}});
  const network = {onLine:false};
  const replace = (name, value) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {configurable:true, value});
    t.after(() => descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]);
  };
  replace("document", document);
  replace("window", window);
  replace("navigator", network);
  replace("HTMLScriptElement", Element);
  replace("PerformanceObserver", undefined);
  const decisions = [];
  const failed = [];
  const hostA = new Element(), hostB = new Element(), side = new Element();
  const disposeA = mountSpacePlacement(hostA, spacePlacements.desktop, () => failed.push("home"));
  assert.equal(hostA.children[0].children.length, 0);
  document.visibilityState = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(hostA.children[0].children.length, 0);
  network.onLine = true;
  window.dispatchEvent(new Event("online"));
  const disposeB = mountSpacePlacement(hostB, spacePlacements.desktop, () => failed.push("detail"));
  const disposeSide = mountSpacePlacement(side, spacePlacements.mobile, () => failed.push("side"));
  assert.equal(document.head.children.length, 1);
  assert.equal(hostA.children[0].children.length, 0);
  assert.equal(hostB.children[0].children.length, 0);
  const script = document.head.children[0];
  assert.equal(script.src, "https://cdn.00px.net/static/space.didnfhd.min.js");
  disposeA(); // The home was left while the loader was still downloading.
  assert.equal(document.head.children[0], script);
  window.space = {runs:{push:fn => fn()}, planets:{}, ad(token, ...args) {
    assert.equal(args.length, 0);
    const slot = document.currentScript.parent;
    const id = "vendor-" + decisions.length;
    return {
      setSize(w,h) { this.size=[w,h]; return this; },
      setMacro(m) { assert.equal(m, ""); return this; },
      fire() {
        const frame = document.createElement("iframe");
        frame.id = "space_planet_iframe_" + id;
        slot.appendChild(frame);
        window.space.planets[id] = this;
        decisions.push({token,slot,id,size:this.size});
      },
    };
  }};
  script.onload();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(decisions.map(d => d.size), [[970,250],[300,250]]);
  assert.deepEqual(decisions.map(d => d.slot), [hostB.children[0],side.children[0]]);
  const returnHome = new Element();
  disposeB();
  const disposeReturn = mountSpacePlacement(returnHome, spacePlacements.desktop, () => failed.push("return"));
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("online"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(returnHome.children[0].children.some(child => child.src), false);
  assert.equal(decisions.length, 3);
  assert.equal(new Set(decisions.map(d => d.id)).size, 3);
  assert.deepEqual(failed, []);
  disposeReturn(); disposeSide();
});

test("service worker bypasses navigation, events, SDK, ad decisions and tracking, and deletes only old portal caches", async () => {
  const handlers = {}, deleted = [];
  const self = {location:{origin:"https://jornalbalcao.com.br"}, addEventListener:(type, fn) => {handlers[type]=fn;}, clients:{claim:async()=>{}}};
  const caches = {keys:async()=>["balcao-static-v2","balcao-static-v3","balcao-static-v4","unrelated-cache"],delete:async key => {deleted.push(key);}};
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url),"utf8"), {self, caches, URL});
  for (const [url,method,mode] of [
    ["/","GET","navigate"], ["/anuncio/exemplo","GET","navigate"], ["/api/banners","GET","cors"],
    ["/api/banners/events","POST","cors"], ["/sw.js","GET","cors"],
    ["https://cdn.00px.net/static/space.didnfhd.min.js","GET","no-cors"],
    ["https://00px.net/target/example/planet.js","GET","no-cors"], ["https://00px.net/tracking/example/impressions","GET","no-cors"],
  ]) {
    handlers.fetch({request:{url:new URL(url,self.location.origin).href,method,mode},respondWith:()=>assert.fail(url)});
  }
  let done;
  handlers.activate({waitUntil:promise=>{done=promise;}});
  await done;
  assert.deepEqual(deleted, ["balcao-static-v2","balcao-static-v3"]);
});
