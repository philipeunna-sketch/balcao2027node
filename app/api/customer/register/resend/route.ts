import {NextResponse} from "next/server";
import {claimRegistrationDelivery,markPendingWhatsappSent,pendingRegistrationResendTarget,rotatePendingRegistrationWhatsapp} from "../../../../../db/customer-auth";
import {mandatoryWhatsappConfiguration,RegistrationWhatsappError,sendMandatoryRegistrationWhatsapp} from "../../../../../db/registration-welcome";

export async function POST(request:Request){
 const body=await request.json().catch(()=>({})) as {registrationId?:unknown};
 const id=typeof body.registrationId==="string"?body.registrationId:"";
 if(!id||id.length>128)return NextResponse.json({error:"Cadastro não localizado."},{status:400});
 try{
  await mandatoryWhatsappConfiguration();
  const target=await pendingRegistrationResendTarget(id);
  if(!target)return NextResponse.json({error:"Aguarde ao menos um minuto entre os envios. Se o código expirou ou atingiu o limite, inicie o cadastro novamente."},{status:429});
  if(!await claimRegistrationDelivery(target.whatsapp,request.headers.get("cf-connecting-ip")||undefined))throw new RegistrationWhatsappError(false,429);
  const pending=await rotatePendingRegistrationWhatsapp(id,target.codeHash);
  if(!pending)return NextResponse.json({error:"Aguarde antes de solicitar outro código."},{status:429});
  // Only the stored recipient can receive a new challenge. No welcome email.
  await sendMandatoryRegistrationWhatsapp({whatsapp:pending.whatsapp,code:pending.code,rateReserved:true});
  await markPendingWhatsappSent(id);
  return NextResponse.json({ok:true,expiresAt:pending.expiresAt,deliveryChannels:["whatsapp"],retryAfterSeconds:60});
 }catch(error){return NextResponse.json({error:error instanceof RegistrationWhatsappError?error.message:"Não foi possível reenviar o código. Aguarde e tente novamente."},{status:error instanceof RegistrationWhatsappError?error.status:503});}
}
