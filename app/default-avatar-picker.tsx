"use client";
import {AVATAR_OPTIONS,DEFAULT_AVATAR,canonicalAvatarUrl} from "../lib/avatar-defaults";
import "./default-avatar-picker.css";

export default function DefaultAvatarPicker({value,onChange,disabled=false,description="Clique em uma das três miniaturas. Você poderá trocar a imagem depois."}:{value:string;onChange:(url:string)=>void;disabled?:boolean;description?:string}){
 const canonical=canonicalAvatarUrl(value);
 const chosen=AVATAR_OPTIONS.some(item=>item.url===canonical)?canonical:value?"":DEFAULT_AVATAR;
 return <fieldset className="bx-default-avatar-picker" disabled={disabled}>
  <legend>Avatares padrão</legend><p>{description}</p>
  <div className="bx-default-avatar-grid">{AVATAR_OPTIONS.map(item=><button type="button" key={item.id} aria-pressed={chosen===item.url} disabled={disabled} onClick={()=>onChange(item.url)}><img src={item.url} width={64} height={64} alt=""/><span>{item.id==="neutral"?"Neutro (padrão)":item.label}</span></button>)}</div>
 </fieldset>;
}
