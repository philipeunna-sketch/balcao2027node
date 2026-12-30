import {storePurchaseLink} from "./store-purchase.ts";
// Shared UI validation. Server validates the same setting and destination independently.
export type StorePurchaseMode = "classified" | "affiliate";
export const storePurchaseMode = (value: unknown): StorePurchaseMode => value === "affiliate" ? "affiliate" : "classified";
export const storePurchaseModeLabels: Record<StorePurchaseMode, string> = {
  classified: "Somente anúncios",
  affiliate: "Anúncios com botão Comprar (link externo/afiliado)",
};
export function listingPurchaseUrlFields(mode: unknown, value: unknown, previous?: string | null): {externalUrl?: string | null} {
  // Classified mode must never leak or erase a saved affiliate link.
  if (storePurchaseMode(mode) !== "affiliate" || (previous !== undefined && (value || null) === (previous || null))) return {};
  if (value == null || typeof value === "string" && !value.trim()) return {externalUrl: null};
  if (typeof value !== "string" || !/^https:\/\//i.test(value.trim()) || value.length > 1000 || /[\u0000-\u0020\u007f]/.test(value.trim())) throw new Error("Informe um link de compra HTTPS válido.");
  const url=storePurchaseLink("affiliate",value.trim());
  if(!url||url.length>1000)throw new Error("Informe um link de compra HTTPS válido.");
  return {externalUrl:url};
}
