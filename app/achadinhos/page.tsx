import DealsPage,{generateMetadata as catalogMetadata,type DealSearchParams} from "../promocoes/page";

// Preserve every legacy /achadinhos URL, including ?loja= and search filters,
// while SEO and new navigation use the canonical /promocoes catalog.
export const dynamic="force-dynamic";
export const generateMetadata=catalogMetadata;
export default function AchadinhosAlias(props:{searchParams:Promise<DealSearchParams>}){return <DealsPage {...props}/>;}
