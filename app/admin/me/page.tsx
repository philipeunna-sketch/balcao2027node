import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {ADMIN_SESSION_COOKIE,getAdminBySessionToken} from '../../../db/admin-auth';
import AdminOwnProfilePage from './profile-client';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const session=await getAdminBySessionToken((await cookies()).get(ADMIN_SESSION_COOKIE)?.value);if(!session)redirect('/admin/login');
 return <AdminOwnProfilePage edit={(await searchParams).edit==='1'}/>;
}
