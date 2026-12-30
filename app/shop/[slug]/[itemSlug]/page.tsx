import type {Metadata} from "next";
import {cache} from "react";
import {notFound,permanentRedirect} from "next/navigation";
import {resolvePublicStoreDetail} from "../../../../db/public-store-detail";
import {SITE_URL} from "../../../../lib/site-url";
import {plainListingDescription} from "../../../../lib/listing-description";
import {listingCoverImage,normalizeListingImages} from "../../../../lib/listing-images";
import {demoStoreItemImage} from "../../../../lib/demo-store-item";
import StoreRelatedOffers from "../../../loja/[slug]/anuncio/[listingId]/store-related-offers";
import StoreListingView from "../../../loja/[slug]/anuncio/[listingId]/store-details";

export const dynamic="force-dynamic";
type Props={params:Promise<{slug:string;itemSlug:string}>};
const resolve=cache(resolvePublicStoreDetail);
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug,itemSlug}=await params;
 const result=await resolve(slug,itemSlug);
 if(!result)return {title:"Anúncio não encontrado | Jornal Balcão",robots:{index:false,follow:false}};
 const {store,listing,path}=result,canonical=new URL(path,SITE_URL).href;
 const title=listing.title+" | "+store.name+" | Jornal Balcão",description=store.isDemo?"Anúncio demonstrativo sem oferta comercial.":plainListingDescription(listing.description).slice(0,220);
 let images:unknown[]=[];try{const parsed=JSON.parse(listing.imagesJson||"[]");if(Array.isArray(parsed))images=parsed;}catch{}
 const image=store.isDemo?demoStoreItemImage(listing):listingCoverImage(listing.coverImage,normalizeListingImages(images))||"/logo-balcao.jpg";
 return {title,description,alternates:{canonical},robots:{index:!store.isDemo,follow:!store.isDemo},openGraph:{type:"website",locale:"pt_BR",title,description,url:canonical,images:[new URL(image,SITE_URL).href]},twitter:{card:"summary_large_image",title,description,images:[new URL(image,SITE_URL).href]}};
}
export default async function StoreDetailPage({params}:Props){
 const {slug,itemSlug}=await params;
 const result=await resolve(slug,itemSlug);
 if(!result)notFound();
 if(result.path!=="/shop/"+encodeURIComponent(slug)+"/"+encodeURIComponent(itemSlug))permanentRedirect(result.path);
 return <StoreListingView store={result.store} listing={result.listing} canonicalPath={result.path} relatedCards={<StoreRelatedOffers key={result.path} storeSlug={result.store.slug} itemSlug={itemSlug}/> }/>;
}
