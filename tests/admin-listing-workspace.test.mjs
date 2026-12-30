import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const source=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const encoded=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const jsx=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const icons=encoded("export const ChevronLeft=()=>null,ImageIcon=()=>null,MapPin=()=>null,LayoutDashboard=()=>null;");
const images=encoded('export const LISTING_IMAGE_PLACEHOLDER="/listing-no-photo.svg";');
const js=ts.transpileModule(source("app/admin/listing-workspace.tsx").replace('import "./listing-workspace.css";','').replace('from "lucide-react"','from '+JSON.stringify(icons)).replace('from "../../lib/listing-images"','from '+JSON.stringify(images)),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsx));
const {AdminListingTopbar,AdminListingPreview,adminListingStatus}=await import(encoded(js));

test("listing admin workspace has return navigation and a live, safe preview",()=>{
  const header=renderToStaticMarkup(createElement(AdminListingTopbar));
  assert.match(header,/\/admin\?section=anuncios/);
  const preview=renderToStaticMarkup(createElement(AdminListingPreview,{title:"Casa teste <script>",category:"Imóveis",subcategory:"Venda",address:"Belo Horizonte",image:"/test.webp",priceLabel:"R$ 100.000,00"}));
  assert.match(preview,/Casa teste &lt;script&gt;/);
  assert.match(preview,/Imóveis \/ Venda/);
  assert.match(preview,/R\$ 100.000,00/);
  assert.match(preview,/src="\/test.webp"/);
  assert.doesNotMatch(preview,/<script/);
  assert.equal(adminListingStatus("awaiting_payment"),"Aguardando pagamento");
  assert.equal(adminListingStatus("closed"),"Retirado");
});

test("administrative creation and editing retain full form and authenticated API flows",()=>{
  const creation=source("app/anunciar/page.tsx");
  const editor=source("app/editar-anuncio/[id]/edit-listing-client.tsx");
  assert.match(creation,/Etapa 1 de 2/);
  assert.match(creation,/Trocar anunciante/);
  assert.match(creation,/form="create-listing-form"/);
  assert.match(creation,/id="create-listing-form".*onSubmit=\{submit\}/);
  assert.match(creation,/<ListingFormCore mode="create"/);
  assert.match(creation,/Pagamento já recebido \(manual\)/);
  assert.match(editor,/form="edit-listing-form"/);
  assert.match(editor,/id="edit-listing-form".*onSubmit=\{save\}/);
  assert.match(editor,/<ListingFormCore mode=\{intent\}/);
  assert.match(editor,/AdminListingPreview title=\{formValue.title\}/);
  assert.match(editor,/\/api\/admin\/listings\/\$\{encodeURIComponent\(id\)\}/);
  assert.match(editor,/\/api\/listing-images\?adminUserId=/);
  assert.match(editor,/attributes: \{/);
  assert.match(editor,/features: formValue.features/);
  assert.match(editor,/credentials: "include"/);
  assert.doesNotMatch(editor,/<dialog|aria-modal/);
  assert.match(source("app/admin/listing-workspace.css"),/@media\(max-width:900px\)/);
});

test("admin listing wizard, creation and edit supply top and bottom controls with one locked submit handler",()=>{
  const creation=source("app/anunciar/page.tsx");
  const editor=source("app/editar-anuncio/[id]/edit-listing-client.tsx");
  assert.equal((creation.match(/form="create-listing-form"/g)||[]).length,2);
  assert.equal((editor.match(/form="edit-listing-form"/g)||[]).length,2);
  assert.equal((creation.match(/Avançar para cadastro/g)||[]).length,2);
  assert.match(creation,/id="admin-listing-create-title" tabIndex=\{-1\}/);
  assert.match(editor,/id="admin-listing-edit-title" tabIndex=\{-1\}/);
  for(const text of [creation,editor]){
    assert.match(text,/submitLock=useRef\(false\)/);
    assert.match(text,/submitLock.current=true/);
    assert.match(text,/window.scrollTo\(\{top:0,behavior:"auto"\}\)/);
    assert.match(text,/focus\(\{preventScroll:true\}\)/);
    assert.match(text,/footer className="listing-submit"[\s\S]*?Cancelar/);
  }
});
