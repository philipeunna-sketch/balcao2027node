export const SITE_ICON_SIZES=[48,180,192,512] as const;
export type SiteIconSize=typeof SITE_ICON_SIZES[number];
export type SiteIconSet={version:string;icons:Record<SiteIconSize,string>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const siteIconKey=(version:string,size:SiteIconSize)=>`site-icon-${version}-${size}.png`;
export function siteIconSet(version:string):SiteIconSet{
 if(!uuid.test(version))throw new Error("Versão de ícone inválida.");
 return {version,icons:Object.fromEntries(SITE_ICON_SIZES.map(size=>[size,`/api/media/${siteIconKey(version,size)}`])) as Record<SiteIconSize,string>};
}
export function publicSiteIcon(settings:Record<string,unknown>):SiteIconSet|null{
 const value=settings.site_icon_set;
 // Only the server-minted version is used. Never render a URL from settings.
 if(typeof value!=="string"||!uuid.test(value))return null;
 return siteIconSet(value);
}
