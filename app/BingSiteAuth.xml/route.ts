import {bingXml} from "../../db/bing-webmaster";
export const dynamic="force-dynamic";
export async function GET(){
 try{const xml=await bingXml();return new Response(xml||"Arquivo de verificação não cadastrado.",{status:xml?200:404,headers:{"Content-Type":xml?"application/xml; charset=utf-8":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
 catch{return new Response("Arquivo de verificação indisponível.",{status:503,headers:{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8"}});}
}
