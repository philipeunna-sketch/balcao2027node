import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {DEFAULT_AVATAR,AVATAR_OPTIONS,BALCAO_AVATAR,BALCAO_INSTITUTIONAL_AVATAR,ACHADINHOS_AVATAR,isDefaultAvatar,isSelectableAvatar,isUploadedAvatar,publicAvatarFallback,validatedAccountAvatar,canonicalAvatarUrl,stableAvatarFingerprint} from "../lib/avatar-defaults.ts";
import {normalizePublicProfile,visiblePublicProfile} from "../lib/public-profile.ts";
test("Default avatar migration is data-only, neutral, idempotent and preserves all real images",()=>{
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,email TEXT,account_type TEXT,name TEXT,plan_code TEXT,tax_id TEXT,is_admin INTEGER,profile_image_url TEXT,password_hash TEXT,updated_at TEXT,verified_at TEXT)");
 const put=db.prepare("INSERT INTO portal_users VALUES(?,?,?,?,?,?,?,?,?,?,?)");
 const create=(id,email,name,photo,admin=0,plan="free-10",type="particular",doc="legacy")=>put.run(id,email,type,name,plan,doc,admin,photo,"password-"+id,"updated-"+id,"verified-"+id);
 create(1,"ana@example.invalid","Ana",null);
 create(2,"joao@example.invalid","João","  ");
 create(3,"old@example.invalid","Real","/api/media/profile-images%2Fcustomer-3%2Freal.jpg");
 create(4,"staff@example.invalid","Admin",null,1);
 create(5,"importacao@balcao.com","Importação",null,0,"import-unlimited","empresa","IMPORTADOR-SISTEMA");
 create(6,"achadinhos@jornalbalcao.invalid","Achadinhos Balcão",null,0,"free-10","empresa");
 create(7,"importacao@balcao.com.br","Other",null);
 create(8,"published@example.invalid","Perfil","/assets/achadinhos-avatar.svg");
 const before=db.prepare("SELECT id,email,account_type,name,plan_code,tax_id,is_admin,password_hash,updated_at,verified_at FROM portal_users ORDER BY id").all();
 const migration=readFileSync(new URL("../drizzle/0046_default_advertiser_avatars.sql",import.meta.url),"utf8");
 db.exec(migration);
 assert.deepEqual(db.prepare("SELECT profile_image_url AS image FROM portal_users ORDER BY id").all().map(x=>x.image),["/assets/avatars/neutral.svg","/assets/avatars/neutral.svg","/api/media/profile-images%2Fcustomer-3%2Freal.jpg",null,BALCAO_AVATAR,ACHADINHOS_AVATAR,"/assets/avatars/neutral.svg",ACHADINHOS_AVATAR]);
 assert.deepEqual(db.prepare("SELECT id,email,account_type,name,plan_code,tax_id,is_admin,password_hash,updated_at,verified_at FROM portal_users ORDER BY id").all(),before);
 db.exec(migration);assert.equal(db.prepare("SELECT changes() AS n").get().n,0);
 db.close();
});
test("only exact preset paths accepted, custom uploads must retain profile-image scope and explicit profile visibility",()=>{
 for(const {url} of AVATAR_OPTIONS){assert.equal(isDefaultAvatar(url),true);assert.equal(normalizePublicProfile({avatar:url,visible:{avatar:true}}).avatar,url);}
 for(const url of ["/assets/avatars/other.svg","/assets/avatars/male.svg?x=1","https://jornalbalcao.com.br/assets/avatars/male.svg","/api/media/profile-images/../private.png","/api/media/file.png"]){assert.equal(isDefaultAvatar(url),false);assert.equal(isUploadedAvatar(url),false);assert.throws(()=>normalizePublicProfile({avatar:url}));}
 const upload="/api/media/profile-images%2Fcustomer-42%2Freal.webp";
 assert.equal(isUploadedAvatar(upload),true);assert.equal(validatedAccountAvatar(undefined,upload),upload);assert.equal(validatedAccountAvatar("",upload),DEFAULT_AVATAR);
 assert.equal(publicAvatarFallback(upload),DEFAULT_AVATAR);assert.equal(visiblePublicProfile(normalizePublicProfile({avatar:upload,visible:{avatar:false}})).avatar,"");
 assert.throws(()=>validatedAccountAvatar(BALCAO_AVATAR,null));assert.equal(validatedAccountAvatar(BALCAO_AVATAR,BALCAO_AVATAR),BALCAO_AVATAR);
});

