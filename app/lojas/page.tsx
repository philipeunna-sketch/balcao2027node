import type { Metadata } from "next";
import { listPublicStoreDirectory, listModelStores } from "../../db/stores";
import { StoreDirectory, directoryOptions } from "../storefront";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lojas Virtuais | Balcão", description: "Encontre imobiliárias, lojas de veículos e lojas virtuais com catálogos completos no Balcão.", alternates: { canonical: "/lojas" } };

export default async function StoresPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const options=directoryOptions(await searchParams);
  const [stores,models]=await Promise.all([listPublicStoreDirectory(),listModelStores()]);
  const pairs=stores.map(store=>[store.id,store.listingCount] as const);
  return <StoreDirectory eyebrow="Diretório profissional" title="Lojas Virtuais" description="Encontre empresas com estoque organizado, página própria e anúncios completos." stores={stores} counts={Object.fromEntries(pairs)} options={options} models={models} />;
}
