// Public, non-secret Measurement IDs only; pasted JavaScript is never stored
// or executed. Google Analytics Data API credentials belong to its own module.
export type Ga4Measurements = { principal:string; mobile:string; desktop:string };
export const GA4_MEASUREMENT_ID=/^G-[A-Z0-9]{4,20}$/i;
export function validGa4Measurement(value:unknown):string {
  return typeof value==="string"&&GA4_MEASUREMENT_ID.test(value.trim())?value.trim().toUpperCase():"";
}
export function extractGa4Measurement(input:unknown):string {
  if(typeof input!=="string"||input.length>10_000)return "";
  const text=input.trim(),direct=validGa4Measurement(text);
  if(direct)return direct;
  // Recognize the data-stream ID in the official gtag loader URL and/or the
  // standard gtag('config','G-...') command. Reject conflicting IDs so no
  // second property is unexpectedly configured.
  const ids=new Set<string>();
  for(const match of text.matchAll(/https:\/\/www\.googletagmanager\.com\/gtag\/js\?[^\s"'<>]+/gi)){
    try { const url=new URL(match[0].replace(/&amp;/gi,"&")); const id=validGa4Measurement(url.searchParams.get("id")); if(id)ids.add(id); }catch{}
  }
  for(const match of text.matchAll(/\bgtag\s*\(\s*["']config["']\s*,\s*["'](G-[A-Z0-9]{4,20})["']/gi)) ids.add(match[1].toUpperCase());
  const allMentioned=new Set([...text.matchAll(/\bG-[A-Z0-9]{4,20}\b/gi)].map(match=>match[0].toUpperCase()));
  if(ids.size!==1||allMentioned.size!==1)return "";
  return [...ids][0];
}
export function ga4MeasurementsFromSettings(settings:Record<string,unknown>):Ga4Measurements {
  return {principal:validGa4Measurement(settings.google_analytics_id),mobile:validGa4Measurement(settings.google_analytics_mobile_id),desktop:validGa4Measurement(settings.google_analytics_desktop_id)};
}
export function selectGa4Measurement(config:Ga4Measurements,isMobile:boolean):string {
  return validGa4Measurement(isMobile?config.mobile:config.desktop)||validGa4Measurement(config.principal);
}
// Choose once per browser document. Mobile user-agent hints cover phones in
// landscape, iPad desktop UA and tablets; a narrow viewport is a fallback
// for devices without mobile identification. Resize does not retag a page.
export function isMobileGa4Device(input:{mobileHint?:boolean;userAgent?:string;platform?:string;maxTouchPoints?:number;narrowViewport?:boolean}):boolean {
  return input.mobileHint===true||/Android|iPhone|iPod|iPad|Windows Phone|Mobile|Tablet|Silk/i.test(input.userAgent||"")||
    (input.platform==="MacIntel"&&(input.maxTouchPoints||0)>1)||input.narrowViewport===true;
}