test("0054 translates exactly the selectable presets and blank advertisers, retaining privacy and all metadata",()=>{
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,email TEXT,account_type TEXT,name TEXT,plan_code TEXT,tax_id TEXT,is_admin INTEGER,profile_image_url TEXT,password_hash TEXT,updated_at TEXT,verified_at TEXT); CREATE TABLE portal_public_profiles(user_id INTEGER PRIMARY KEY,payload TEXT NOT NULL,updated_at TEXT,updated_by TEXT)");
 const put=db.prepare("INSERT INTO portal_users VALUES(?,?,?,?,?,?,?,?,?,?,?)"),profile=db.prepare("INSERT INTO portal_public_profiles VALUES(?,?,?,?)");
 const paths=["/assets/avatars/neutral.svg","/assets/avatars/male.svg","/assets/avatars/female.svg","/api/media/profile-images%2Freal.webp",null,null,BALCAO_AVATAR,ACHADINHOS_AVATAR,"/assets/avatars/male.svg?keep", " /assets/avatars/male.svg", "", "/api/media/profile-images%2Fadmin.webp"];
 paths.forEach((path,i)=>{put.run(i+1,`${i}@example.org`,"particular","Anunciante "+i,"free-10","old",i===5||i===11?1:0,path,"hash"+i,"updated"+i,"verified"+i);const payload=i===9?"not-json":JSON.stringify({avatar:path,visible:{avatar:i%2===0,name:false},description:"Preservado",arbitrary:{extra:i}});profile.run(i+1,payload,"pdate"+i,"actor"+i);});
 const beforeUsers=db.prepare("SELECT id,email,name,password_hash,updated_at,verified_at,is_admin FROM portal_users ORDER BY id").all(),beforeProfiles=db.prepare("SELECT * FROM portal_public_profiles ORDER BY user_id").all();
 const sql=readFileSync(new URL("../drizzle/0054_branded_avatar_presets.sql",import.meta.url),"utf8");db.exec(sql);
 const next=db.prepare("SELECT profile_image_url AS image FROM portal_users ORDER BY id").all().map(x=>x.image);assert.deepEqual(next,["/assets/avatars/neutral-polo-v2.webp",AVATAR_OPTIONS[1].url,AVATAR_OPTIONS[2].url,paths[3],"/assets/avatars/neutral-polo-v2.webp",null,BALCAO_AVATAR,ACHADINHOS_AVATAR,paths[8],paths[9],"/assets/avatars/neutral-polo-v2.webp",paths[11]]);
 assert.deepEqual(db.prepare("SELECT id,email,name,password_hash,updated_at,verified_at,is_admin FROM portal_users ORDER BY id").all(),beforeUsers);
 const nextProfiles=db.prepare("SELECT * FROM portal_public_profiles ORDER BY user_id").all();nextProfiles.forEach((row,i)=>{assert.equal(row.updated_at,beforeProfiles[i].updated_at);assert.equal(row.updated_by,beforeProfiles[i].updated_by);if(i<3){const original=JSON.parse(beforeProfiles[i].payload);assert.deepEqual(JSON.parse(row.payload),{...original,avatar:i===0?"/assets/avatars/neutral-polo-v2.webp":AVATAR_OPTIONS[i].url});}else assert.equal(row.payload,beforeProfiles[i].payload);});
 assert.equal(visiblePublicProfile(normalizePublicProfile(JSON.parse(nextProfiles[1].payload))).avatar,"");assert.equal(visiblePublicProfile(normalizePublicProfile(JSON.parse(nextProfiles[2].payload))).avatar,AVATAR_OPTIONS[2].url);
 const total=db.prepare("SELECT total_changes() AS n").get().n;db.exec(sql);assert.equal(db.prepare("SELECT total_changes() AS n").get().n,total);db.close();
});
test("previous exact selectable SVGs normalize to their corresponding approved assets without guessing gender",()=>{
 for(const [index,legacy] of ["neutral","male","female"].entries()){const old="/assets/avatars/"+legacy+".svg",current=AVATAR_OPTIONS[index].url;assert.equal(isSelectableAvatar(old),true);assert.equal(canonicalAvatarUrl(old),current);assert.equal(validatedAccountAvatar(old,null),current);assert.equal(publicAvatarFallback(old),current);assert.equal(normalizePublicProfile({avatar:old,visible:{avatar:true}}).avatar,current);}
 assert.equal(validatedAccountAvatar(undefined,null,true),null);assert.equal(validatedAccountAvatar(undefined,null),DEFAULT_AVATAR);
});

