import {imageVariant,responsiveImageSet} from "./responsive-image";
export type GalleryImageMode="main"|"thumb"|"lightbox";
type RequestPlan={src:string;avifSet?:string;webpSet?:string;sizes?:string};
const plans={
 main:{width:800,widths:[480,640,800,960,1200],sizes:"(max-width: 900px) 100vw, (max-width: 1080px) calc(100vw - 386px), (max-width: 1500px) calc(100vw - 436px), 1100px"},
 thumb:{width:160,widths:[160,240],sizes:"(max-width: 900px) 72px, 96px"},
 lightbox:{width:1200,widths:[640,960,1200,1600,1920],sizes:"100vw"},
} as const;
/** Deployed R2 serves the original image even with format/w parameters.
 * Reuse the exact original across gallery sizes instead of downloading the
 * same bytes via different cache keys. Existing Unsplash resizing stays. */
export function galleryImageRequest(source:string,mode:GalleryImageMode,alternate=false):RequestPlan|null{
 const plan=plans[mode];
 if(source.startsWith("/")&&!source.startsWith("//"))return alternate?null:{src:source};
 try{
  const url=new URL(source);
  if(!["http:","https:"].includes(url.protocol))return null;
  if(url.hostname==="images.unsplash.com"&&url.protocol==="https:"){
   if(alternate)return {src:source};
   return {src:imageVariant(source,"webp",plan.width)||source,avifSet:responsiveImageSet(source,"avif",[...plan.widths]),webpSet:responsiveImageSet(source,"webp",[...plan.widths]),sizes:plan.sizes};
  }
  if(url.protocol==="https:"){
   // Direct existing origin, then existing optimizer only if hotlink fails.
   return alternate?{src:imageVariant(source,"webp",plan.width)||source}:{src:source};
  }
  if(alternate){url.protocol="https:";return {src:url.href};}
  return {src:imageVariant(source,"webp",plan.width)||source};
 }catch{return null;}
}
