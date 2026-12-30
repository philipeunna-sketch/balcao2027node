import type { Metadata } from "next";
import { listPublicStoreDirectory, listModelStores } from "../../db/stores";
import { StoreDirectory, directoryOptions } from "../storefront";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Imobiliárias | Balcão", description: "Consulte imobiliárias e seus anúncios de casas, apartamentos, terrenos e imóveis comerciais.", alternates: { canonical: "/imobiliarias" } };

export default async function RealEstateStoresPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const options=directoryOptions(await searchParams, "real_estate");
  const [stores,models]=await Promise.all([listPublicStoreDirectory(),listModelStores()]);
  const pairs=stores.map(store=>[store.id,store.listingCount] as const);
  return <StoreDirectory eyebrow="Imóveis" title="Imobiliárias" description="Imobiliárias ativas e seus anúncios publicados no portal." stores={stores} counts={Object.fromEntries(pairs)} options={options} models={models} />;
}
