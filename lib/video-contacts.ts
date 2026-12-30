export const videoContactFields=["phone","whatsapp","website","facebook","instagram","telegram"] as const;
export type VideoContactField=typeof videoContactFields[number];
export type VideoContacts=Record<VideoContactField,string>;
export const videoContactLabels:Record<VideoContactField,string>={phone:"Telefone",whatsapp:"WhatsApp",website:"Site",facebook:"Facebook",instagram:"Instagram",telegram:"Telegram"};
const keys:Record<VideoContactField,string>={phone:"videoContactPhone",whatsapp:"videoContactWhatsapp",website:"videoContactWebsite",facebook:"videoContactFacebook",instagram:"videoContactInstagram",telegram:"videoContactTelegram"};
export function emptyVideoContacts():VideoContacts{return {phone:"",whatsapp:"",website:"",facebook:"",instagram:"",telegram:""};}
function localPhone(value:string){let digits=value.replace(/\D/g,"");if(digits.startsWith("55")&&(digits.length===12||digits.length===13))digits=digits.slice(2);return digits;}
export function maskVideoPhone(value:string){
 const digits=localPhone(value).slice(0,11);
 if(digits.length<=2)return digits?("("+digits):"";
 const rest=digits.slice(2),split=digits.length===11?5:4;
 return "("+digits.slice(0,2)+") "+rest.slice(0,split)+(rest.length>split?"-"+rest.slice(split):"");
}
function normalizeField(field:VideoContactField,value:unknown){
 const raw=typeof value==="string"?value.trim():"";
 if(!raw)return "";
 if(field==="phone"||field==="whatsapp"){
  if(!/^[+\d\s().-]+$/.test(raw))throw new Error("Informe um "+videoContactLabels[field]+" com DDD válido.");
  const digits=localPhone(raw);
  if(!/^[1-9]\d[2-9]\d{7,8}$/.test(digits))throw new Error("Informe um "+videoContactLabels[field]+" com DDD e 10 ou 11 dígitos.");
  return digits;
 }
 if(raw.length>500||/[\s\\\u0000-\u001f]/.test(raw))throw new Error("Informe o link válido de "+videoContactLabels[field]+".");
 let url:URL;
 try{url=new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw)?raw:"https://"+raw);}catch{throw new Error("Informe o link completo de "+videoContactLabels[field]+".");}
 if(url.protocol!=="https:"||url.username||url.password||!url.hostname.includes("."))throw new Error("Use uma URL HTTPS válida para "+videoContactLabels[field]+".");
 const host=url.hostname.toLowerCase().replace(/^www\./,"");
 if(field==="facebook"&&!["facebook.com","m.facebook.com","fb.com"].includes(host)||field==="instagram"&&host!=="instagram.com"||field==="telegram"&&!["t.me","telegram.me"].includes(host))throw new Error("Use o domínio oficial de "+videoContactLabels[field]+".");
 return url.href;
}
export function normalizeVideoContacts(raw:unknown):VideoContacts{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("Contatos do vídeo inválidos.");
 const data=raw as Record<string,unknown>,out=emptyVideoContacts();
 for(const k of videoContactFields){if(data[k]!==undefined&&typeof data[k]!=="string")throw new Error("Contato inválido: "+videoContactLabels[k]);out[k]=normalizeField(k,data[k]);}
 return out;
}
export function readVideoContacts(attributes:Record<string,unknown>|undefined):VideoContacts{
 const out=emptyVideoContacts();
 for(const field of videoContactFields){try{out[field]=normalizeField(field,attributes?.[keys[field]]);}catch{/* Ignore historical malformed fields. */}}
 return out;
}
export function videoContactAttributes(contacts:VideoContacts|undefined):Record<string,string>{
 if(contacts===undefined)return {};
 return Object.fromEntries(videoContactFields.map(field=>[keys[field],contacts[field]]));
}
export function videoContactLinks(attributes:Record<string,unknown>|undefined){
 const contacts=readVideoContacts(attributes);
 return videoContactFields.flatMap(field=>{
  const value=contacts[field];if(!value)return [];
  return [{field,label:videoContactLabels[field],href:field==="phone"?"tel:+55"+value:field==="whatsapp"?"https://wa.me/55"+value:value,external:field!=="phone"}];
 });
}
