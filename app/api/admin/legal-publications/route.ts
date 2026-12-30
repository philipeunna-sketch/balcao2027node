import {mediaBucket} from "../../../../lib/r2-external";
import { NextResponse } from "next/server";
import { getAdminFromRequest } from "../../../../db/admin-auth";
import { createManualLegalPublication, listLegalPublications, getLegalPublication, updateLegalPublication, deleteLegalPublication } from "../../../../db/legal-publications";
import { readPortalSettings } from "../../../../db/settings";

const DEFAULT_SOURCE = "https://jornalbalcao.com.br/publicidadelegal";
const MAX_PDF_SIZE = 25 * 1024 * 1024;

function cleanFilename(value: string) {
  const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const cleaned = normalized.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return (cleaned || "edital.pdf").slice(-180);
}

function validIsoDate(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

async function authorized(request: Request) {
  return Boolean(await getAdminFromRequest(request));
}

export async function GET(request: Request) {
  if (!(await authorized(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  const [result, settings] = await Promise.all([
    listLegalPublications({ includeInactive: true, limit: 250 }),
    readPortalSettings(),
  ]);
  return NextResponse.json({
    publications: result.items,
    total: result.total,
    sourceUrl: typeof settings.legal_wordpress_api_url === "string" && settings.legal_wordpress_api_url
      ? settings.legal_wordpress_api_url
      : DEFAULT_SOURCE,
  }, { headers: { "Cache-Control": "no-store" } });
}

function validOrigin(request: Request) {
  const origin=request.headers.get("origin");
  return !origin || origin===new URL(request.url).origin;
}

async function savePublication(request: Request, editing: boolean) {
 try {
  if (!validOrigin(request)) return NextResponse.json({error:"Origem não autorizada."},{status:403});
  if (!(await authorized(request))) return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  // Allow space for the text fields, including UTF-8 descriptions, and multipart framing.
  if (Number(request.headers.get("content-length")) > MAX_PDF_SIZE + 128 * 1024) {
    return NextResponse.json({ error: "O PDF deve ter no máximo 25 MB." }, { status: 413 });
  }
  const form = await request.formData();
  const id=String(form.get("id")||"");
  const previous=editing?await getLegalPublication(id):null;
  if(editing&&!previous)return NextResponse.json({error:"Publicação não encontrada."},{status:404});
  const title = String(form.get("title") || "").trim();
  const body = String(form.get("body") || "").trim();
  const publishedAtInput = String(form.get("publishedAt") || "").trim();
  if (title.length < 3 || title.length > 220) return NextResponse.json({ error: "Informe um nome entre 3 e 220 caracteres." }, { status: 400 });
  if (body.length > 20_000) return NextResponse.json({ error: "O texto deve ter no máximo 20.000 caracteres." }, { status: 400 });
  const publishedAt=publishedAtInput?validIsoDate(publishedAtInput):editing?null:new Date().toISOString();
  if(!publishedAt)return NextResponse.json({error:"Informe uma data de publicação válida."},{status:400});
  const file=form.get("file");
  const hasFile = file !== null && typeof file !== "string";
  let replacement: {filename:string;pdfKey:string;pdfUrl:string}|undefined;
  if(!editing || hasFile && (file.size>0||file.name!=="")) {
    if (!hasFile || !/\.pdf$/i.test(file.name)) return NextResponse.json({error:"Envie um arquivo PDF válido."},{status:400});
    if (!file.size) return NextResponse.json({ error: "O PDF está vazio." }, { status: 400 });
    if (file.size > MAX_PDF_SIZE) return NextResponse.json({ error: "O PDF deve ter no máximo 25 MB." }, { status: 413 });
    const bytes=await file.arrayBuffer();
    if(new TextDecoder("ascii").decode(bytes.slice(0,5))!=="%PDF-")return NextResponse.json({error:"O arquivo enviado não possui uma estrutura PDF válida."},{status:400});
    const {env}=await import("cloudflare:workers");
    const key=`legal-${crypto.randomUUID()}-${cleanFilename(file.name)}`;
    await (await mediaBucket(env.BUCKET)).put(key,bytes,{httpMetadata:{contentType:"application/pdf",cacheControl:"public, max-age=31536000, immutable"},customMetadata:{originalFilename:file.name.slice(0,240)}});
    replacement={filename:file.name.slice(0,240),pdfKey:key,pdfUrl:`/api/media/${encodeURIComponent(key)}`};
  }
  const publication=editing?await updateLegalPublication(id,{title,body,publishedAt,replacement}):await createManualLegalPublication({title,body,publishedAt,...replacement!});
  return NextResponse.json({publication},{status:editing?200:201,headers:{"Cache-Control":"no-store"}});
 } catch(error) {
  console.error("Publicidade Legal save",error);
  return NextResponse.json({error:"Não foi possível salvar a publicação. Tente novamente."},{status:503});
 }
}
export function POST(request:Request){return savePublication(request,false);}
export function PUT(request:Request){return savePublication(request,true);}
export async function DELETE(request:Request){
 try {
  if(!validOrigin(request))return NextResponse.json({error:"Origem não autorizada."},{status:403});
  if(!await authorized(request))return NextResponse.json({error:"Acesso não autorizado."},{status:401});
  const id=new URL(request.url).searchParams.get("id")||"";
  if(!id||!await getLegalPublication(id))return NextResponse.json({error:"Publicação não encontrada."},{status:404});
  await deleteLegalPublication(id);
  return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
 } catch(error) {
  console.error("Publicidade Legal delete",error);
  return NextResponse.json({error:"Não foi possível excluir a publicação. Tente novamente."},{status:503});
 }
}
