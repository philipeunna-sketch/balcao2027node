"use client";
import {createAdminHistory,readAdminRoute,type AdminHistoryController,type AdminRoute} from "../../lib/admin-history";
const editorSelector=".content-editor-page,.bp-editor-page,.au-editor-page,.au-profile-editor,.cew-page";
let controller:AdminHistoryController|null=null;
const dirtyEditors=new Set<HTMLElement>();
let listeningUnload=false;
const visible=(node:HTMLElement)=>node.isConnected&&!node.closest("[hidden]")&&node.getClientRects().length>0;
export function hasUnsavedAdminChanges(){
 for(const node of dirtyEditors)if(!node.isConnected)dirtyEditors.delete(node);
 return [...dirtyEditors].some(visible);
}
function beforeUnload(event:BeforeUnloadEvent){if(hasUnsavedAdminChanges()){event.preventDefault();event.returnValue="";}}
function listenUnload(){if(!listeningUnload){window.addEventListener("beforeunload",beforeUnload);listeningUnload=true;}}
export function markAdminEditorDirty(target?:Element|null){
 if(typeof document==="undefined")return;
 const scope=target?.closest<HTMLElement>(editorSelector)||[...document.querySelectorAll<HTMLElement>(editorSelector)].find(visible);
 const node=(scope&&target?.closest<HTMLFormElement>("form"))||scope;
 if(node){dirtyEditors.add(node);listenUnload();}
}
export function clearAdminDirty(target?:Element|null){if(target){for(const node of dirtyEditors)if(node===target||target.contains(node)||node.contains(target))dirtyEditors.delete(node);}else dirtyEditors.clear();if(listeningUnload&&!dirtyEditors.size){window.removeEventListener("beforeunload",beforeUnload);listeningUnload=false;}}
export function confirmAdminDiscard(){
 if(!hasUnsavedAdminChanges())return true;
 if(!window.confirm("Existem alterações não salvas. Deseja descartá-las e sair desta tela?"))return false;
 clearAdminDirty();return true;
}
export function installAdminNavigation(onRoute:(route:AdminRoute)=>void){
 controller?.dispose();
 const next=createAdminHistory(window,onRoute,hasUnsavedAdminChanges,clearAdminDirty);
 controller=next;
 const input=(event:Event)=>{
  const element=event.target;
  if(!(element instanceof HTMLElement)||!element.matches("input,select,textarea,[contenteditable=true]"))return;
  if(element instanceof HTMLInputElement&&(element.readOnly||element.type==="search"||element.type==="hidden"||element.type==="button"))return;
  const scope=element.closest<HTMLElement>(editorSelector);
  if(scope&&element.closest("form"))markAdminEditorDirty(element);
 };
 const cancelEditor=(event:MouseEvent)=>{
  const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>("button"):null;
  if(!button||button.type!=="button"||button.disabled||!button.closest(editorSelector))return;
  if(!button.matches(".content-editor-back,.bp-editor-back,.cew-back,.au-back")&&button.textContent?.trim()!=="Cancelar")return;
  if(!confirmAdminDiscard()){event.preventDefault();event.stopImmediatePropagation();}
 };
 const internalLink=(event:MouseEvent)=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  const a=(event.target instanceof Element?event.target.closest<HTMLAnchorElement>("a[href]"):null);
  if(!a||a.target&&a.target!=="_self"||a.hasAttribute("download"))return;
  const url=new URL(a.href,window.location.href);
  if(url.origin!==window.location.origin||url.pathname.replace(/\/$/,"")!=="/admin")return;
  event.preventDefault();next.navigate(readAdminRoute(url));
 };
 document.addEventListener("input",input,true);document.addEventListener("change",input,true);
 document.addEventListener("click",internalLink);document.addEventListener("click",cancelEditor,true);
 return ()=>{next.dispose();if(controller===next)controller=null;document.removeEventListener("input",input,true);document.removeEventListener("change",input,true);document.removeEventListener("click",internalLink);document.removeEventListener("click",cancelEditor,true);clearAdminDirty();};
}
export function navigateAdmin(route:AdminRoute){return controller?.navigate(route)??false;}
export function closeAdminRoute(route:AdminRoute,alreadySaved=false){return controller?.close(route,alreadySaved)??false;}
