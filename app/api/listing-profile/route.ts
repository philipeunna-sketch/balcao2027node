import {NextResponse} from 'next/server';
import {advertiserCardForListing} from '../../../db/advertiser-card';
import {profileForListing} from '../../../db/public-profiles';
import {advertiserSlugForListing} from '../../../db/advertisers';
import {verificationForListing,emptyAdvertiserVerification} from '../../../db/advertiser-verifications';
export const dynamic='force-dynamic';
export async function GET(r:Request){const id=new URL(r.url).searchParams.get('listingId');if(!id||id.length>300)return NextResponse.json({error:'Anúncio inválido'},{status:400});const [profile,advertiserSlug,verification,advertiserCard]=await Promise.all([profileForListing(id),advertiserSlugForListing(id),verificationForListing(id).catch(()=>emptyAdvertiserVerification()),advertiserCardForListing(id).catch(()=>null)]);return NextResponse.json({profile,advertiserSlug,verification,advertiserCard},{headers:{'Cache-Control':'no-store'}});}
