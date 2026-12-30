import {mediaBucket} from "../../../../lib/r2-external";
import {mediaByteRange} from "../../../../lib/media-range";
type ImageBinding = {
  input(stream: ReadableStream): {
    transform(options: Record<string, unknown>): {
      output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
    };
  };
};

export async function GET(request: Request, context: { params: Promise<{ key: string }> }) {
  const { env } = await import("cloudflare:workers");
  const { key } = await context.params;
  const decodedKey = decodeURIComponent(key);
  if(decodedKey.startsWith("_private_") || decodedKey.startsWith("ai-call-campaigns/") || decodedKey.includes("..")) return new Response("Não encontrado.",{status:404});
  let object = await (await mediaBucket(env.BUCKET)).get(decodedKey);
  if (!object) return new Response("Imagem não encontrada.", { status: 404 });
  if(/\.(mp4|webm)$/i.test(decodedKey)){
    const headers=new Headers();object.writeHttpMetadata(headers);headers.set('etag',object.httpEtag);headers.set('accept-ranges','bytes');headers.set('cache-control','public, max-age=31536000, immutable');
    const size=object.size,rangeHeader=request.headers.get('range');
    if(rangeHeader&&typeof size==='number'&&(!request.headers.has('if-range')||request.headers.get('if-range')===object.httpEtag)){
      const range=mediaByteRange(rangeHeader,size);void object.body?.cancel().catch(()=>undefined);
      if(!range){headers.set('content-range',`bytes */${size}`);return new Response(null,{status:416,headers});}
      const partial=await (await mediaBucket(env.BUCKET)).get(decodedKey,{range});if(!partial)return new Response('Arquivo não encontrado.',{status:404});
      headers.set('content-range',`bytes ${range.offset}-${range.offset+range.length-1}/${size}`);headers.set('content-length',String(range.length));
      return new Response(partial.body,{status:206,headers});
    }
    if(typeof size==='number')headers.set('content-length',String(size));
    return new Response(object.body,{headers});
  }
  const url = new URL(request.url);
  const requestedFormat = url.searchParams.get("format");
  const widthValue = Number(url.searchParams.get("w") || 0);
  const width = Number.isFinite(widthValue) && widthValue > 0 ? Math.min(Math.max(Math.round(widthValue), 160), 1920) : undefined;
  const format = requestedFormat === "avif" ? "image/avif" : requestedFormat === "webp" ? "image/webp" : null;
  const images = (env as unknown as { IMAGES?: ImageBinding }).IMAGES;

  if (images && format && object.body && !/\.gif$/i.test(decodedKey)) {
    try {
      const transformed = await images.input(object.body)
        .transform(width ? { width, fit: "scale-down" } : {})
        .output({ format, quality: requestedFormat === "avif" ? 68 : 78 });
      const response = transformed.response();
      const headers = new Headers(response.headers);
      headers.set("cache-control", "public, max-age=31536000, immutable");
      headers.set("content-type", format);
      headers.set("vary", "Accept");
      return new Response(response.body, { status: response.status, headers });
    } catch {
      object = await (await mediaBucket(env.BUCKET)).get(decodedKey);
      if (!object) return new Response("Imagem não encontrada.", { status: 404 });
    }
  }
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  headers.set("vary", "Accept");
  return new Response(object.body, { headers });
}
