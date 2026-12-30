import {validateReviewMediaBytes} from '../lib/review-media';
export const MAX_ADMIN_PHOTO=5*1024*1024;
const TYPES={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'} as const;
type PhotoType=keyof typeof TYPES;
type ProfileRow={email:string;role:string;status:string;createdAt:string;name:string|null;photoKey:string|null;photoType:PhotoType|null;photoSize:number|null;updatedAt:string|null};
export type AdminOwnProfile={email:string;role:'admin';status:'active';createdAt:string;name:string;photoUrl:string|null;updatedAt:string|null;photoAvailable:boolean};
export class AdminProfileError extends Error{constructor(message:string,public status=400){super(message);}}
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const validId=(id:number)=>Number.isSafeInteger(id)&&id>0;
const photoStorageAvailable=()=>process.env.APP_RUNTIME!=='vercel';
export function adminPhotoKey(id:number,version:string,type:PhotoType){if(!validId(id)||!uuid.test(version)||!Object.hasOwn(TYPES,type))throw new AdminProfileError('Foto inválida.');return `_private_admin_profile_${id}/${version}.${TYPES[type]}`;}
export function validateAdminPhoto(id:number,row:Pick<ProfileRow,'photoKey'|'photoType'|'photoSize'>){if(!validId(id)||!row.photoKey||!row.photoType||!Object.hasOwn(TYPES,row.photoType)||!Number.isSafeInteger(row.photoSize)||Number(row.photoSize)<=0||Number(row.photoSize)>MAX_ADMIN_PHOTO)return null;const version=row.photoKey.split('/')[1]?.split('.')[0];if(!version||!uuid.test(version)||row.photoKey!==adminPhotoKey(id,version,row.photoType))return null;return {key:row.photoKey,type:row.photoType,size:Number(row.photoSize),version};}
export function normalizeAdminName(value:unknown){if(typeof value!=='string'||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value)||value.length>240)throw new AdminProfileError('Informe um nome válido.');const name=value.trim().replace(/\s+/g,' ');if(name.length>120||name.length===1)throw new AdminProfileError('O nome deve ter entre 2 e 120 caracteres.');return name;}
export function sanitizeAdminPhoto(bytes:Uint8Array,contentType:string){if(!Object.hasOwn(TYPES,contentType)||!bytes.length||bytes.length>MAX_ADMIN_PHOTO)throw new AdminProfileError('Envie uma foto JPG, PNG ou WebP de até 5 MB.');try{return {bytes:validateReviewMediaBytes(bytes,contentType),type:contentType as PhotoType};}catch{throw new AdminProfileError('A foto está inválida ou danificada. Envie uma imagem JPG, PNG ou WebP válida.');}}
const table=`CREATE TABLE IF NOT EXISTS portal_admin_profiles (admin_id INTEGER PRIMARY KEY NOT NULL REFERENCES portal_admins(id) ON DELETE CASCADE,display_name TEXT NOT NULL DEFAULT '',photo_key TEXT,photo_type TEXT,photo_size INTEGER,updated_at TEXT NOT NULL)`;
let initialized:WeakMap<object,Promise<unknown>>=new WeakMap();
async function database(){const{env}=await import('cloudflare:workers');const db=env.DB;if(!initialized.has(db))initialized.set(db,db.prepare(table).run().catch(e=>{initialized.delete(db);throw e;}));await initialized.get(db);return env;}
const select=`SELECT a.email,a.role,a.status,a.created_at AS createdAt,p.display_name AS name,p.photo_key AS photoKey,p.photo_type AS photoType,p.photo_size AS photoSize,p.updated_at AS updatedAt FROM portal_admins a LEFT JOIN portal_admin_profiles p ON p.admin_id=a.id WHERE a.id=? AND a.role='admin' AND a.status='active' LIMIT 1`;
async function ownRow(db:D1Database,id:number){if(!validId(id))throw new AdminProfileError('Não autorizado.',401);const row=await db.prepare(select).bind(id).first<ProfileRow>();if(!row||row.role!=='admin'||row.status!=='active')throw new AdminProfileError('Não autorizado.',401);return row;}
function publicOwn(id:number,row:ProfileRow):AdminOwnProfile{const photo=validateAdminPhoto(id,row);return {email:row.email,role:'admin',status:'active',name:row.name||'',createdAt:row.createdAt,updatedAt:row.updatedAt,photoUrl:photo&&photoStorageAvailable()?`/api/admin/me/photo?v=${encodeURIComponent(photo.version)}`:null,photoAvailable:photoStorageAvailable()};}
export async function readAdminOwnProfile(id:number){const{DB}=await database();return publicOwn(id,await ownRow(DB,id));}
export async function readAdminOwnPhoto(id:number){const{DB,BUCKET}=await database(),row=await ownRow(DB,id),photo=validateAdminPhoto(id,row);if(!photo||!photoStorageAvailable())return null;const object=await BUCKET.get(photo.key);if(!object?.body)return null;const headers=new Headers();object.writeHttpMetadata(headers);if(object.size!==photo.size||headers.get('content-type')!==photo.type){void object.body.cancel().catch(()=>undefined);return null;}return {body:object.body,size:photo.size,type:photo.type};}
type PhotoChange={bytes:Uint8Array;type:PhotoType}|null|undefined; // undefined preserves, null removes
async function cleanupAdminPhoto(bucket:R2Bucket,key:string|null){if(!key||!bucket.delete)return;try{await bucket.delete(key);}catch{/* The private object is unreachable after a committed replacement. */}}
export async function saveAdminOwnProfile(id:number,input:{name:unknown;photo?:PhotoChange}){
 const name=normalizeAdminName(input.name),{DB,BUCKET}=await database(),previous=await ownRow(DB,id);let newKey:string|null=null,newType:PhotoType|null=null,newSize:number|null=null;
 const changingPhoto=input.photo!==undefined;
 if(input.photo){if(!photoStorageAvailable())throw new AdminProfileError('O armazenamento privado de fotos não está disponível neste ambiente.',503);const clean=sanitizeAdminPhoto(input.photo.bytes,input.photo.type);newType=clean.type;newSize=clean.bytes.length;newKey=adminPhotoKey(id,crypto.randomUUID(),newType);await BUCKET.put(newKey,clean.bytes,{httpMetadata:{contentType:newType,cacheControl:'private, no-store, max-age=0'}});}
 try{
  // Only the current active administrator can change this independent profile row.
  // Photo CAS preserves a second tab's newer upload. Name-only saves never change photo columns.
  const result=await DB.prepare(`INSERT INTO portal_admin_profiles(admin_id,display_name,photo_key,photo_type,photo_size,updated_at)
    SELECT a.id,?,?,?,?,? FROM portal_admins a WHERE a.id=? AND a.role='admin' AND a.status='active'
    ON CONFLICT(admin_id) DO UPDATE SET display_name=excluded.display_name,photo_key=CASE WHEN ?=1 THEN excluded.photo_key ELSE portal_admin_profiles.photo_key END,photo_type=CASE WHEN ?=1 THEN excluded.photo_type ELSE portal_admin_profiles.photo_type END,photo_size=CASE WHEN ?=1 THEN excluded.photo_size ELSE portal_admin_profiles.photo_size END,updated_at=excluded.updated_at
    WHERE ?=0 OR ((portal_admin_profiles.photo_key IS NULL AND ? IS NULL) OR portal_admin_profiles.photo_key=?)`).bind(name,newKey,newType,newSize,new Date().toISOString(),id,Number(changingPhoto),Number(changingPhoto),Number(changingPhoto),Number(changingPhoto),previous.photoKey,previous.photoKey).run();
  if(!result.meta.changes)throw new AdminProfileError('O perfil mudou. Atualize a página e tente novamente.',409);
 }catch(error){await cleanupAdminPhoto(BUCKET,newKey);throw error;}
 if(changingPhoto){const old=validateAdminPhoto(id,previous);if(old&&old.key!==newKey)await cleanupAdminPhoto(BUCKET,old.key);}
 return publicOwn(id,await ownRow(DB,id));
}
