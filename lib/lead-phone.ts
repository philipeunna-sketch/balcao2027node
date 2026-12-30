/** Format Brazilian numbers with DDD; leave international numbers readable. */
export function formatLeadPhone(value:string):string {
 const raw=value.replace(/\D/g,"").slice(0,15);
 if(!raw)return "";
 const hasBrazilCountry=(value.trim().startsWith("+55")||raw.length>=12&&raw.startsWith("55"));
 const digits=hasBrazilCountry?raw.slice(2):raw;
 if(digits.length>11)return "+"+raw;
 const prefix=hasBrazilCountry?"+55 ":"";
 if(digits.length<=2)return prefix+(digits?"("+digits:"");
 const local=digits.slice(2);
 const split=local.length===9?5:4;
 return prefix+"("+digits.slice(0,2)+") "+local.slice(0,split)+(local.length>split?"-"+local.slice(split):"");
}
export function leadWhatsappUrl(value:string):string|null {
 const digits=value.replace(/\D/g,"");
 if(digits.length===10||digits.length===11)return "https://wa.me/55"+digits;
 if(digits.startsWith("55")&&(digits.length===12||digits.length===13))return "https://wa.me/"+digits;
 return null;
}
