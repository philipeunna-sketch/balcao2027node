import { NextResponse } from "next/server";
import { createPasswordResetByEmail,createPasswordResetByTaxId,isValidCpf,isValidCnpj,onlyDigits } from "../../../../../db/customer-auth";
import { usableImportEmail } from "../../../../../lib/customer-import";
import { sendPasswordResetEmail } from "../../../../../db/verification-delivery";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { taxId?: unknown; email?: unknown; identifier?:unknown };
  const identifier=String(body.identifier||body.email||body.taxId||"").trim();
  const email=identifier.toLowerCase(),taxId=onlyDigits(identifier);
  const isEmail=usableImportEmail(email);
  if(!isEmail&&!(isValidCpf(taxId)||isValidCnpj(taxId)))return NextResponse.json({error:"Informe um e-mail, CPF ou CNPJ válido."},{status:400});
  const reset=isEmail?await createPasswordResetByEmail(email):await createPasswordResetByTaxId(taxId);
  if(reset)await sendPasswordResetEmail(reset).catch(()=>undefined);
  // Same response for unknown, blocked, duplicate or recently requested accounts.
  return NextResponse.json({ message:"Se o cadastro estiver ativo, enviaremos as instruções ao e-mail registrado." });
}