test("0058 migrates old default assets only; institution default portrait is exact identity, custom and explicit choices preserved",()=>{
 const db=new DatabaseSync(":memory:");db.exec("CREATE TABLE portal_users(id INTEGER PRIMARY KEY,email TEXT,account_type TEXT,name TEXT,plan_code TEXT,tax_id TEXT,is_admin INTEGER,profile_image_url TEXT,password_hash TEXT,updated_at TEXT,verified_at TEXT,status TEXT); CREATE TABLE portal_public_profiles(user_id INTEGER PRIMARY KEY,payload TEXT NOT NULL,updated_at TEXT,updated_by TEXT)");
 const old="/assets/avatars/neutral-polo-v2.webp",legacy="/assets/avatars/neutral.svg",real="/api/media/profile-images%2Freal.webp";
 const rows=[['ordinary@example.org',old,'free-10','doc',0,DEFAULT_AVATAR],['ordinary2@example.org',legacy,'free-10','doc',0,DEFAULT_AVATAR],['ordinary3@example.org',null,'free-10','doc',0,DEFAULT_AVATAR],['importacao@balcao.com',old,'import-unlimited','doc',0,BALCAO_INSTITUTIONAL_AVATAR],['importacao@balcao.com.br',null,'free-10','IMPORTADOR-SISTEMA',0,BALCAO_INSTITUTIONAL_AVATAR],['importacao@palcao.com.br',old,'free-10','doc',0,DEFAULT_AVATAR],['unrelated-balcao@example.org',old,'import-unlimited','doc',0,DEFAULT_AVATAR],['importacao@balcao.com',BALCAO_AVATAR,'import-unlimited','doc',0,BALCAO_AVATAR],['importacao@balcao.com',real,'import-unlimited','doc',0,real],['importacao@balcao.com',BALCAO_INSTITUTIONAL_AVATAR,'import-unlimited','doc',0,BALCAO_INSTITUTIONAL_AVATAR],['woman@example.org',AVATAR_OPTIONS[2].url,'free-10','doc',0,AVATAR_OPTIONS[2].url],['man@example.org',AVATAR_OPTIONS[1].url,'free-10','doc',0,AVATAR_OPTIONS[1].url],['staff@example.org',old,'free-10','doc',1,old],['staff2@example.org',real,'free-10','doc',1,real],['shop@example.org',ACHADINHOS_AVATAR,'free-10','doc',0,ACHADINHOS_AVATAR],['inactive@example.org',old,'free-10','doc',0,old]];
 rows.forEach(([email,avatar,plan,doc,admin],i)=>{db.prepare("INSERT INTO portal_users VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(i+1,email,'empresa','Jornal Balcão',plan,doc,admin,avatar,'hash','updated','verified',email==='inactive@example.org'?'blocked':'active');db.prepare("INSERT INTO portal_public_profiles VALUES(?,?,?,?)").run(i+1,JSON.stringify({avatar,visible:{avatar:i%2===0},name:'Public name',extra:23}),'date','actor')});
 const existing=db.prepare("SELECT id,email,name,password_hash,updated_at,verified_at FROM portal_users ORDER BY id").all();const sql=readFileSync(new URL("../drizzle/0058_illustrated_default_avatar.sql",import.meta.url),"utf8");db.exec(sql);
 assert.deepEqual(db.prepare("SELECT profile_image_url AS avatar FROM portal_users ORDER BY id").all().map(x=>x.avatar),rows.map(x=>x[5]));assert.deepEqual(db.prepare("SELECT id,email,name,password_hash,updated_at,verified_at FROM portal_users ORDER BY id").all(),existing);
 db.prepare("SELECT * FROM portal_public_profiles ORDER BY user_id").all().forEach((r,i)=>{const [email,oldAvatar,plan,doc,admin]=rows[i];assert.deepEqual(JSON.parse(r.payload),{avatar:!admin&&email!=="inactive@example.org"&&[old,legacy].includes(oldAvatar)?DEFAULT_AVATAR:oldAvatar,visible:{avatar:i%2===0},name:'Public name',extra:23});assert.equal(r.updated_at,'date');assert.equal(r.updated_by,'actor')});
 const changes=db.prepare("SELECT total_changes() AS n").get().n;db.exec(sql);assert.equal(db.prepare("SELECT total_changes() AS n").get().n,changes);db.close();
 assert.equal(stableAvatarFingerprint(DEFAULT_AVATAR),stableAvatarFingerprint(old));assert.equal(stableAvatarFingerprint(DEFAULT_AVATAR),legacy);assert.equal(canonicalAvatarUrl(old),DEFAULT_AVATAR);assert.equal(isSelectableAvatar(old),true);
 const vector=readFileSync(new URL("../public"+DEFAULT_AVATAR,import.meta.url),"utf8");assert.match(vector,/<svg/);assert.doesNotMatch(vector,/<image|<script|https?:\/\/(?!www.w3.org)/);
});
