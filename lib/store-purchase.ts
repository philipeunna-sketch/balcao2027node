/** A store may publish ordinary classifieds or product details with an
 * optional external purchase link. Its institutional site is not a checkout. */
export function storePurchaseLink(mode:unknown,externalUrl:unknown):string {
 if(mode!=="affiliate"||typeof externalUrl!=="string"||!/^https:\/\//i.test(externalUrl.trim())||externalUrl.length>2048||/[\u0000-\u0020\u007f]/.test(externalUrl.trim()))return "";
 try{
  const url=new URL(externalUrl.trim());
  if(url.protocol!=="https:"||url.username||url.password||!url.hostname.includes(".")||url.port||/^(?:\d+\.){3}\d+$|^\[|(?:^|\.)(?:localhost|local|internal|invalid|test|lan)$/i.test(url.hostname))return "";
  return url.href;
 }catch{return "";}
}
