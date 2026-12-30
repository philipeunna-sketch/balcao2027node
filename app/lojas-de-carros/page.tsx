import type { Metadata } from "next";
import { listPublicStoreDirectory, listModelStores } from "../../db/stores";
import { StoreDirectory, directoryOptions } from "../storefront";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lojas de Carros | Balcão", description: "Consulte lojas de veículos e seus estoques de carros e utilitários seminovos.", alternates: { canonical: "/lojas-de-carros" } };

export default async function VehicleStoresPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const options=directoryOptions(await searchParams, "vehicle");
  const [stores,models]=await Promise.all([listPublicStoreDirectory(),listModelStores()]);
  const pairs=stores.map(store=>[store.id,store.listingCount] as const);
  return <StoreDirectory eyebrow="Veículos" title="Lojas de Carros" description="Lojas de veículos ativas e seus anúncios publicados no portal." stores={stores} counts={Object.fromEntries(pairs)} options={options} models={models} />;
}
