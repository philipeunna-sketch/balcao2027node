import {NextResponse} from "next/server";
import {getCustomerBySessionToken,readCustomerCookie} from "../../../../../db/customer-auth";
import {checkStoreSubscription} from "../../../../../db/store-subscriptions";
export async function GET(request:Request){
 const customer=await getCustomerBySessionToken(readCustomerCookie(request));if(!customer)return NextResponse.json({error:"Sessão expirada."},{status:401});
 const id=new URL(request.url).searchParams.get("requestId")||"";
 const result=await checkStoreSubscription(id,customer.id);return result?NextResponse.json(result,{headers:{"Cache-Control":"no-store"}}):NextResponse.json({error:"Pedido não encontrado."},{status:404});
}
export const dynamic="force-dynamic";
