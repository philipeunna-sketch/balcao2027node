export const MAX_VIDEO_BYTES=100*1024*1024;
export const MAX_VIDEO_IMAGE_BYTES=5*1024*1024;
export function videoUploadMetadata(name:string,mime:string,size:number){
 const extension=name.split('.').pop()?.toLowerCase()||'';
 const normalized=mime.toLowerCase().split(';')[0].trim();
 const inferred:Record<string,string>={mp4:'video/mp4',webm:'video/webm',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
 const type=!normalized||normalized==='application/octet-stream'?inferred[extension]||'':normalized;
 const kind=['video/mp4','video/webm'].includes(type)?'video':['image/jpeg','image/png','image/webp'].includes(type)?'image':null;
 if(!kind)throw new Error('Formato não permitido. Use MP4, WebM, JPG, PNG ou WebP.');
 if(!Number.isSafeInteger(size)||size<=0)throw new Error('O arquivo selecionado está vazio.');
 const limit=kind==='video'?MAX_VIDEO_BYTES:MAX_VIDEO_IMAGE_BYTES;
 if(size>limit)throw new Error(`Arquivo acima do limite de ${kind==='video'?100:5} MB.`);
 return {kind:kind as 'video'|'image',contentType:type,extension:type==='video/mp4'?'mp4':type==='video/webm'?'webm':type==='image/jpeg'?'jpg':type.split('/')[1]};
}
export function validateVideoUploadSignature(type:string,bytes:Uint8Array){
 const ascii=(from:number,to:number)=>String.fromCharCode(...bytes.slice(from,to));
 const valid=type==='video/mp4'?bytes.length>=12&&ascii(4,8)==='ftyp':type==='video/webm'?bytes.length>=4&&bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3:type==='image/png'?bytes.length>=8&&[137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value):type==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:type==='image/webp'?ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP':false;
 if(!valid)throw new Error('O conteúdo do arquivo não corresponde ao formato informado.');
}
