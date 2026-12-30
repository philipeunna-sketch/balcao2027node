import {mediaBucket} from "../../../../lib/r2-external";
import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";
import {MAX_VIDEO_BYTES,videoUploadMetadata,validateVideoUploadSignature} from "../../../../lib/admin-video-upload";
import {storeVideoStream} from "../../../../lib/store-video-stream";
export async function POST(request:Request){
 try{
  if(!await getAdminFromRequest(request))return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  const origin=request.headers.get('origin');
  if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});
  if(Number(request.headers.get('content-length')||0)>MAX_VIDEO_BYTES+1024*1024)return NextResponse.json({error:"O vídeo deve ter no máximo 100 MB."},{status:413});
  const raw=request.headers.has('x-video-file-name');
  const form=raw?null:await request.formData();const file=form?.get('file');
  if(!raw&&!(file instanceof File))return NextResponse.json({error:"Selecione um arquivo."},{status:400});
  const uploaded=file instanceof File?file:null;
  let name:string;try{name=raw?decodeURIComponent(request.headers.get('x-video-file-name')||''):uploaded!.name;}catch{return NextResponse.json({error:"Nome de arquivo inválido."},{status:400});}
  const size=raw?Number(request.headers.get('x-video-file-size')):uploaded!.size;
  const mime=raw?request.headers.get('content-type')||'':uploaded!.type;
  const source=raw?request.body:uploaded!.stream();
  if(!source)return NextResponse.json({error:"Selecione um arquivo."},{status:400});
  let metadata:ReturnType<typeof videoUploadMetadata>;
  try{metadata=videoUploadMetadata(name,mime,size);}
  catch(error){const message=error instanceof Error?error.message:"Arquivo inválido.";return NextResponse.json({error:message},{status:message.includes('acima do limite')?413:400});}
  // Inspect only the prefix; replay it into the storage stream without reading the full file.
  const reader=source.getReader();const prefix:Uint8Array[]=[];let length=0;
  while(length<32){const item=await reader.read();if(item.done)break;prefix.push(item.value);length+=item.value.length;}
  const signature=new Uint8Array(Math.min(length,32));let copied=0;
  for(const chunk of prefix){const count=Math.min(chunk.length,32-copied);signature.set(chunk.subarray(0,count),copied);copied+=count;if(copied===32)break;}
  try{validateVideoUploadSignature(metadata.contentType,signature);}catch(error){await reader.cancel();return NextResponse.json({error:error instanceof Error?error.message:"Arquivo inválido."},{status:400});}
  const stream=new ReadableStream<Uint8Array>({async pull(controller){if(prefix.length){controller.enqueue(prefix.shift()!);return;}try{const item=await reader.read();if(item.done){controller.close();reader.releaseLock();}else controller.enqueue(item.value);}catch(error){controller.error(error);}},async cancel(){await reader.cancel();}});
  const key=`video-${crypto.randomUUID()}.${metadata.extension}`;
  const {env}=await import("cloudflare:workers");
  await storeVideoStream(await mediaBucket(env.BUCKET),key,stream,size,metadata.contentType);
  return NextResponse.json({url:`/api/media/${encodeURIComponent(key)}`,kind:metadata.kind},{headers:{"Cache-Control":"no-store"}});
 }catch(error){console.error('Video upload',error);return NextResponse.json({error:"Não foi possível concluir o envio. Tente novamente."},{status:503});}
}
