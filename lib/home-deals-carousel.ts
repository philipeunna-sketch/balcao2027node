export const HOME_DEALS_LIMIT=12;
// Each arrow advances the number of full cards that fit in the viewport; wrap at either edge.
export function carouselTarget(left:number,view:number,content:number,step:number,direction:-1|1){
 const max=Math.max(0,content-view);
 if(!Number.isFinite(step)||step<=0||max<=2)return 0;
 if(direction===1&&left>=max-2)return 0;
 if(direction===-1&&left<=2)return max;
 const page=Math.max(1,Math.round(view/step))*step;
 return Math.max(0,Math.min(max,left+direction*page));
}

// Old offers always used their own actual highlight deadline. New ones may
// intentionally disable the timer and remain eligible until unpublished.
export function homeDealEligible(offer:{countdownEnabled?:boolean;highlightUntil?:string|null},at:number){
 if(offer.countdownEnabled===false)return true;
 const deadline=Date.parse(offer.highlightUntil||"");
 return Number.isFinite(deadline)&&deadline>at;
}

// Draw a random sample from both sources, not only from the newest affiliate list.
// At least one shop card is included in the first desktop row when available.
export function mixHomeOffers<T extends {publishMode?:string}>(items:T[],limit=HOME_DEALS_LIMIT,random=Math.random){
 if(limit<=0)return [];
 const shuffle=(values:T[])=>{const result=values.slice();for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}return result;};
 const shops=shuffle(items.filter(i=>i.publishMode==="store")),regular=shuffle(items.filter(i=>i.publishMode!=="store"));
 if(!shops.length||!regular.length)return shuffle(items).slice(0,limit);
 const take=Math.min(shops.length,Math.max(1,Math.ceil(limit/3))),selected=[...shops.slice(0,take),...regular.slice(0,limit-take)];
 const remaining=limit-selected.length;if(remaining>0)selected.push(...shops.slice(take,take+remaining));
 const mixed=shuffle(selected);const first=Math.min(6,mixed.length);
 if(first>0&&!mixed.slice(0,first).some(i=>i.publishMode==="store")){const index=mixed.findIndex(i=>i.publishMode==="store");if(index>=0){const target=Math.floor(random()*first);[mixed[index],mixed[target]]=[mixed[target],mixed[index]];}}
 return mixed;
}
