export type AdSenseUnit={client:string;slot:string;format:"auto"|"rectangle"|"horizontal"|"vertical";responsive:boolean};
const formats=new Set(["auto","rectangle","horizontal","vertical"]);
const clientPattern=/^ca-pub-\d{10,30}$/;
const slotPattern=/^\d{5,30}$/;
export function validAdSenseUnit(value:unknown):AdSenseUnit|null{
 if(!value||typeof value!=="object")return null;
 const {client,slot,format,responsive}=value as Partial<AdSenseUnit>;
 if(typeof client!=="string"||!clientPattern.test(client)||typeof slot!=="string"||!slotPattern.test(slot)||typeof format!=="string"||!formats.has(format)||typeof responsive!=="boolean")return null;
 return {client,slot,format:format as AdSenseUnit["format"],responsive};
}
export function legacyAdSenseUnit(banner:{type?:string;adsenseClient?:string;adsenseSlot?:string}):AdSenseUnit|null{
 return banner.type==="adsense"?validAdSenseUnit({client:banner.adsenseClient,slot:banner.adsenseSlot,format:"auto",responsive:true}):null;
}
// Select one final unit, preferring the global code. Do not rotate or duplicate
// historical AdSense campaign rows.
export function finalAdSenseUnit(global:AdSenseUnit|null,legacy:Array<{type?:string;adsenseClient?:string;adsenseSlot?:string}>):AdSenseUnit|null{
 return validAdSenseUnit(global)||legacy.map(legacyAdSenseUnit).find(Boolean)||null;
}

export const bannerPresentationId=(banner:{id:string;updatedAt:string})=>banner.id+":"+banner.updatedAt;
export function nextUnplayedBanner<T extends {id:string;updatedAt:string}>(banners:T[],played:string[]):T|undefined{
 return banners.find(banner=>!played.includes(bannerPresentationId(banner)));
}
