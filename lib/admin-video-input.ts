import {LISTING_IMAGE_PLACEHOLDER} from './listing-images';
import {normalizeVideoContacts} from './video-contacts';
import {normalizeStoredListingDescription,plainListingDescription} from './listing-description';
export function validVideoMediaUrl(value:string,kind:'video'|'image'){
 if(!value)return kind==='image';
 if(/^\/videos\/itatiaia-(sport-e-cia|plataforma-do-carro|multiodonto|osaka)-(full-v2\.mp4|poster\.webp)$/.test(value))return kind==='video'?value.endsWith('.mp4'):value.endsWith('.webp');
 if(kind==='image'&&value===LISTING_IMAGE_PLACEHOLDER)return true;
 if(/^\/api\/media\/video-[a-f0-9-]+\.(mp4|webm)$/i.test(value))return kind==='video';
 if(/^\/api\/media\/video-[a-f0-9-]+\.(jpg|png|webp)$/i.test(value))return kind==='image';
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}
}
export function normalizeAdminVideoInput(raw:Record<string,unknown>,catalog:Array<{name:string;subs:string[]}>){
 const title=String(raw.title||'').trim(),rawDescription=String(raw.description||'').trim();
 if(rawDescription.length>160000)throw new Error('A descrição deve ter no máximo 20.000 caracteres.');
 const description=normalizeStoredListingDescription(rawDescription);
 const videoUrl=String(raw.videoUrl||'').trim(),thumbnailUrl=String(raw.thumbnailUrl||'').trim();
 const category=String(raw.category||''),subcategory=String(raw.subcategory||'');
 if(title.length<3||title.length>220)throw new Error('Informe um título entre 3 e 220 caracteres.');
 if(plainListingDescription(description).length>20000||description.length>160000)throw new Error('A descrição deve ter no máximo 20.000 caracteres.');
 if(!validVideoMediaUrl(videoUrl,'video'))throw new Error('Envie um vídeo ou informe uma URL HTTPS válida.');
 if(!validVideoMediaUrl(thumbnailUrl,'image'))throw new Error('Informe uma capa válida.');
 const parent=catalog.find(item=>item.name===category);
 if(category&&!parent||subcategory&&(!parent||!Array.isArray(parent.subs)||!parent.subs.includes(subcategory)))throw new Error('Categoria ou subcategoria inválida.');
 const status=raw.status===undefined?'active':String(raw.status);
 if(!['active','inactive'].includes(status))throw new Error('Status inválido.');
 const userId=Number(raw.userId);if(!Number.isSafeInteger(userId)||userId<=0)throw new Error("Selecione o usuário responsável pelo vídeo.");
 const contractAmountCents=raw.contractAmountCents===undefined?undefined:raw.contractAmountCents===null||raw.contractAmountCents===''?null:Number(raw.contractAmountCents);
 if(contractAmountCents!==undefined&&contractAmountCents!==null&&(!Number.isSafeInteger(contractAmountCents)||contractAmountCents<0||contractAmountCents>10000000000))throw new Error('Valor contratado inválido.');
 const contractDate=(value:unknown)=>{if(value===undefined)return undefined;if(value===null||value==='')return null;if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))throw new Error('Data da contratação inválida.');return new Date(value).toISOString();};
 const contractStartsAt=contractDate(raw.contractStartsAt),contractEndsAt=contractDate(raw.contractEndsAt);
 if(contractEndsAt&&Date.parse(contractEndsAt)<=Date.parse(contractStartsAt||new Date().toISOString()))throw new Error('O fim da contratação deve ser posterior ao início.');
 const videoContacts=raw.videoContacts===undefined?undefined:normalizeVideoContacts(raw.videoContacts);
 return {userId,title,description,category,subcategory,videoUrl,thumbnailUrl,status,videoContacts,videoType:videoUrl.startsWith('/api/media/')?'upload':String(raw.videoType||'url'),contractAmountCents,contractStartsAt,contractEndsAt,contractPaid:raw.contractPaid===undefined?undefined:raw.contractPaid===true};
}
export async function requireStoredVideoMedia(input:{videoUrl:string;thumbnailUrl:string},bucket:R2Bucket){
 for(const path of [input.videoUrl,input.thumbnailUrl]){
  if(!path.startsWith('/api/media/'))continue;
  const object=await bucket.get(decodeURIComponent(path.slice('/api/media/'.length)));
  if(!object)throw new Error('Arquivo não encontrado. Envie o vídeo ou a capa novamente.');
  void object.body?.cancel().catch(()=>undefined);
 }
}
