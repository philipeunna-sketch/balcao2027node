import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import postcss from "postcss";

const read=name=>readFileSync(new URL("../app/admin/"+name,import.meta.url),"utf8");
const manager=read("leads-manager.tsx"),editor=read("lead-editor-page.tsx");
const styles=postcss.parse(read("leads-manager.css"));

test("lead creation, editing and the relationship sheet replace the list instead of opening an overlay",()=>{
 assert.match(manager,/if\(view==="editor"\)return <LeadEditorPage/);
 assert.match(manager,/if\(view==="details"&&selected\)return <section/);
 assert.match(manager,/onClose=\{closeDetails\}[\s\S]*?onEdit=\{edit\}/);
 assert.match(manager,/setView\("list"\)/);
 assert.match(manager,/return <section className="admin-section lead-list-page"/);
 assert.doesNotMatch(editor,/role="dialog"|aria-modal|<Modal/);
 assert.match(editor,/className="admin-section lead-editor-page"/);
 assert.match(editor,/id="lead-editor-form" className="lead-editor-layout" onSubmit=\{onSave\}/);
 assert.match(editor,/form="lead-editor-form"/);
 assert.match(editor,/Dados do contato[\s\S]*Acompanhamento[\s\S]*Resumo do lead/);
 assert.match(editor,/type="button" className="soft-button" disabled=\{busy\} onClick=\{onCancel\}/);
});

test("lead editor retains existing fields, validation and persistent API; list retains actions and filters",()=>{
 assert.match(manager,/method:"POST"[\s\S]*?JSON.stringify\(\{\.\.\.draft,id:editing\?\.id\|\|""\}\)/);
 assert.match(manager,/draft.whatsapp&&!leadWhatsappUrl\(draft.whatsapp\)/);
 for(const field of ["name","email","whatsapp","notes","status"]){assert.ok(editor.includes("draft."+field),field);}
 assert.match(manager,/leadWhatsappUrl\(lead.whatsapp\)/);
 assert.match(manager,/onClick=\{\(\)=>edit\(lead\)\}/);
 assert.match(manager,/onClick=\{\(\)=>openDetails\(lead\)\}/);
 assert.match(manager,/PAGE_SIZE=20/);
 assert.match(manager,/visible.slice\(currentPage\*PAGE_SIZE,currentPage\*PAGE_SIZE\+PAGE_SIZE\)/);
 assert.match(manager,/changeFilter\(filter===key\?"":key\)/);
});

test("lead editor and list have responsive in-flow card layout with compact radius",()=>{
 let editorGrid,editorMobile,tableMobile;
 styles.walkRules(rule=>{
  if(rule.selectors.includes(".lead-editor-layout"))rule.walkDecls("grid-template-columns",decl=>{if(rule.parent.type==="root")editorGrid=decl.value;else editorMobile=decl.value;});
  if(rule.selectors.includes(".lead-table tr")&&rule.parent.type==="atrule")rule.walkDecls("grid-template-columns",decl=>{tableMobile=decl.value;});
  if(rule.selectors.some(selector=>selector.startsWith(".lead-editor-")))rule.walkDecls("position",decl=>assert.notEqual(decl.value,"fixed"));
 });
 assert.equal(editorGrid,"minmax(0,1.65fr) minmax(275px,1fr)");
 assert.equal(editorMobile,"minmax(0,1fr)");
 assert.equal(tableMobile,"minmax(0,1fr)");
});

test("lead editor offers save and cancel at both ends and restores list position after leaving",()=>{
 assert.match(editor,/lead-editor-top-actions[\s\S]*?onClick=\{onCancel\}>Cancelar[\s\S]*?form="lead-editor-form"[\s\S]*?Salvar lead/);
 assert.match(editor,/lead-editor-footer[\s\S]*?onClick=\{onCancel\}>Cancelar[\s\S]*?type="submit"[\s\S]*?Salvar lead/);
 assert.match(manager,/useLayoutEffect\(\(\)=>\{[\s\S]*?window.scrollTo\(\{top:view==="list"\?listScroll.current:0,behavior:"instant"\}\)/);
 assert.match(manager,/if\(view==="list"\)listScroll.current=window.scrollY/);
});
