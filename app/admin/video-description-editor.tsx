"use client";
import {useEffect,useId,useRef,useState} from "react";
import {formatListingDescription,plainListingDescription} from "../../lib/listing-description";
import "./video-manager.css";

const commands=[
 {label:"Negrito",name:"bold",symbol:<strong>B</strong>},
 {label:"Itálico",name:"italic",symbol:<em>I</em>},
 {label:"Sublinhado",name:"underline",symbol:<u>S</u>},
 {label:"Alinhar à esquerda",name:"justifyLeft",symbol:"☰ ←"},
 {label:"Centralizar",name:"justifyCenter",symbol:"☰"},
 {label:"Alinhar à direita",name:"justifyRight",symbol:"→ ☰"},
 {label:"Lista com marcadores",name:"insertUnorderedList",symbol:"• Lista"},
 {label:"Lista numerada",name:"insertOrderedList",symbol:"1. Lista"}
] as const;
const MAX=20000,MAX_MARKUP=160000;

export default function VideoDescriptionEditor({value,onChange,disabled=false}:{value:string;onChange:(html:string)=>void;disabled?:boolean}){
 const id=useId(),editor=useRef<HTMLDivElement>(null),saved=useRef<Range|null>(null),latest=useRef<string|null>(null),validHtml=useRef("");
 const [notice,setNotice]=useState("");
 const count=plainListingDescription(value).length;
 useEffect(()=>{if(!editor.current||latest.current===value)return;const html=formatListingDescription(value);editor.current.innerHTML=html;validHtml.current=html;latest.current=value;saved.current=null;},[value]);
 function remember(){
  const current=window.getSelection();if(current?.rangeCount&&editor.current?.contains(current.anchorNode)&&editor.current?.contains(current.focusNode))saved.current=current.getRangeAt(0).cloneRange();
 }
 function focusSelection(){
  const target=editor.current;if(!target)return;
  target.focus();
  if(saved.current&&target.contains(saved.current.commonAncestorContainer)){const current=window.getSelection();if(current)try{current.removeAllRanges();current.addRange(saved.current);}catch{/* current cursor */}}
 }
 function sync(){
  const node=editor.current;if(!node||disabled)return;
  const html=formatListingDescription(node.innerHTML),text=plainListingDescription(html);
  if(text.length>MAX||html.length>MAX_MARKUP){
   node.innerHTML=validHtml.current;const range=document.createRange();range.selectNodeContents(node);range.collapse(false);const current=window.getSelection();current?.removeAllRanges();current?.addRange(range);remember();setNotice("Limite de 20.000 caracteres atingido.");return;
  }
  const next=text?html:"";
  validHtml.current=next;latest.current=next;onChange(next);remember();setNotice("");
 }
 function command(name:string){if(disabled)return;focusSelection();document.execCommand(name,false);sync();}
 function insertPlain(text:string){
  if(disabled)return;
  const current=window.getSelection(),selected=current&&editor.current?.contains(current.anchorNode)?current.toString().length:0;
  const capacity=Math.max(0,MAX-count+selected),plain=text.slice(0,capacity);
  if(!document.execCommand("insertText",false,plain)&&current?.rangeCount&&editor.current?.contains(current.anchorNode)){
   const range=current.getRangeAt(0);range.deleteContents();const node=document.createTextNode(plain);range.insertNode(node);range.setStartAfter(node);range.collapse(true);current.removeAllRanges();current.addRange(range);
  }
  sync();if(plain.length<text.length)setNotice("O texto foi limitado a 20.000 caracteres.");
 }
 return <div className="video-rich-description">
  <strong id={id+"-label"}>Descrição</strong>
  <div className="video-rich-toolbar" role="group" aria-label="Formatar descrição do vídeo">{commands.map(commandItem=><button key={commandItem.name} title={commandItem.label} aria-label={commandItem.label} type="button" disabled={disabled} onMouseDown={event=>event.preventDefault()} onClick={()=>command(commandItem.name)}>{commandItem.symbol}</button>)}</div>
  <div ref={editor} id={id} className="video-rich-editable" role="textbox" aria-multiline="true" aria-labelledby={id+"-label"} aria-describedby={id+"-help"} aria-disabled={disabled} tabIndex={disabled?-1:0} contentEditable={!disabled} data-placeholder="Descreva o conteúdo do vídeo" suppressContentEditableWarning onInput={sync} onKeyUp={remember} onMouseUp={remember} onBlur={remember} onDrop={event=>event.preventDefault()} onPaste={event=>{event.preventDefault();insertPlain(event.clipboardData.getData("text/plain"));}}/>
  <small id={id+"-help"}>{count.toLocaleString("pt-BR")} / 20.000 caracteres. A colagem insere apenas texto sem formatação.</small>
  {notice&&<small role="status" className="video-rich-notice">{notice}</small>}
 </div>;
}
