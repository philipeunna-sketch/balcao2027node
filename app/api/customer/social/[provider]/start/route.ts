import {NextResponse} from 'next/server';
import {beginSocialAuth,SOCIAL_STATE_COOKIE,SOCIAL_STATE_AGE,SocialAuthError} from '../../../../../../db/social-auth';
import {providerOf} from '../../../../../../lib/social-oauth';
import {redirectSocialError,socialCookie} from '../../http';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{provider:string}>}){try{const provider=providerOf((await params).provider);if(!provider)throw new SocialAuthError('unavailable');const result=await beginSocialAuth(provider,new URL(request.url).searchParams.get('returnTo'));const response=NextResponse.redirect(result.url,{status:303,headers:{'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer'}});response.cookies.set(SOCIAL_STATE_COOKIE,result.browser,{...socialCookie,maxAge:SOCIAL_STATE_AGE});return response;}catch(e){return redirectSocialError(e);}}
