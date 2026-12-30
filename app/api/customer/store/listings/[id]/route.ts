import { NextResponse } from "next/server";
import { getCustomerBySessionToken, readCustomerCookie } from "../../../../../../db/customer-auth";
import { deleteManualStoreListing, getVirtualStoreByUser,storePlanIsCurrent,setStoreListingFeatured } from "../../../../../../db/stores";

export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){const origin=request.headers.get("origin");if(!origin||origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});const customer=await getCustomerBySessionToken(readCustomerCookie(request));if(!customer)return NextResponse.json({error:"Sessão expirada."},{status:401});const store=await getVirtualStoreByUser(customer.id);if(!store)return NextResponse.json({error:"Loja não encontrada."},{status:404});if(!storePlanIsCurrent(store))return NextResponse.json({error:"Plano inativo."},{status:403});const {id}=await params;await deleteManualStoreListing(store,id);return NextResponse.json({ok:true});}
export const dynamic="force-dynamic";

export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
 const origin=request.headers.get("origin");if(!origin||origin!==new URL(request.url).origin)return NextResponse.json({error:"Origem não autorizada."},{status:403});
 const customer=await getCustomerBySessionToken(readCustomerCookie(request));if(!customer)return NextResponse.json({error:"Sessão expirada."},{status:401});
 const store=await getVirtualStoreByUser(customer.id);if(!store)return NextResponse.json({error:"Loja não encontrada."},{status:404});
 const body=await request.json().catch(()=>({})),{id}=await params;
 if(typeof body.featured!=="boolean")return NextResponse.json({error:"Dados inválidos."},{status:400});
 try{await setStoreListingFeatured(store,id,body.featured);return NextResponse.json({ok:true});}catch{return NextResponse.json({error:"Plano pago vigente e cota de destaque são necessários."},{status:409});}
}
