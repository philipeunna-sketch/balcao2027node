import { getItatiaiaVideoListing } from "../app/itatiaia-videos";
import { listingPath,storeListingPath } from "../lib/listing-url";
import { slugForSourceKey, videoListingKey } from "./listing-slugs";
import { listDealById } from "./deals";
import { deleteReviewMedia, storeReviewMedia, type ReviewMedia } from "../lib/review-media";

export type ReviewKind="listing"|"deal";
export type ReviewStatus="pending"|"approved"|"rejected";
export type ReviewTarget={kind:ReviewKind;id:string;title:string;url:string;ownerUserId:number|null};
type ReviewRow={id:string;targetKind:ReviewKind;targetId:string;targetTitle:string;targetUrl:string;userId:number;authorName:string;rating:number;comment:string;status:ReviewStatus;revision:string;createdAt:string;updatedAt:string;moderatedAt:string|null;moderatedBy:number|null;reason:string|null};
type MediaRow=ReviewMedia & {reviewId:string;position:number};
type Reviewer={id:number;name:string;status:string};
export class ReviewError extends Error {constructor(message:string,public readonly status=400){super(message);}}
export const reviewSchema=[
 `CREATE TABLE IF NOT EXISTS portal_reviews (
 id TEXT PRIMARY KEY NOT NULL,target_kind TEXT NOT NULL,target_id TEXT NOT NULL,target_title TEXT NOT NULL,target_url TEXT NOT NULL,user_id INTEGER NOT NULL,author_name TEXT NOT NULL,rating INTEGER NOT NULL CONSTRAINT portal_reviews_rating_check CHECK(rating BETWEEN 1 AND 5),comment TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',revision TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,moderated_at TEXT,moderated_by INTEGER,reason TEXT)`,
 `CREATE UNIQUE INDEX IF NOT EXISTS portal_reviews_user_target_idx ON portal_reviews(target_kind,target_id,user_id)`,
 `CREATE INDEX IF NOT EXISTS portal_reviews_target_status_idx ON portal_reviews(target_kind,target_id,status,created_at)`,
 `CREATE INDEX IF NOT EXISTS portal_reviews_status_idx ON portal_reviews(status,created_at)`,
 `CREATE TABLE IF NOT EXISTS portal_review_media (
 id TEXT PRIMARY KEY NOT NULL,review_id TEXT NOT NULL,object_key TEXT NOT NULL UNIQUE,content_type TEXT NOT NULL,size INTEGER NOT NULL,kind TEXT NOT NULL,position INTEGER NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS portal_review_media_review_idx ON portal_review_media(review_id,position)`
];
const rowFields=`r.id,r.target_kind AS targetKind,r.target_id AS targetId,r.target_title AS targetTitle,r.target_url AS targetUrl,r.user_id AS userId,r.author_name AS authorName,r.rating,r.comment,r.status,r.revision,r.created_at AS createdAt,r.updated_at AS updatedAt,r.moderated_at AS moderatedAt,r.moderated_by AS moderatedBy,r.reason`;
const mediaFields=`m.id,m.review_id AS reviewId,m.object_key AS objectKey,m.content_type AS contentType,m.size,m.kind,m.position`;
async function database(){
 const {env}=await import("cloudflare:workers");
 await env.DB.batch(reviewSchema.map(sql=>env.DB.prepare(sql)));
 return env;
}
export function validateReviewKind(value:unknown):ReviewKind{
 if(value!=="listing"&&value!=="deal")throw new ReviewError("Tipo de publicação inválido.");
 return value;
}
function validId(value:string){return /^[a-z0-9:_-]{1,240}$/i.test(value);}
export async function resolveReviewTarget(kind:ReviewKind,id:string,db?:D1Database):Promise<ReviewTarget|null>{
 if(!validId(id))return null;
 if(kind==="deal"){
  const deal=await listDealById(id);
  return deal&&deal.slug&&!deal.isDemo?{kind,id:deal.id,title:deal.title,url:deal.publishMode==="product"?"/promocoes/"+encodeURIComponent(deal.slug):"/promocoes/"+encodeURIComponent(deal.slug)+"/avaliacoes",ownerUserId:deal.userId||null}:null;
 }
 const database=db??(await import("cloudflare:workers")).env.DB;
 if(id.startsWith("store:")){
  const parts=id.split(":");if(parts.length!==3||!parts[1]||!parts[2])return null;
  const row=await database.prepare(`SELECT l.id,l.slug,l.title,s.slug AS storeSlug,s.user_id AS ownerUserId FROM portal_store_listings l JOIN portal_virtual_stores s ON s.id=l.store_id
  WHERE l.store_id=? AND l.id=? AND l.status='active' AND s.active=1 AND s.is_demo=0 AND (s.plan_started_at IS NULL OR julianday(s.plan_started_at)<=julianday('now')) AND (s.plan_ends_at IS NULL OR julianday(s.plan_ends_at)>=julianday('now'))`).bind(parts[1],parts[2]).first<{id:string;slug:string;title:string;storeSlug:string;ownerUserId:number}>();
  return row?.slug?{kind,id:"store:"+parts[1]+":"+row.id,title:row.title,url:storeListingPath(row.storeSlug,row.slug),ownerUserId:row.ownerUserId}:null;
 }
 // Match the public listing resolver: some legacy ads remain active and public despite old expires_at timestamps.
 const row=await database.prepare(`SELECT id,slug,title,user_id AS ownerUserId FROM portal_listings WHERE id=? AND status='active'`).bind(id).first<{id:string;slug:string;title:string;ownerUserId:number}>();
 if(row?.slug)return {kind,id:row.id,title:row.title,url:listingPath(row.slug),ownerUserId:row.ownerUserId};
 const video=getItatiaiaVideoListing(id);
 if(video){
  const slug=await slugForSourceKey(videoListingKey(video.id));
  if(slug)return {kind,id:video.id,title:video.title,url:listingPath(slug),ownerUserId:null};
 }
 return null;
}
function authorAlias(name:string){
 const first=(name||"").normalize("NFKC").trim().split(/\s+/)[0]||"";
 return /^[\p{L}][\p{L}'’-]{0,30}$/u.test(first)?first:"Usuário Balcão";
}
export function validateReviewInput(rating:unknown,comment:unknown){
 if(typeof rating!=="number"&&typeof rating!=="string")throw new ReviewError("Selecione uma avaliação de 1 a 5 estrelas.");
 const stars=Number(rating);
 if(!Number.isInteger(stars)||stars<1||stars>5)throw new ReviewError("Selecione uma avaliação de 1 a 5 estrelas.");
 const text=typeof comment==="string"?comment.normalize("NFKC").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").trim():"";
 if(text.length>2000)throw new ReviewError("Escreva até 2.000 caracteres.");
 if(/<[^>]*>|https?:\/\/|www\.|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?:\d[ ().+-]*){8,}|(?:^|\s)@[\w.]+/i.test(text))throw new ReviewError("Não inclua links, contatos, documentos ou códigos HTML no depoimento.");
 return {rating:stars,comment:text};
}
function publicMedia(m:MediaRow){return {id:m.id,url:"/api/reviews/media/"+encodeURIComponent(m.id),type:m.kind,kind:m.kind,contentType:m.contentType,size:m.size};}
async function mediaByReview(db:D1Database,ids:string[]){
 const map=new Map<string,MediaRow[]>();
 for(let i=0;i<ids.length;i+=75){
  const chunk=ids.slice(i,i+75);
  if(!chunk.length)continue;
  const result=await db.prepare("SELECT "+mediaFields+" FROM portal_review_media m WHERE m.review_id IN ("+chunk.map(()=>"?").join(",")+") ORDER BY m.position,m.id").bind(...chunk).all<MediaRow>();
  for(const row of result.results){const list=map.get(row.reviewId)||[];list.push(row);map.set(row.reviewId,list);}
 }
 return map;
}
function publicReview(r:ReviewRow,media:MediaRow[]){return{id:r.id,rating:r.rating,comment:r.comment,authorName:r.authorName,createdAt:r.createdAt,updatedAt:r.updatedAt,media:media.map(publicMedia)};}
export async function getPublicReviews(kind:ReviewKind,id:string,customer?:Reviewer|null){
 if(customer?.status!=="active")customer=null;
 const env=await database(), target=await resolveReviewTarget(kind,id,env.DB);
 if(!target)throw new ReviewError("Publicação não encontrada.",404);
 const [rows,stats,my]=await Promise.all([
  env.DB.prepare("SELECT "+rowFields+" FROM portal_reviews r WHERE r.target_kind=? AND r.target_id=? AND r.status='approved' ORDER BY r.created_at DESC,r.id DESC LIMIT 100").bind(kind,target.id).all<ReviewRow>(),
  env.DB.prepare("SELECT rating,COUNT(*) AS count FROM portal_reviews WHERE target_kind=? AND target_id=? AND status='approved' GROUP BY rating").bind(kind,target.id).all<{rating:number;count:number}>(),
  customer?env.DB.prepare("SELECT "+rowFields+" FROM portal_reviews r WHERE r.target_kind=? AND r.target_id=? AND r.user_id=?").bind(kind,target.id,customer.id).first<ReviewRow>():null
 ]);
 const media=await mediaByReview(env.DB,[...new Set([...rows.results.map(r=>r.id),...(my?[my.id]:[])])]);
 const distribution:Record<number,number>={1:0,2:0,3:0,4:0,5:0};let count=0,total=0;
 for(const stat of stats.results){const n=Number(stat.count);distribution[stat.rating]=n;count+=n;total+=stat.rating*n;}
 const authenticated=Boolean(customer&&customer.status==="active");
 return {reviews:rows.results.map(r=>publicReview(r,media.get(r.id)||[])),summary:{count,average:count?Math.round(total/count*10)/10:0,distribution},authenticated,canReview:authenticated&&target.ownerUserId!==customer?.id&&my?.status!=="approved",myReview:my?{...publicReview(my,media.get(my.id)||[]),status:my.status}:null};
}
export async function submitReview(input:{kind:ReviewKind;targetId:string;rating:unknown;comment:unknown;files:File[];resubmit?:boolean},customer:Reviewer){
 if(!customer.id||customer.status!=="active")throw new ReviewError("Entre na sua conta para avaliar.",401);
 const data=validateReviewInput(input.rating,input.comment);
 if(input.files.length>5)throw new ReviewError("Envie até cinco imagens ou um vídeo.");
 const video=input.files.filter(f=>f.type==="video/mp4");
 if(video.length&&(input.files.length!==1||video[0].size>15*1024*1024))throw new ReviewError("Envie apenas um vídeo MP4 de até 15 MB e 30 segundos.");
 const env=await database(),target=await resolveReviewTarget(input.kind,input.targetId,env.DB);
 if(!target)throw new ReviewError("Publicação não encontrada.",404);
 if(target.ownerUserId===customer.id)throw new ReviewError("Não é permitido avaliar seu próprio anúncio.",403);
 const existing=await env.DB.prepare("SELECT "+rowFields+" FROM portal_reviews r WHERE r.target_kind=? AND r.target_id=? AND r.user_id=?").bind(target.kind,target.id,customer.id).first<ReviewRow>();
 if(existing?.status==="approved")throw new ReviewError("Você já publicou uma avaliação. Entre em contato para solicitar alteração.",409);
 if(existing&&!input.resubmit)throw new ReviewError("Você já enviou uma avaliação. Confirme o reenvio para substituir a versão pendente ou rejeitada.",409);
 const id=existing?.id||crypto.randomUUID(), revision=crypto.randomUUID(),now=new Date().toISOString();
 const previous=existing?(await mediaByReview(env.DB,[id])).get(id)||[]:[];
 let stored:ReviewMedia[]=[];
 try{
  stored=await storeReviewMedia(env.BUCKET,id,input.files);
  const update=existing
   ? env.DB.prepare(`UPDATE portal_reviews SET target_title=?,target_url=?,author_name=?,rating=?,comment=?,status='pending',revision=?,updated_at=?,moderated_at=NULL,moderated_by=NULL,reason=NULL WHERE id=? AND revision=? AND status IN ('pending','rejected')`).bind(target.title,target.url,authorAlias(customer.name),data.rating,data.comment,revision,now,id,existing.revision)
   : env.DB.prepare(`INSERT INTO portal_reviews(id,target_kind,target_id,target_title,target_url,user_id,author_name,rating,comment,status,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?,?) ON CONFLICT(target_kind,target_id,user_id) DO NOTHING`).bind(id,target.kind,target.id,target.title,target.url,customer.id,authorAlias(customer.name),data.rating,data.comment,revision,now,now);
  const result=await env.DB.batch([
   update,
   env.DB.prepare("DELETE FROM portal_review_media WHERE review_id=? AND EXISTS(SELECT 1 FROM portal_reviews WHERE id=? AND revision=?)").bind(id,id,revision),
   ...stored.map((m,i)=>env.DB.prepare("INSERT INTO portal_review_media(id,review_id,object_key,content_type,size,kind,position) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM portal_reviews WHERE id=? AND revision=?)").bind(m.id,id,m.objectKey,m.contentType,m.size,m.kind,i,id,revision))
  ]);
  if(!result[0].meta.changes)throw new ReviewError("Esta avaliação foi atualizada. Recarregue a página antes de reenviar.",409);
 }catch(error){try{await deleteReviewMedia(env.BUCKET,stored);}catch{/* orphaned private object remains inaccessible */}throw error;}
 if(previous.length)try{await deleteReviewMedia(env.BUCKET,previous);}catch{/* metadata already removed; inaccessible orphan */ }
 return {ok:true,status:"pending" as const,reviewId:id};
}
export async function listAdminReviews(options:{status?:string;kind?:string;q?:string;page?:number;limit?:number}={}){
 const {DB}=await database();
 const page=Math.max(1,Math.min(100000,Math.trunc(options.page||1))),limit=Math.max(1,Math.min(100,Math.trunc(options.limit||50)));
 const filters:string[]=[],args:(string|number)[]=[];
 if(options.status&&options.status!=="all"){if(!["pending","approved","rejected"].includes(options.status))throw new ReviewError("Situação inválida.");filters.push("r.status=?");args.push(options.status);}
 if(options.kind&&options.kind!=="all"){filters.push("r.target_kind=?");args.push(validateReviewKind(options.kind));}
 const q=(options.q||"").trim().toLowerCase().slice(0,120);
 if(q){filters.push("(instr(lower(r.comment),?)>0 OR instr(lower(r.target_title),?)>0 OR instr(lower(COALESCE(u.name,'')),?)>0 OR instr(lower(COALESCE(u.email,'')),?)>0)");args.push(q,q,q,q);}
 const where=filters.length?" WHERE "+filters.join(" AND "):"";
 const from=" FROM portal_reviews r LEFT JOIN portal_users u ON u.id=r.user_id";
 const [rows,totalRaw,states]=await Promise.all([
 DB.prepare("SELECT "+rowFields+",u.name AS userName,u.email AS userEmail"+from+where+" ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?").bind(...args,limit,(page-1)*limit).all<ReviewRow&{userName:string|null;userEmail:string|null}>(),
 DB.prepare("SELECT COUNT(*) AS count"+from+where).bind(...args).first<{count:number}>(),
 DB.prepare("SELECT status,COUNT(*) AS count FROM portal_reviews GROUP BY status").all<{status:ReviewStatus;count:number}>()
 ]);
 const media=await mediaByReview(DB,rows.results.map(r=>r.id));
 const counts={pending:0,approved:0,rejected:0,all:0};for(const s of states.results){counts[s.status]=Number(s.count);counts.all+=Number(s.count);}
 const total=Number(totalRaw?.count||0);
 return {reviews:rows.results.map(r=>{return {...r,userName:r.userName||r.authorName,userEmail:r.userEmail||"",media:(media.get(r.id)||[]).map(publicMedia)};}),total,page,limit,totalPages:Math.max(1,Math.ceil(total/limit)),counts};
}
export async function moderateReview(id:string,status:unknown,reason:unknown,adminId:number,expectedRevision:unknown){
 if(!validId(id)||status!=="approved"&&status!=="rejected")throw new ReviewError("Avaliação ou situação inválida.");
 const {DB}=await database(),now=new Date().toISOString();
 const row=await DB.prepare("SELECT "+rowFields+" FROM portal_reviews r WHERE r.id=?").bind(id).first<ReviewRow>();
 if(!row)throw new ReviewError("Avaliação não encontrada.",404);
 if(typeof expectedRevision!=="string"||expectedRevision!==row.revision)throw new ReviewError("Esta avaliação mudou; atualize a lista antes de moderar.",409);
 if(status==="approved"&&!(await resolveReviewTarget(row.targetKind,row.targetId,DB)))throw new ReviewError("A publicação não está mais ativa.",409);
 const result=await DB.prepare("UPDATE portal_reviews SET status=?,moderated_at=?,moderated_by=?,reason=?,updated_at=?,revision=? WHERE id=? AND revision=?").bind(status,now,adminId,typeof reason==="string"?reason.trim().slice(0,1000):null,now,crypto.randomUUID(),id,row.revision).run();
 if(!result.meta.changes)throw new ReviewError("Esta avaliação mudou; atualize a lista.",409);
 return {ok:true};
}
export async function getReviewMediaForAccess(id:string):Promise<(ReviewMedia&{reviewId:string;userId:number;authorUserId:number;status:ReviewStatus})|null>{
 if(!validId(id))return null;
 const {DB}=await database();
 const row=await DB.prepare("SELECT "+mediaFields+",r.user_id AS userId,r.status,r.target_kind AS targetKind,r.target_id AS targetId FROM portal_review_media m JOIN portal_reviews r ON r.id=m.review_id WHERE m.id=?").bind(id).first<MediaRow&{userId:number;status:ReviewStatus;targetKind:ReviewKind;targetId:string}>();
 if(!row)return null;
 if(row.status==="approved"&&!(await resolveReviewTarget(row.targetKind,row.targetId,DB)))row.status="rejected";
 return {...row,authorUserId:row.userId};
}
