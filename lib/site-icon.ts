import type {SiteIconSize} from "../db/site-icon";
export const MAX_SITE_ICON_BYTES=5*1024*1024;
const signature=[137,80,78,71,13,10,26,10];
const crcTable=Array.from({length:256},(_,value)=>{for(let i=0;i<8;i++)value=(value&1)?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
export function validSiteIcon(bytes:ArrayBuffer,size:SiteIconSize){
 const b=new Uint8Array(bytes),v=new DataView(bytes);
 if(b.length<57||b.length>MAX_SITE_ICON_BYTES||signature.some((n,i)=>b[i]!==n))return false;
 let offset=8,hasHeader=false,hasData=false;
 while(offset+12<=b.length){
  const length=v.getUint32(offset),end=offset+12+length;
  if(end>b.length)return false;
  const type=String.fromCharCode(...b.subarray(offset+4,offset+8));
  if(!/^[A-Za-z]{4}$/.test(type))return false;
  let crc=0xffffffff;for(let i=offset+4;i<end-4;i++)crc=crcTable[(crc^b[i])&255]^(crc>>>8);
  if(((crc^0xffffffff)>>>0)!==v.getUint32(end-4))return false;
  if(!hasHeader){
   if(type!=="IHDR"||length!==13||v.getUint32(offset+8)!==size||v.getUint32(offset+12)!==size||b[offset+16]!==8||![2,6].includes(b[offset+17])||b[offset+18]!==0||b[offset+19]!==0||b[offset+20]!==0)return false;
   hasHeader=true;
  }else if(type==="IHDR"||type==="acTL"||type==="fdAT"||type==="fcTL")return false;
  if(type==="IDAT"&&length)hasData=true;
  if(type==="IEND")return length===0&&hasData&&end===b.length;
  offset=end;
 }
 return false;
}
