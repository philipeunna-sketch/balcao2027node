// R2 requires fixed-length parts. Never buffer an entire video in a Worker.
export async function storeVideoStream(bucket:R2Bucket,key:string,stream:ReadableStream<Uint8Array>,size:number,contentType:string){
 if(!bucket.createMultipartUpload){await bucket.put(key,stream,{httpMetadata:{contentType,cacheControl:'public, max-age=31536000, immutable'}});return;}
 const partSize=5*1024*1024;
 const reader=stream.getReader();
 let multipart:R2MultipartUpload|undefined;
 const parts:R2UploadedPart[]=[];
 let buffer=new Uint8Array(Math.min(partSize,size)),used=0,total=0;
 const options={httpMetadata:{contentType,cacheControl:'public, max-age=31536000, immutable'}};
 try{
  if(size>partSize)multipart=await bucket.createMultipartUpload(key,options);
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   total+=value.byteLength;if(total>size)throw new Error('Tamanho do arquivo inválido.');
   let offset=0;
   while(offset<value.byteLength){
    const count=Math.min(buffer.length-used,value.byteLength-offset);
    buffer.set(value.subarray(offset,offset+count),used);used+=count;offset+=count;
    if(used===partSize&&multipart){parts.push(await multipart.uploadPart(parts.length+1,buffer));buffer=new Uint8Array(partSize);used=0;}
   }
  }
  if(total!==size)throw new Error('Envio incompleto. Selecione o arquivo novamente.');
  if(multipart){if(used)parts.push(await multipart.uploadPart(parts.length+1,buffer.subarray(0,used)));await multipart.complete(parts);}
  else await bucket.put(key,buffer.subarray(0,used),options);
 }catch(error){await reader.cancel().catch(()=>undefined);await multipart?.abort().catch(()=>undefined);throw error;}
 finally{reader.releaseLock();}
}
