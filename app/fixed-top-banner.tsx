"use client";
import {usePathname} from "next/navigation";
import BannerSlot from "./banner-slot";
type Props={previous?:{desktop:string;mobile:string}};
export default function FixedTopBanner({previous}:Props){
 const pathname=usePathname();
 if(!pathname)return null;
 const locations=previous??(pathname==="/"?{desktop:"HOME_TOP",mobile:"HOME_MOBILE_TOP"}:null);
 if(!locations)return null;
 return <div className="page-shell bp-home-shell"><BannerSlot placement={locations.desktop} mobilePlacement={locations.mobile} className="fixed-top-banner managed-top-banner" priority/></div>;
}
