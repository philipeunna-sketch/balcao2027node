import { fromApi, type PortalListing } from "../app/listing-presentation";
import type { PublicListing } from "../db/public-listings";

import {shuffleHome} from "./home-random";
export {shuffleHome} from "./home-random";

export function latestHomeListings(data: PublicListing[]) {
  const rows = [...new Map(data.map(item => [item.id, item])).values()];
  return rows.map(fromApi).filter(item => item.images?.length && item.status !== "video-static")
    .sort((a, b) => (Date.parse(b.createdAt || "") || 0) - (Date.parse(a.createdAt || "") || 0));
}

export function selectHomeCatalog(data: PublicListing[],railLimit=6,random=Math.random) {
  const latest = latestHomeListings(data);
  return {
    mobile: shuffleHome(latest,random).slice(0, 20),
    total: latest.length,
    realEstate: shuffleHome(latest.filter(item => item.category === "Imóveis"),random).slice(0,railLimit),
    vehicles: shuffleHome(latest.filter(item => item.category === "Veículos"),random).slice(0,railLimit),
  };
}

export type HomeCatalogSelection = ReturnType<typeof selectHomeCatalog>;

// Only ship fields that the homepage cards actually render.
export function compactHomeCard(item:PortalListing):PortalListing{
 const attributes=Object.fromEntries(Object.entries(item.attributes||{}).filter(([key])=>["bedrooms","area","parkingSpaces","mileage","transmission","durationLabel"].includes(key)));
 return {id:item.id,slug:item.slug,url:item.url,title:item.title,category:item.category,subcategory:item.subcategory,
  location:item.location,price:item.price,priceLabel:item.priceLabel,image:item.image,age:item.age,description:"",
  attributes,images:item.images,featured:item.featured,storeListing:item.storeListing,status:item.status,
  publicationType:item.publicationType,featuredPlan:item.featuredPlan,createdAt:item.createdAt,videoUrl:item.videoUrl,
  vehicle:item.vehicle?.year?{year:item.vehicle.year}:undefined};
}
export function compactHomeCatalog(data:PublicListing[]){
 const selected=selectHomeCatalog(data,18);
 return {total:selected.total,mobile:selected.mobile.map(compactHomeCard),realEstate:selected.realEstate.map(compactHomeCard),vehicles:selected.vehicles.map(compactHomeCard)};
}
