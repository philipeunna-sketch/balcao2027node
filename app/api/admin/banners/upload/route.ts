import {mediaBucket} from "../../../../../lib/r2-external";
import {NextResponse} from "next/server";import {getAdminFromRequest} from "../../../../../db/admin-auth";
export async function POST(request:Request){
 try{
 if(!await getAdminFromRequest(request))return NextResponse.json({error:"Não autorizado."},{status:401});
 if(request.headers.get("origin")&&request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"Origem inválida."},{status:403});
 if(Number(request.headers.get("content-length")||0)>11*1024*1024)throw new Error("Limite de 10 MB por imagem.");
 const raw=request.headers.get("content-type")?.split(";")[0]!=="multipart/form-data";
 const file=raw?new File([await request.arrayBuffer()],"banner",{type:request.headers.get("content-type")||"application/octet-stream"}):(await request.formData()).get("file");
 if(!(file instanceof File)||!file.size||file.size>10*1024*1024)throw new Error("Envie uma imagem de até 10 MB.");
 const data=new Uint8Array(await file.arrayBuffer()),ascii=(start:number,end:number)=>String.fromCharCode(...data.slice(start,end));
 const format=/^GIF8[79]a$/.test(ascii(0,6))&&data.length>=14&&((data[6]|data[7]<<8)>0)&&((data[8]|data[9]<<8)>0)?"gif":data[0]===255&&data[1]===216&&data[2]===255?"jpg":ascii(1,4)==="PNG"&&data[0]===137?"png":ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP"?"webp":ascii(4,8)==="ftyp"&&/avif|avis/.test(ascii(8,32))?"avif":"";
 if(!format)throw new Error("Formato inválido. Utilize JPG, PNG, WebP, AVIF ou GIF.");
 const key=`banner-pro-${crypto.randomUUID()}.${format}`,{env}=await import("cloudflare:workers");
 await (await mediaBucket(env.BUCKET)).put(key,data,{httpMetadata:{contentType:`image/${format==='jpg'?'jpeg':format}`,cacheControl:"public,max-age=31536000,immutable"}});
 return NextResponse.json({url:`/api/media/${key}`});
 }catch(error){console.error("Banner upload",error);return NextResponse.json({error:error instanceof Error?error.message:"Falha no upload."},{status:400});}
}
