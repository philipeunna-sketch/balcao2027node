import type {Metadata} from 'next';
import {cookies} from 'next/headers';
import {redirect,notFound} from 'next/navigation';
import {CUSTOMER_SESSION_COOKIE,getCustomerBySessionToken} from '../../../../db/customer-auth';
import {virtualStorePlans,type StorePlanCode} from '../../../../db/stores';
import {PortalFooter,PortalHeader} from '../../../shared';
import {StoreCheckout} from '../store-checkout';
export const metadata:Metadata={title:'Contratar loja virtual | Jornal Balcão',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function PlanPage({params}:{params:Promise<{plan:string}>}){
 const {plan}=await params;
 if(plan!=='store-free'&&plan!=='store-pro'&&plan!=='store-unlimited')notFound();
 const code=plan as StorePlanCode;
 const jar=await cookies(),user=await getCustomerBySessionToken(jar.get(CUSTOMER_SESSION_COOKIE)?.value);
 if(!user)redirect(`/lojista/login?returnTo=${encodeURIComponent(`/lojista/contratar/${code}`)}`);
 return <main><PortalHeader/><StoreCheckout plan={virtualStorePlans[code]} customerName={user.name}/><PortalFooter/></main>;
}
