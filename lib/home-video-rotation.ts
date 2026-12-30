export type VideoRotationState = {order:string[];cursor:number};
export function nextHomeVideos(ids:string[], previous:unknown, size=4, random= Math.random) {
  const available=[...new Set(ids)];
  const saved=previous as Partial<VideoRotationState>|null;
  const order=Array.isArray(saved?.order)?[...new Set(saved.order.filter(id=>typeof id==='string'&&available.includes(id)))]:[];
  const added=available.filter(id=>!order.includes(id));
  // Shuffle only new entries; preserve the cycle across reloads so none are starved.
  for(let i=added.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[added[i],added[j]]=[added[j],added[i]];}
  const oldAnchor=Array.isArray(saved?.order)&&Number.isInteger(saved?.cursor)?saved.order[saved!.cursor!]:undefined;
  order.push(...added);
  const cursor=oldAnchor&&order.includes(oldAnchor)?order.indexOf(oldAnchor):0;
  const count=Math.min(Math.max(0,Math.trunc(size)),order.length);
  const visible=Array.from({length:count},(_,i)=>order[(cursor+i)%order.length]);
  return {visible,state:{order,cursor:order.length?(cursor+(order.length>count?count:1))%order.length:0}};
}
