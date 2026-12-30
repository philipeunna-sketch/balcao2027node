import {NextResponse} from "next/server";
import {getAdminFromRequest} from "../../../../db/admin-auth";
import {readAdvertiserVerification,setAdvertiserVerification,type AdvertiserVerification} from "../../../../db/advertiser-verifications";
import {adminHistoryActor,recordUserHistoryEvent} from "../../../../db/user-history";
export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
function userId(request:Request){const id=Number(new URL(request.url).searchParams.get("userId"));return Number.isSafeInteger(id)&&id>0?id:null;}
export async function GET(request:Request){
 const admin=await getAdminFromRequest(request);if(!admin)return reply({error:"Acesso não autorizado."},401);
 const id=userId(request);if(id===null)return reply({error:"Informe um usuário válido."},400);
 try{return reply({verification:await readAdvertiserVerification(id)});}
 catch(error){return reply({error:error instanceof Error&&error.message==="Usuário não encontrado."?error.message:"Não foi possível consultar as verificações."},error instanceof Error&&error.message==="Usuário não encontrado."?404:503);}
}
export async function PUT(request:Request){
 const admin=await getAdminFromRequest(request);if(!admin)return reply({error:"Acesso não autorizado."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return reply({error:"Origem inválida."},403);
 const id=userId(request);if(id===null)return reply({error:"Informe um usuário válido."},400);
 const flags=await request.json().catch(()=>null) as Partial<AdvertiserVerification>|null;
 const fields=["emailVerified","whatsappVerified","profileVerified"] as const;
 if(!flags||typeof flags!=="object"||Array.isArray(flags)||!Object.keys(flags).length||Object.keys(flags).some(key=>!fields.includes(key as typeof fields[number]))||fields.some(key=>flags[key]!==undefined&&typeof flags[key]!=="boolean"))return reply({error:"Informe o estado das verificações selecionadas."},400);
 const changes=Object.fromEntries(fields.filter(key=>typeof flags[key]==="boolean").map(key=>[key,flags[key]])) as Partial<AdvertiserVerification>;
 try{
  const verification=await setAdvertiserVerification(id,changes,admin.id);
  const labels={emailVerified:"e-mail",whatsappVerified:"WhatsApp",profileVerified:"perfil"};
  const detail="Verificações salvas: "+fields.filter(key=>Object.hasOwn(changes,key)).map(key=>`${labels[key]} ${verification[key]?"verificado":"não verificado"}`).join("; ")+".";
  const warning=await recordUserHistoryEvent({userId:id,type:"account_verification_updated",detail,actor:adminHistoryActor(admin)}).then(()=>undefined).catch(()=>"Verificações salvas, mas não foi possível registrar a ação no histórico.");
  return reply({verification,...(warning?{warning}:{})});
 }
 catch(error){const message=error instanceof Error?error.message:"";
  return reply({error:/^Informe|^Defina|^Usuário não encontrado/.test(message)?message:"Não foi possível salvar as verificações."},message==="Usuário não encontrado."?404:400);
 }
}
