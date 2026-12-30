/** Don't prefetch below the initial viewport until a visitor scrolls.
 * Once scrolling, request the next content slightly early to hide latency. */
export function shouldLoadNearViewport(rect:{top:number;bottom:number},height:number,scrollY:number,margin:number){
 const ahead=scrollY>0?Math.max(0,margin):0;
 return rect.bottom>rect.top&&rect.bottom>=0&&rect.top<height+ahead;
}
