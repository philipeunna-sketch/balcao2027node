import {NextResponse} from 'next/server';
import {getAdminFromRequest} from '../../../db/admin-auth';
import {getCustomerBySessionToken,readCustomerCookie} from '../../../db/customer-auth';
import {readPublicProfile,savePublicProfile,requireContentOwner} from '../../../db/public-profiles';
export const dynamic='force-dynamic';
async function identity(r:Request){const selected=new URL(r.url).searchParams.get('userId');if(selected){const admin=await getAdminFromRequest(r);if(!admin)throw new Error('Acesso não autorizado.');return {id:await requireContentOwner(selected),actor:'admin:'+admin.id};}const c=await getCustomerBySessionToken(readCustomerCookie(r));if(!c)throw new Error('Sessão expirada.');return{id:c.id,actor:'customer:'+c.id};}
export async function GET(r:Request){try{const who=await identity(r);return NextResponse.json({profile:await readPublicProfile(who.id)},{headers:{'Cache-Control':'no-store'}});}catch(e){return NextResponse.json({error:(e as Error).message},{status:401});}}
export async function PUT(r:Request){try{if(r.headers.get('origin')!==new URL(r.url).origin)throw new Error('Origem inválida.');const who=await identity(r);const profile=await savePublicProfile(who.id,await r.json(),who.actor);return NextResponse.json({profile},{headers:{'Cache-Control':'no-store'}});}catch(e){return NextResponse.json({error:(e as Error).message},{status:400});}}
