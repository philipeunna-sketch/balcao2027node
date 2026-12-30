import {readSocialAuthConfig} from '../../../../../db/social-auth-config';
import {providerConfigured} from '../../../../../lib/social-oauth';
import {socialJson} from '../http';
export const dynamic='force-dynamic';
export async function GET(){try{const config=await readSocialAuthConfig();return socialJson({google:providerConfigured(config.google),facebook:providerConfigured(config.facebook)});}catch{return socialJson({google:false,facebook:false});}}
