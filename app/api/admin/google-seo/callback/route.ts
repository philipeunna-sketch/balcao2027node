import { NextResponse } from 'next/server';
import { adminAccess,seoState,PRIVATE_SEO,crypt,oauthCallback } from '../../../../../lib/seo-admin';
import { writePortalSettings } from '../../../../../db/settings';
import { SITE_URL } from '../../../../../lib/site-url';
export async function GET(request:Request){
 try {
  const admin=await adminAccess(request),{privateState:p}=await seoState(),url=new URL(request.url);
  if(!p.state||url.searchParams.get('state')!==p.state||p.stateAdmin!==admin.id||p.stateExpires<Date.now())throw new Error('Autorização inválida ou expirada. Reinicie a conexão.');
  await writePortalSettings({[PRIVATE_SEO]:{...p,state:null,stateExpires:0}});
  if(url.searchParams.has('error')||!url.searchParams.get('code'))throw new Error('Autorização Google não concedida.');
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:p.clientId,client_secret:await crypt(p.clientSecret,true),redirect_uri:oauthCallback,code:url.searchParams.get('code')!,grant_type:'authorization_code'})});
  const tokens=await r.json() as any;if(!r.ok||!tokens.access_token)throw new Error('Falha na troca da autorização Google.');
  await writePortalSettings({[PRIVATE_SEO]:{...p,state:null,stateExpires:0,tokens:await crypt(JSON.stringify({...tokens,expiresAt:Date.now()+tokens.expires_in*1000})),error:null}});
  return NextResponse.redirect(SITE_URL+'/admin?section=google-seo');
 }catch(e){return new Response((e as Error).message,{status:400,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});}
}
