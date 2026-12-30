"use client";
import type {ReactNode} from "react";
import {recordDealAccess} from "./deal-access-client";
export default function PlacementDealLink({id,href,external,label,children,demo=false}:{id:string;href:string;external:boolean;affiliate:boolean;label:string;children:ReactNode;demo?:boolean}){
 const direct=!href.startsWith("/promocoes/");
 return <a className="placement-deal-card" href={href} target={external?"_blank":undefined} rel={external?"noopener noreferrer sponsored":undefined} aria-label={label} onClick={direct&&!demo?()=>recordDealAccess(id):undefined}>{children}</a>;
}
