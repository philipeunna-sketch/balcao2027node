import { NextResponse } from "next/server";
import { validatedRegistrationAvatar } from "../../../../../lib/avatar-defaults";
import {
  createPendingRegistration,
  claimRegistrationDelivery,
  markPendingWhatsappSent,
  deletePendingRegistration,
  findCustomerDuplicate,
  isValidCnpj,
  isValidCpf,
  onlyDigits,
} from "../../../../../db/customer-auth";
import {mandatoryWhatsappConfiguration,RegistrationWhatsappError,sendMandatoryRegistrationWhatsapp,sendPendingRegistrationWelcome} from "../../../../../db/registration-welcome";

type RegistrationPayload = {
  accountType?: unknown;
  taxId?: unknown;
  email?: unknown;
  name?: unknown;
  whatsapp?: unknown;
  password?: unknown;
  profileImageUrl?:unknown;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const payload = await request.json().catch(() => ({})) as RegistrationPayload;
  let profileImageUrl:string;
  try{profileImageUrl=validatedRegistrationAvatar(payload.profileImageUrl);}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Avatar inválido."},{status:400});}
  const accountType = payload.accountType === "empresa" ? "empresa" : payload.accountType === "particular" ? "particular" : null;
  const taxId = typeof payload.taxId === "string" ? onlyDigits(payload.taxId) : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const name = typeof payload.name === "string" ? payload.name.trim().replace(/\s+/g, " ") : "";
  const rawWhatsapp = typeof payload.whatsapp === "string" ? onlyDigits(payload.whatsapp) : "";
  const whatsapp=rawWhatsapp.startsWith("55")&&rawWhatsapp.length>=12?rawWhatsapp.slice(2):rawWhatsapp;
  const password = typeof payload.password === "string" ? payload.password : "";

  if (!accountType) return NextResponse.json({ error: "Escolha Particular ou Empresa." }, { status: 400 });
  const validTaxId = accountType === "particular" ? isValidCpf(taxId) : isValidCnpj(taxId);
  if (!validTaxId) return NextResponse.json({ error: `${accountType === "particular" ? "CPF" : "CNPJ"} inválido.` }, { status: 400 });
  if (!emailPattern.test(email)) return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
  if (name.length < 3 || name.length > 120) return NextResponse.json({ error: "Informe o nome completo ou a razão social." }, { status: 400 });
  if (!/^[1-9]\d{9,10}$/.test(whatsapp)) return NextResponse.json({ error: "Informe um WhatsApp válido com DDD." }, { status: 400 });
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return NextResponse.json({ error: "A senha deve ter pelo menos 8 caracteres, com letras e números." }, { status: 400 });
  }

  const duplicate = await findCustomerDuplicate(email, taxId);
  if (duplicate) {
    return NextResponse.json(
      { error: duplicate.taxId === taxId ? "CPF/CNPJ já cadastrado." : "E-mail já cadastrado." },
      { status: 409 },
    );
  }

  try{
    await mandatoryWhatsappConfiguration();
  }catch(error){
    return NextResponse.json({error:error instanceof RegistrationWhatsappError?error.message:"A confirmação pelo WhatsApp está temporariamente indisponível. Tente novamente mais tarde."},{status:503});
  }

  let pending:Awaited<ReturnType<typeof createPendingRegistration>>|null=null;
  try {
    if(!await claimRegistrationDelivery(whatsapp,request.headers.get("cf-connecting-ip")||undefined))throw new RegistrationWhatsappError(false,429);
    pending=await createPendingRegistration({accountType,taxId,email,name,whatsapp,password,profileImageUrl},{channel:"whatsapp"});
    await sendMandatoryRegistrationWhatsapp({whatsapp,code:pending.code,rateReserved:true});
    await markPendingWhatsappSent(pending.id);
  } catch(error) {
    if(pending)await deletePendingRegistration(pending.id).catch(()=>undefined);
    return NextResponse.json({error:error instanceof RegistrationWhatsappError?error.message:"Não foi possível iniciar a confirmação pelo WhatsApp. Tente novamente."},{status:error instanceof RegistrationWhatsappError?error.status:503});
  }
  // Provider accepted the WhatsApp challenge. The registration stays pending;
  // the welcome email is informational, never an activation channel.
  const welcome=await sendPendingRegistrationWelcome({email,name}).catch(()=>({accepted:false,source:"fallback" as const}));
  return NextResponse.json({
    ok:true,verificationRequired:true,registrationId:pending.id,expiresAt:pending.expiresAt,
    email,whatsapp,deliveryChannels:["whatsapp"],welcomeEmailSent:welcome.accepted,welcomeTextSource:welcome.source,
  });
}
