import {NextResponse} from 'next/server';
import {SOCIAL_ORIGIN,socialReturnTo} from '../../../../lib/social-oauth';
import {CUSTOMER_SESSION_COOKIE} from '../../../../db/customer-auth';
import {SOCIAL_GRANT_COOKIE,SOCIAL_STATE_COOKIE,SocialAuthError} from '../../../../db/social-auth';
const headers={'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer'};
export const socialJson=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
export function cookie(request:Request,name:string){for(const part of (request.headers.get('cookie')||'').split(';')){const [k,...v]=part.trim().split('=');if(k===name)return v.join('=');}return '';}
export const socialCookie={httpOnly:true,secure:true,sameSite:'lax' as const,path:'/'};
export function redirectSocial(path:string){return NextResponse.redirect(new URL(path,SOCIAL_ORIGIN),{status:303,headers});}
export function redirectSocialError(error:unknown){const code=error instanceof SocialAuthError?error.code:'failed';const response=redirectSocial('/entrar?socialError='+encodeURIComponent(code));response.cookies.set(SOCIAL_STATE_COOKIE,'',{...socialCookie,maxAge:0});return response;}
export function sessionCookies(response:NextResponse,session:{token:string;maxAge:number}){response.cookies.set(CUSTOMER_SESSION_COOKIE,session.token,{...socialCookie,maxAge:session.maxAge});response.cookies.set(SOCIAL_STATE_COOKIE,'',{...socialCookie,maxAge:0});response.cookies.set(SOCIAL_GRANT_COOKIE,'',{...socialCookie,maxAge:0});return response;}
export function completeResponse(result:{session:{token:string;maxAge:number};returnTo:string}){return sessionCookies(socialJson({ok:true,redirect:socialReturnTo(result.returnTo)}),result.session);}
