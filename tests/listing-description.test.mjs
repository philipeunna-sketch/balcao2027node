import assert from "node:assert/strict";
import test from "node:test";
import { formatListingDescription, plainListingDescription } from "../lib/listing-description.ts";

test("existing descriptions keep paragraphs and line breaks", () => {
  const text = "Primeiro parágrafo.\nSegunda linha.\n\nOutro parágrafo.";
  assert.equal(formatListingDescription(text),
    "<p>Primeiro parágrafo.<br>Segunda linha.</p><p>Outro parágrafo.</p>");
  assert.equal(plainListingDescription(text), text);
});

test("editor formatting survives without unsafe attributes or content", () => {
  const html = '<div>Casa <b onclick="alert(1)">ampla</b></div><ul><li>Garagem</li><li><em>Jardim</em></li></ul><script>alert(1)</script>';
  assert.equal(formatListingDescription(html),
    "<p>Casa <strong>ampla</strong></p><ul><li>Garagem</li><li><em>Jardim</em></li></ul>");
  assert.equal(plainListingDescription(html), "Casa ampla\n\nGaragem\nJardim");
});

test("text that looks like HTML stays text", () => {
  assert.equal(formatListingDescription("Motor < 1.0 & ótimo"), "<p>Motor &lt; 1.0 &amp; ótimo</p>");
  assert.equal(formatListingDescription('<p><img src=x onerror="alert(1)">Seguro</p>'), "<p>Seguro</p>");
});

test("alignment is canonical on safe block tags and all arbitrary CSS is removed",()=>{
 const html='<div style="text-align:center;background:url(javascript:alert(1))" onmouseover="alert(1)">Oi <b>mundo</b></div><p align="RIGHT">Direita</p><h3 style="text-align:left">Legenda</h3><ul style="color:red;text-align:center"><li align="right">Item</li></ul><span style="text-align:center">texto</span>';
 assert.equal(formatListingDescription(html),'<p style="text-align:center">Oi <strong>mundo</strong></p><p style="text-align:right">Direita</p><h3 style="text-align:left">Legenda</h3><ul style="text-align:center"><li style="text-align:right">Item</li></ul>texto');
});
test("malformed/foreign markup never lands in formatted output as executable attributes",()=>{
 const html='<p title=">quoted" onload="style=background:red" style="text-align: expression(alert(1));position:fixed"><svg><script>alert(9)</script></svg><img src=x onerror=alert(1)>Seguro</p><constructor>X</constructor>';
 assert.equal(formatListingDescription(html),'<p>Seguro</p>X');
});
