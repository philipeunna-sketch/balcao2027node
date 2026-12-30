"use client";
import type {AnchorHTMLAttributes, MouseEvent} from "react";
import {recordListingClick} from "./listing-click-client";

type Props=AnchorHTMLAttributes<HTMLAnchorElement>&{href:string;listingId:string;track?:boolean};
export default function ListingDetailLink({href,listingId,track=true,onClick,onAuxClick,children,...props}:Props){
 function activate(event:MouseEvent<HTMLAnchorElement>,button:number){
  if(track&&!event.defaultPrevented&&event.nativeEvent.isTrusted&&event.button===button)recordListingClick(listingId,href);
 }
 return <a {...props} href={href} onClick={event=>{onClick?.(event);activate(event,0)}} onAuxClick={event=>{onAuxClick?.(event);activate(event,1)}}>{children}</a>;
}
