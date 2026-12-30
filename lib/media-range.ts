export function mediaByteRange(header:string,size:number){
 const match=header.match(/^bytes=(\d*)-(\d*)$/);
 if(!match||!size||!match[1]&&!match[2])return null;
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
 const end=match[1]&&match[2]?Math.min(Number(match[2]),size-1):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start||!match[1]&&Number(match[2])===0)return null;
 return {offset:start,length:end-start+1};
}
