import type {StorePromoItem} from "../../db/store-promo-catalog";

import {LISTING_IMAGE_PLACEHOLDER,listingCoverImage,normalizeListingImages} from "../../lib/listing-images";
import DealImage from "../achadinhos/deal-image";
export default function StorePromotionCard({item}:{item:StorePromoItem}){
 let raw:unknown=[];try{raw=JSON.parse(item.imagesJson);}catch{}
 const images=normalizeListingImages(Array.isArray(raw)?raw:[]),image=listingCoverImage(item.coverImage,images)||LISTING_IMAGE_PLACEHOLDER;
 const price=item.priceCents==null?"Valor a combinar":(item.priceCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
 return <article className="achadinhos-offer-wrap"><a className="achadinhos-offer" href={`/shop/${encodeURIComponent(item.storeSlug)}#estoque`} aria-label={item.title+" · "+item.storeName+" · "+price}>
 <DealImage src={image} alt={item.title}/><div className="achadinhos-info"><span className="achadinhos-merchant">{item.storeName}</span><h3>{item.title}</h3><strong className="achadinhos-price">{price}</strong></div><span className="achadinhos-cta">Ver loja</span></a></article>;
}
