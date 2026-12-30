"use client";
import {useEffect,useRef,useState} from "react";
import {shouldLoadNearViewport} from "../lib/near-viewport";

export function useNearViewport<T extends HTMLElement>(enabled=true,margin=320){
 const ref=useRef<T>(null);
 const [active,setActive]=useState(false);
 useEffect(()=>{
  const node=ref.current;if(!enabled||active||!node)return;
  let frame=0,done=false;
  let observer:IntersectionObserver|undefined;
  const cleanup=()=>{observer?.disconnect();window.removeEventListener("scroll",schedule);window.removeEventListener("resize",schedule);if(frame)cancelAnimationFrame(frame);};
  function check(){
   frame=0;if(done)return;
   if(shouldLoadNearViewport(node!.getBoundingClientRect(),window.innerHeight,window.scrollY,margin)){
    done=true;cleanup();setActive(true);
   }
  }
  function schedule(){if(!done&&!frame)frame=requestAnimationFrame(check);}
  if(typeof IntersectionObserver!=="undefined"){
   observer=new IntersectionObserver(schedule,{rootMargin:margin+"px 0px"});
   observer.observe(node);
  }
  window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",schedule);
  check();return()=>{done=true;cleanup();};
 },[enabled,active,margin]);
 return {ref,near:!enabled||active};
}
