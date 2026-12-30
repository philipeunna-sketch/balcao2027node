"use client";

import { useState } from "react";
import { DEAL_PLACEHOLDER } from "../../lib/deals";

export default function DealImage({src,alt,className="achadinhos-image",width=240,height=240,loading="lazy"}:{src:string;alt:string;className?:string;width?:number;height?:number;loading?:"lazy"|"eager"}){
  // Track the failed URL rather than all future images in an interactive gallery.
  const [failedSrc,setFailedSrc]=useState<string|null>(null);
  return <img className={className} src={!src||failedSrc===src?DEAL_PLACEHOLDER:src} alt={alt} width={width} height={height} loading={loading} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailedSrc(src)}/>;
}
