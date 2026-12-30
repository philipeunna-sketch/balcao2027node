export type AdvertiserCardData={
 registeredSince:string;
 memberDuration:string;
 lastAccess:string;
 registeredFields:{email:boolean;phone:boolean;identity:boolean};
};
export const emptyAdvertiserCard=():AdvertiserCardData=>({registeredSince:"",memberDuration:"",lastAccess:"",registeredFields:{email:false,phone:false,identity:false}});
const months=["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
function validDate(value:unknown,now:Date){if(typeof value!=="string"||!value)return null;const time=new Date(value);return Number.isFinite(time.getTime())&&time.getTime()<=now.getTime()+60_000&&time.getUTCFullYear()>=1900?time:null;}
export function advertiserDates(createdAt:unknown,lastAccessAt:unknown,now=new Date()){
 const start=validDate(createdAt,now),access=validDate(lastAccessAt,now);
 let registeredSince="",memberDuration="",lastAccess="";
 if(start){registeredSince=months[start.getUTCMonth()]+" de "+start.getUTCFullYear();const count=Math.max(0,(now.getUTCFullYear()-start.getUTCFullYear())*12+now.getUTCMonth()-start.getUTCMonth());if(count>=12){const years=Math.floor(count/12);memberDuration=years===1?"1 ano":years+" anos";}else if(count>=1){memberDuration=count===1?"1 mês":count+" meses";}else memberDuration="Menos de 1 mês";}
 if(access){
  const dateOnly=(d:Date)=>Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
  const days=Math.max(0,Math.floor((dateOnly(now)-dateOnly(access))/86400000));
  lastAccess=days===0?"Hoje":days===1?"Há 1 dia":days<=60?"Há "+days+" dias":"Há mais de 60 dias";
 }
 return {registeredSince,memberDuration,lastAccess};
}
const states:Record<string,string>={"acre":"AC","alagoas":"AL","amapa":"AP","amazonas":"AM","bahia":"BA","ceara":"CE","distrito federal":"DF","espirito santo":"ES","goias":"GO","maranhao":"MA","mato grosso":"MT","mato grosso do sul":"MS","minas gerais":"MG","para":"PA","paraiba":"PB","parana":"PR","pernambuco":"PE","piaui":"PI","rio de janeiro":"RJ","rio grande do norte":"RN","rio grande do sul":"RS","rondonia":"RO","roraima":"RR","santa catarina":"SC","sao paulo":"SP","sergipe":"SE","tocantins":"TO"};
const norm=(x:string)=>x.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const stateCode=(x:unknown)=>typeof x==="string"?(states[norm(x)]|| (Object.values(states).includes(x.trim().toUpperCase())?x.trim().toUpperCase():"")):"";
function localityPart(x:unknown){if(typeof x!=="string")return "";const s=x.trim().replace(/\s+/g," ");return s.length<=80&&s.length>=2&&!/[\d@<>]/.test(s)&&! /^(?:rua|avenida|av\.?|rodovia|estrada|travessa|alameda|praça|praca|lote|quadra|cep|brasil|brazil)\b/i.test(s)?s:"";}
export function publicListingLocality(location:string,fields?:{city?:unknown;state?:unknown;neighborhood?:unknown}){
 let city=localityPart(fields?.city),neighborhood=localityPart(fields?.neighborhood),state=stateCode(fields?.state);
 if(!city||!state){
  const parts=location.split(",").map(s=>s.trim()).filter(s=>s&&!/^(?:Brasil|Brazil|\d{5}-?\d{3})$/i.test(s));
  for(let i=parts.length-1;i>=0;i--){
   const token=parts[i].replace(/\s+\d{5}-?\d{3}$/,"").trim();
   const dash=token.match(/^(.*?)\s+-\s+([A-Za-zÀ-ÿ ]{2,30})$/);
   const code=stateCode(dash?.[2]||token);
   if(!code)continue;
   const name=localityPart(dash?.[1]||parts[i-1]);if(!name)continue;
   state=state||code;city=city||name;
   // Only an immediately adjacent, locality-like segment may be the
   // neighborhood; never return street, number, postcode or house details.
   neighborhood=neighborhood||localityPart(parts[i-(dash?1:2)]);break;
  }
 }
 if(!city||!state)return "";
 return [neighborhood&&norm(neighborhood)!==norm(city)?neighborhood:"",city+" - "+state].filter(Boolean).join(", ");
}
