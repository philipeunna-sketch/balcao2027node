import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

const url=source=>"data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const react=new URL("../node_modules/react/index.js",import.meta.url).href;
const jsxRuntime=new URL("../node_modules/react/jsx-runtime.js",import.meta.url).href;
const icons=url("export const Check=()=>null,ChevronLeft=()=>null;");
function compile(file,replacements){
 let src=readFileSync(new URL(file,import.meta.url),"utf8").replace(/import "\.\/admin-advertiser-profile\.css";/g,"");
 const imports={...replacements,react,"lucide-react":icons};
 for(const [path,module] of Object.entries(imports))src=src.replace('from "'+path+'"','from '+JSON.stringify(module));
 return url(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace('from "react/jsx-runtime"','from '+JSON.stringify(jsxRuntime)));
}
const profileFields=url("import {jsx} from "+JSON.stringify(jsxRuntime)+";export function PublicProfileFields({fields}){return jsx('div',{children:fields.join(',')})}");
const profileImage=url("export const createProfilePreview=()=>'',uploadProfileImage=async()=>'',validateProfileImage=()=>'';");
const storeSummary=url("import {jsx} from "+JSON.stringify(jsxRuntime)+";export function AdminStoreSummary(){return jsx('section',{children:'Loja virtual'})}");
const profileUrl=compile("../app/admin/admin-advertiser-profile.tsx",{"../../lib/public-profile":new URL("../lib/public-profile.ts",import.meta.url).href,"../public-profile-editor":profileFields,"../profile-image-client":profileImage,"./store-manager":storeSummary,"./customer-welcome-email":url("export default function Welcome(){return null}"),"../default-avatar-picker":url("export default function Picker(){return null}"),"../../lib/avatar-defaults":url('export const DEFAULT_AVATAR="/assets/avatars/neutral-user-v3.svg"')});
const fichaUrl=compile("../app/admin/user-content-manager.tsx",{"./admin-advertiser-profile":profileUrl,"./store-manager":storeSummary,"./banners-manager":url("export default function Banners(){return null;}"),"./videos-manager":url("export default function Videos(){return null;}"),"./user-history":url("export default function History(){return null;}")});
const user={id:"customer-1",name:"Ana",email:"ana@example.org",status:"Ativo",accountType:"particular",planName:"Plano Gratuito",adLimit:10,activeAds:2};
const callbacks={onEdit(){},onCancel(){},onClose(){},onStatusChange(){}};

test("dedicated profile editor includes real user data, public contacts, photo and three independent switches with top/bottom save and cancel",async()=>{
 const {default:Profile}=await import(profileUrl);
 const html=renderToStaticMarkup(createElement(Profile,{user,...callbacks}));
 for(const title of ["Dados públicos do anunciante","Contatos e redes sociais","Foto pública do perfil","Verificações administrativas","Dados da conta","Loja virtual","Plano e anúncios"])assert.ok(html.includes(title),title);
 for(const label of ["E-mail verificado","WhatsApp verificado","Perfil verificado"])assert.ok(html.includes(label),label);
 assert.match(html,/phone,whatsapp,website,instagram,facebook,linkedin/);
 assert.match(html,/Plano Gratuito/);assert.match(html,/10 anúncios/);
 assert.equal((html.match(/>Salvar perfil<\/button>/g)||[]).length,2);
 assert.equal((html.match(/>Cancelar<\/button>/g)||[]).length,2);
 assert.match(html,/type="submit" form="admin-advertiser-profile-1"/);
 assert.equal((html.match(/<form\b/g)||[]).length,1);assert.doesNotMatch(html,/aria-modal|role="dialog"/);
});
test("advertiser record opens with public-profile tab selected and parent list remains mounted but hidden",async()=>{
 const {default:Ficha}=await import(fichaUrl);
 const html=renderToStaticMarkup(createElement(Ficha,{user,...callbacks}));
 assert.match(html,/aria-pressed="true"[^>]*>Perfil público<\/button>/);
 assert.match(html,/Editar perfil público/);
 const dashboard=readFileSync(new URL("../app/admin/dashboard-client.tsx",import.meta.url),"utf8");
 assert.match(dashboard,/hidden=\{userFormOpen\|\|Boolean\(managedContentUser\)\}/);
 assert.match(dashboard,/openManagedContent\(user,"perfil"\)/);assert.match(dashboard,/CUSTOMER_TABS\[adminRoute.customerTab/);
 assert.doesNotMatch(dashboard,/existingPublicProfile=\{editingUser\?<PublicProfileEditor/);
 assert.match(dashboard,/scrollIntoView\(\{ behavior: "auto", block: "start" \}\)/);
});
