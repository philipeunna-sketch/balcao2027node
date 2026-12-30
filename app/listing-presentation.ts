import type { PublicListing } from "../db/public-listings";
import { mapCategory } from "./categories";
import { listingPath } from "../lib/listing-url";
import { LISTING_IMAGE_PLACEHOLDER, normalizeListingImages } from "../lib/listing-images";

export type PortalListing = {
  id: string;
  slug?: string;
  url?: string;
  title: string;
  category: string;
  subcategory?: string;
  location: string;
  price: number;
  priceLabel: string;
  image: string;
  age: string;
  description: string;
  negotiationType?: string;
  attributes?: Record<string, string | number | boolean>;
  features?: string[];
  featured?: boolean;
  storeListing?: boolean;
  imported?: boolean;
  status?: string;
  publicationType?: string;
  featuredPlan?: string | null;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  paymentAmountCents?: number | null;
  paymentExpiresAt?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAt?: string;
  images?: string[];
  videoUrl?: string;
  sellerName?: string;
  sellerEmail?: string;
  analytics?: {
    views: number;
    pageViews: number | null;
    sessions: number | null;
    cardClicks?: number | null;
    phoneClicks: number;
    whatsappClicks: number;
  };
  sellerAvatar?: string;
  property?: {
    transaction?: string;
    type?: string;
    state?: string;
    city?: string;
    neighborhood?: string;
    address?: string;
    features?: string[];
  };
  vehicle?: {
    type?: "carro" | "moto" | "caminhao" | "utilitario";
    brand?: string;
    model?: string;
    transmission?: string;
    fuel?: string;
    year?: number;
    features?: string[];
  };
};

export type ApiListing = PublicListing;

export function fromApi(item: ApiListing): PortalListing {
  const mappedCategory = mapCategory(item.category, item.title);
  const savedVehicleType = String(item.attributes?.vehicleType || "");
  const vehicleType =
    savedVehicleType === "motos"
      ? "moto"
      : savedVehicleType === "caminhoes"
        ? "caminhao"
        : savedVehicleType === "utilitarios"
          ? "utilitario"
        : savedVehicleType === "carros"
          ? "carro"
          : /moto|yamaha|honda cg|fazer|biz/i.test(item.title)
            ? "moto"
            : /caminh|scania|volvo fh|mercedes atego/i.test(item.title)
              ? "caminhao"
              : /van|furgão|utilit|sprinter|ducato/i.test(item.title)
                ? "utilitario"
                : "carro";
  const knownBrands = [
    "Chevrolet",
    "Volkswagen",
    "Fiat",
    "Ford",
    "Toyota",
    "Honda",
    "Hyundai",
    "Renault",
    "Jeep",
    "Nissan",
    "Yamaha",
    "Kawasaki",
    "BMW",
    "Mercedes-Benz",
    "Volvo",
    "Scania",
  ];
  const brand = knownBrands.find((value) =>
    item.title.toLowerCase().includes(value.toLowerCase()),
  );
  const year =
    Number(item.title.match(/\b(19|20)\d{2}\b/)?.[0] || 0) || undefined;
  const isVehicle = mappedCategory === "Veículos";
  const sellerName = item.seller?.name;
  const sellerAvatar = item.seller?.avatar;
  const listingImages = normalizeListingImages([item.coverImage, ...(item.images || [])]);
  const subcategory =
    item.subcategory ||
    (vehicleType === "moto"
      ? "Motos"
      : vehicleType === "caminhao"
        ? "Caminhões"
        : "Carros, vans e utilitários");
  return {
    id: item.id,
    slug: item.slug,
    url: item.url || listingPath(item.slug),
    title: item.title,
    category: mappedCategory,
    subcategory: isVehicle ? subcategory : item.subcategory,
    location: item.locationLabel || "",
    latitude: item.latitude ?? undefined,
    longitude: item.longitude ?? undefined,
    price: item.price ?? 0,
    priceLabel: item.formattedPrice,
    image: listingImages[0] || LISTING_IMAGE_PLACEHOLDER,
    images: listingImages,
    videoUrl:
      typeof item.attributes?.videoUrl === "string"
        ? item.attributes.videoUrl
        : undefined,
    age: item.createdAt
      ? new Date(item.createdAt).toLocaleDateString("pt-BR", { timeZone: "UTC" })
      : "Recente",
    description:
      item.description ||
      "Entre em contato com o anunciante para mais informações.",
    featured: Boolean(item.featured),
    storeListing: Boolean(item.storeListing),
    imported: Boolean(item.imported),
    status: item.status,
    publicationType: item.publicationType,
    featuredPlan: item.featuredPlan,
    paymentStatus: item.paymentStatus,
    paymentMethod: item.paymentMethod,
    paymentAmountCents: item.paymentAmountCents,
    paymentExpiresAt: item.paymentExpiresAt,
    negotiationType: item.negotiationType,
    attributes: item.attributes,
    features: item.features || [],
    createdAt: item.createdAt || undefined,
    sellerName: sellerName || "Importador Balcão",
    sellerEmail: item.seller?.email,
    analytics: item.analytics,
    sellerAvatar,
    property:
      mappedCategory === "Imóveis"
        ? {
            transaction:
              item.negotiationType ||
              (/alug|loca/i.test(`${item.title} ${item.description}`)
                ? "Aluguel"
                : /temporada/i.test(`${item.title} ${item.description}`)
                  ? "Temporada"
                  : "Venda"),
            type: String(
              item.attributes?.propertyType ||
                (/apartamento|apto/i.test(item.title)
                  ? "Apartamento"
                  : /casa/i.test(item.title)
                    ? "Casa"
                    : /terreno|lote/i.test(item.title)
                      ? "Terreno"
                      : "Imóvel"),
            ),
            address: item.locationLabel || "",
            features: item.features || [],
          }
        : undefined,
    vehicle: isVehicle
      ? {
          type: vehicleType,
          brand: String(item.attributes?.brand || brand || ""),
          model: String(
            item.attributes?.model ||
              (brand
                ? item.title
                    .replace(new RegExp(brand, "i"), "")
                    .replace(/\b(19|20)\d{2}\b.*$/, "")
                    .trim()
                : ""),
          ),
          transmission: String(item.attributes?.transmission || ""),
          fuel: String(item.attributes?.fuel || ""),
          year: Number(item.attributes?.year || year || 0) || undefined,
          features: item.features || [],
        }
      : undefined,
  };
}

