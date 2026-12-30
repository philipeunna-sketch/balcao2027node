"use client";
/* eslint-disable @next/next/no-html-link-for-pages, @next/next/no-img-element */

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  migrateCategoryName,
  normalizePortalCategories,
  PortalCategory,
  portalCategories,
} from "../categories";
import {
  PortalListing,
  portalListings,
} from "../shared";
import { defaultDiscoverPages, DiscoverPage } from "../discover-data";
import { createProfilePreview, uploadProfileImage, validateProfileImage } from "../profile-image-client";
import LegalPublicationsManager from "./legal-publications-manager";
import VideosManager from "./videos-manager";
import DealsManager from "./deals-manager";
import ReviewsManager from "./reviews-manager";
import UserContentManager from "./user-content-manager";
import LeadsManager from "./leads-manager";
import CustomerImport from "./customer-import";
import AdminUserEditorPage from "./admin-user-editor-page";
import CatalogEditorPage, { CatalogEditorCard } from "./catalog-editor-page";
import NewsManager,{NewsWordPressSettings} from "./news-manager";
import InstagramFeedSettings from "./instagram-feed-settings";
import {PublicProfileFields} from "../public-profile-editor";
import {emptyPublicProfile, publicContactFields, type PublicProfile} from "../../lib/public-profile";
import GoogleSeoManager from "./google-seo-manager";
import AnalyticsManager, {GA4Connection} from "./analytics-manager";
import BackupManager from "./backup-manager";
import DatabaseConnection from "./database-connection";
import R2Connection from "./r2-connection";
import HeadTagsSettings from "./head-tags-settings";
import ProjectSettingsTabs from "./project-settings-tabs";
import AdminProfileMenu from "./admin-profile-menu";
import BingWebmasterSettings from "./bing-webmaster-settings";
import TransactionalEmailSettings from "./transactional-email-settings";
import SocialAuthSettings from "./social-auth-settings";
import AuthImagesSettings from "./auth-images-settings";
import SiteIconSettings from "./site-icon-settings";
import VimeoSettings from "./vimeo-settings";
import PagesManager from "./pages-manager";
import BannersManager from "./banners-manager";
import FinanceManager from "./finance-manager";
import AdminStoresManager from "./store-manager";
import {adminStoreStatus,type AdminStore,type AdminStorePlan} from "../../lib/admin-store-view";
import {asFinancePreset} from "../../lib/admin-finance";
import {baseAdminRoute,isAdminSection,CUSTOMER_TABS,adminParentRoute,type AdminRoute,type Section,type CustomerTab} from "../../lib/admin-history";
import {installAdminNavigation,navigateAdmin,closeAdminRoute,confirmAdminDiscard,clearAdminDirty,markAdminEditorDirty} from "./admin-navigation";
import {DEFAULT_AVATAR} from "../../lib/avatar-defaults";
import DefaultAvatarPicker from "../default-avatar-picker";
import LandingPagesManager from "./landing-pages-manager";
import CallCampaignsManager from "./call-campaigns-manager";
import AIIntegrator, { aiChatIsReady, type AIIntegratorState } from "./ai-integrator";
import { SITE_URL } from "../../lib/site-url";
import { encryptMercadoPagoCard, MercadoPagoCardFields } from "../mercadopago-card";
import { LISTING_IMAGE_PLACEHOLDER, listingCoverImage, normalizeListingImages } from "../../lib/listing-images";
import { listingPath } from "../../lib/listing-url";
import { adminListingStatus as listingStatusLabel } from "./listing-workspace";
import AdminOverview, {type OverviewTotals} from "./overview";
import {applyAdvertiserFilters, advertiserPlanOptions} from "../../lib/admin-advertiser-filters";
import {
  BarChart3,
  Bot,
  Car,
  Clock,
  Compass,
  CreditCard,
  DatabaseBackup,
  ExternalLink,
  FileText,
  FolderTree,
  Gauge,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Mail,
  Menu,
  Newspaper,
  PanelsTopLeft,
  PhoneCall,
  PlayCircle,
  Plus,
  Scale,
  Star,
  Settings,
  Store,
  Tags,
  Users,
  type LucideIcon,
} from "lucide-react";

function listingImageFromApi(item: Record<string, unknown>) {
  const images = normalizeListingImages(Array.isArray(item.images) ? item.images : []);
  return listingCoverImage(item.coverImage, images) || LISTING_IMAGE_PLACEHOLDER;
}

type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: "Administrador" | "Anunciante";
  status: "Ativo" | "Pendente" | "Bloqueado";
  accountType?: "particular" | "empresa";
  taxId?: string;
  whatsapp?: string;
  profileImageUrl?: string | null;
  publicSlug?: string | null;
  isAdmin?: boolean;
  systemAdmin?: boolean;
  createdAt?: string;
  activeAds?: number;
  adLimit?: number;
  planName?: string;
  planCode?: string;
  outstandingInvoices?: number;
  outstandingAmountCents?: number;
  pendingFields?: string[];
  allowIncompleteEdit?: boolean;
};
type ManagedUserDraft = {
  accountType: "particular" | "empresa";
  taxId: string;
  name: string;
  email: string;
  whatsapp: string;
  password: string;
  profileImageUrl: string;
  publicSlug: string;
  isAdmin: boolean;
};
type CatalogBrand = {
  code: string;
  name: string;
  models?: { code: string; name: string }[];
};
type VehicleCatalog = Record<"carros" | "motos" | "caminhoes", CatalogBrand[]>;
type GoogleMapsTestResult = { ok: boolean; configured?: boolean; keyHint?: string; services: Record<string, { ok: boolean; message: string }>; defaultLocation?: { label: string; latitude: number; longitude: number; source: string }; error?: string };
type AnalyticsDashboard = {
  range: "24h" | "7d" | "30d"; generatedAt: string;
  summary: { activeVisitors: number; pageviews: number; sessions: number; totalPageviews: number; totalSessions: number };
  topPages: Array<{ path: string; pageviews: number; sessions: number }>;
  activePages: Array<{ path: string; visitors: number }>;
  listings: Array<{ id: string; slug: string; title: string; pageviews: number; sessions: number }>;
};
type AssistantConversationSummary = { id: string; ipAddress: string; userAgent: string; customerUserId?: number | null; customerName?: string | null; customerEmail?: string | null; status: string; consentAt: string; lastMessageAt: string; createdAt: string; messageCount: number; lastMessage?: string | null };

type NewsletterSubscriber={id:string;email:string;status:string;source:string;consentAt:string;welcomeSentAt:string|null;createdAt:string};
type NewsletterCampaign={id:string;subject:string;preheader:string;heading:string;intro:string;html:string;status:string;recipientCount:number;sentCount:number;failedCount:number;createdAt:string;sentAt:string|null};

function testGoogleMapsInBrowser() {
  return new Promise<GoogleMapsTestResult>((resolve) => {
    const frame = document.createElement("iframe");
    frame.title = "Teste da integração do Google Maps";
    frame.style.cssText = "position:fixed;left:-20px;bottom:-20px;width:4px;height:4px;opacity:0;pointer-events:none;border:0";
    let finished = false;
    const cleanup = () => { window.removeEventListener("message", receive); frame.remove(); };
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.contentWindow || event.data?.source !== "balcao-google-maps-test") return;
      finished = true; cleanup(); resolve(event.data as GoogleMapsTestResult);
    };
    window.addEventListener("message", receive);
    frame.src = `/api/admin/google-maps-browser-test?t=${Date.now()}`;
    document.body.appendChild(frame);
    window.setTimeout(() => {
      if (finished) return;
      cleanup();
      resolve({ ok: false, services: { mapsJavascript: { ok: false, message: "O teste no domínio excedeu o tempo limite." }, places: { ok: false, message: "Places não pôde ser testada." }, geocoding: { ok: false, message: "Geocodificação não pôde ser testada." } } });
    }, 18000);
  });
}

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    return JSON.parse(localStorage.getItem(key) || "") as T;
  } catch {
    return fallback;
  }
}

function userDigits(value: string) { return value.replace(/\D/g, ""); }
function maskUserCpf(value: string) {
  return userDigits(value).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}
function maskUserCnpj(value: string) {
  return userDigits(value).slice(0, 14).replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}
function maskUserPhone(value: string) {
  const raw = userDigits(value);
  const number = (raw.startsWith("55") && raw.length >= 12 ? raw.slice(2) : raw).slice(0, 11);
  if (number.length <= 10) return number.replace(/(\d{2})(\d{0,4})(\d{0,4})/, (_, ddd, first, last) => `(${ddd}${ddd.length === 2 ? ") " : ""}${first}${last ? `-${last}` : ""}`);
  return number.replace(/(\d{2})(\d{0,5})(\d{0,4})/, (_, ddd, first, last) => `(${ddd}) ${first}${last ? `-${last}` : ""}`);
}

const emptyManagedUser: ManagedUserDraft = { accountType: "particular", taxId: "", name: "", email: "", whatsapp: "", password: "", profileImageUrl: DEFAULT_AVATAR, publicSlug: "", isAdmin: false };

export default function AdminDashboard({ adminEmail }: { adminEmail: string }) {
  const [managedContentUser,setManagedContentUser]=useState<AdminUser|null>(null);
  const [managedContentTab,setManagedContentTab]=useState("Perfil público");
  const [userListPage,setUserListPage]=useState(0);
  const [userListOrder,setUserListOrder]=useState("date");
  const [userListStatus,setUserListStatus]=useState("");
  const [userListAccountType,setUserListAccountType]=useState("");
  const [userListPlan,setUserListPlan]=useState("");
  const [userListActivity,setUserListActivity]=useState("");
  const [userListFinance,setUserListFinance]=useState("");
  const [userListPending,setUserListPending]=useState("");
  const [userListStore,setUserListStore]=useState<""|"with"|"without">("");
  const [adminRoute,setAdminRoute]=useState<AdminRoute>(baseAdminRoute);
  const section=adminRoute.section,financeFilter=adminRoute.finance||"all";
  const setSection=(next:Section)=>navigateAdmin({section:next});
  const [overviewTotals,setOverviewTotals]=useState<OverviewTotals|null>(null);
  useEffect(()=>{if(section==="painel")fetch("/api/admin/overview-totals",{cache:"no-store"}).then(async r=>{if(r.ok)setOverviewTotals(await r.json());}).catch(()=>{});},[section]);
  const fullListingsLoaded = useRef(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useEffect(()=>installAdminNavigation(route=>{setAdminRoute(route);setMobileMenuOpen(false);}),[]);
  const [listings, setListings] = useState<PortalListing[]>(portalListings);
  const [users, setUsers] = useState<AdminUser[]>([]);
  useEffect(()=>{
    if(section!=="usuarios"||!adminRoute.customerId){setManagedContentUser(null);return;}
    const user=users.find(u=>u.id==="customer-"+adminRoute.customerId);
    if(user){setManagedContentTab(CUSTOMER_TABS[adminRoute.customerTab||"dados"]);setManagedContentUser(user);}
    else setManagedContentUser(null);
  },[section,adminRoute.customerId,adminRoute.customerTab,users]);
  function openManagedContent(user:AdminUser,tab:CustomerTab){return navigateAdmin({section:"usuarios",customerId:user.id.replace(/^customer-/,""),customerTab:tab});}
  const [stores,setStores]=useState<AdminStore[]>([]),[storePlans,setStorePlans]=useState<AdminStorePlan[]>([]),[storesLoaded,setStoresLoaded]=useState(false),[storesError,setStoresError]=useState("");
  const [subscribers,setSubscribers]=useState<NewsletterSubscriber[]>([]);const [campaigns,setCampaigns]=useState<NewsletterCampaign[]>([]);const [newsletterBusy,setNewsletterBusy]=useState(false);const [newsletterStatus,setNewsletterStatus]=useState("");const [subscriberEmail,setSubscriberEmail]=useState("");const [manualEmail,setManualEmail]=useState({email:"",subject:"",message:""});const [campaignPreview,setCampaignPreview]=useState<NewsletterCampaign|null>(null);
  const [tasks, setTasks] = useState<Array<{ id: string; text: string; done: boolean }>>(() => readLocal("balcao-admin-tasks", []));
  const [subscriberCreating,setSubscriberCreating]=useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [userFormOpen, setUserFormOpen] = useState(false);
  const [customerImportOpen,setCustomerImportOpen]=useState(false);
  const userEditorRef = useRef<HTMLElement>(null);
  const [userDraft, setUserDraft] = useState<ManagedUserDraft>(emptyManagedUser);
  const [userBusy, setUserBusy] = useState(false);
  const [userError, setUserError] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [userPhotoFile, setUserPhotoFile] = useState<File | null>(null);
  const [userPhotoPreview, setUserPhotoPreview] = useState("");
  const [adminUserQuery, setAdminUserQuery] = useState("");
  const [sendUserWelcome, setSendUserWelcome] = useState(true);
  const [newUserStorePlan,setNewUserStorePlan]=useState("");
  const [newUserPublicProfile,setNewUserPublicProfile]=useState<PublicProfile>(emptyPublicProfile);
  useEffect(() => {
    if (section !== "usuarios" || !userFormOpen) return;
    const frame = requestAnimationFrame(() => {
      userEditorRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
      userEditorRef.current?.querySelector<HTMLElement>("#user-form-title")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [section, userFormOpen, editingUser]);
  const [notice, setNotice] = useState("");
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [adminListingQuery, setAdminListingQuery] = useState("");
  const [adminListingCategory, setAdminListingCategory] = useState("");
  const [adminListingStatus, setAdminListingStatus] = useState("");
  const [adminListingFrom, setAdminListingFrom] = useState("");
  const [adminListingTo, setAdminListingTo] = useState("");
  const [adminListingPage, setAdminListingPage] = useState(1);
  const [adminListingRows, setAdminListingRows] = useState<PortalListing[]>([]);
  const [adminListingTotal, setAdminListingTotal] = useState(0);
  const [adminPendingCount, setAdminPendingCount] = useState(0);
  const [adminListingLoading, setAdminListingLoading] = useState(true);
  const [adminListingError, setAdminListingError] = useState("");
  const [adminListingRefresh, setAdminListingRefresh] = useState(0);
  const [logo] = useState("/logo-balcao.jpg");
  const [siteName, setSiteName] = useState("Portal Balcão");

  const [mapProvider, setMapProvider] = useState<"google" | "mapbox">("google");
  const [googleMapsApi, setGoogleMapsApi] = useState("");
  const [hasGoogleMapsApi, setHasGoogleMapsApi] = useState(false);
  const [googleMapsKeyHint, setGoogleMapsKeyHint] = useState("");
  const [mapboxAccessToken, setMapboxAccessToken] = useState("");
  const [hasMapboxApi, setHasMapboxApi] = useState(false);
  const [mapboxKeyHint, setMapboxKeyHint] = useState("");
  const [googleMapsStatus, setGoogleMapsStatus] = useState("");
  const [googleMapsBusy, setGoogleMapsBusy] = useState(false);
  const [googleMapsTest, setGoogleMapsTest] = useState<GoogleMapsTestResult | null>(null);
  const [aiChatReady,setAiChatReady]=useState(false);
  const [assistantConversations, setAssistantConversations] = useState<AssistantConversationSummary[]>([]);
  const [assistantConversationsBusy, setAssistantConversationsBusy] = useState(false);
  const [mercadoPago, setMercadoPago] = useState<{
    accessToken: string;
    publicKey: string;
    configured: boolean;
    enabled: boolean;
    pixEnabled: boolean;
    cardEnabled: boolean;
    publicKeyHint: string;
    mode: "test" | "production";
    testConfigured: boolean;
    productionConfigured: boolean;
    publicKeyHints: { test: string; production: string };
  }>({ accessToken: "", publicKey: "", configured: false, enabled: false, pixEnabled: true, cardEnabled: true, publicKeyHint: "", mode: "production", testConfigured: false, productionConfigured: false, publicKeyHints: { test: "", production: "" } });
  const [mercadoPagoBusy, setMercadoPagoBusy] = useState(false);
  const [mercadoPagoStatus, setMercadoPagoStatus] = useState("");
  const [mercadoPagoTestMethod, setMercadoPagoTestMethod] = useState<"pix" | "card">("pix");
  const [mercadoPagoTestBusy, setMercadoPagoTestBusy] = useState(false);
  const [mercadoPagoTestResult, setMercadoPagoTestResult] = useState<{
    ok: boolean;
    message: string;
    providerReference?: string;
    qrCodeText?: string;
    qrCodeImage?: string;
  } | null>(null);
  const analyticsRange = "24h";
  const [analyticsDashboard, setAnalyticsDashboard] = useState<AnalyticsDashboard | null>(null);
  const [verificationSettings, setVerificationSettings] = useState({
    resend_api_key: "",
    verification_email_from: "",
    wapi_token: "",
    wapi_instance_id: "",
    wapi_test_whatsapp: "",
  });
  const [configuredVerification, setConfiguredVerification] = useState<Record<string, boolean>>({});
  const [registrationCodeEnabled, setRegistrationCodeEnabled] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState("");
  const [adsTxtDirty,setAdsTxtDirty]=useState(false);
  const [seoSettings, setSeoSettings] = useState({
    analyticsCode: "",
    analyticsConfigured: false,
    analyticsHint: "",
    analyticsMobileCode:"", analyticsMobileConfigured:false, analyticsMobileHint:"", analyticsMobileClear:false,
    analyticsDesktopCode:"", analyticsDesktopConfigured:false, analyticsDesktopHint:"", analyticsDesktopClear:false, adsTxt:"",
    adsenseCode: "",
    adsenseSlot: "",
    adsenseConfigured: false,
    adsenseEnabled: false,
    adsenseHint: "",
    adsenseSlotHint: "",
    siteTitle: "Portal Balcão — Classificados em Belo Horizonte",
    description: "Anúncios classificados de imóveis, veículos, celulares, eletrônicos, serviços e empregos em Belo Horizonte.",
    keywords: "classificados, anúncios, Belo Horizonte, imóveis, veículos, empregos, serviços",
    googleVerification: "",
    schemaEnabled: true,
    sitemapUrl: `${SITE_URL}/sitemap.xml`,
    robotsUrl: `${SITE_URL}/robots.txt`,
  });
  const [googleSearch, setGoogleSearch] = useState({ credentials: "", enabled: false, configured: false, credentialHint: "", siteUrl: SITE_URL, sitemapUrl: `${SITE_URL}/sitemap.xml`, lastSubmittedAt: "" });
  const [googleSearchBusy, setGoogleSearchBusy] = useState(false);
  const [googleSearchStatus, setGoogleSearchStatus] = useState("");
  const [seoBusy, setSeoBusy] = useState(false);
  const [seoStatus, setSeoStatus] = useState("");
  const [cloudflareSettings, setCloudflareSettings] = useState({ apiToken: "", configured: false, tokenHint: "", zoneId: "", zoneName: "", zoneStatus: "", lastTestAt: "", lastPurgeAt: "" });
  const [cloudflareBusy, setCloudflareBusy] = useState(false);
  const [cloudflareStatus, setCloudflareStatus] = useState("");
  const [discoverPages, setDiscoverPages] = useState<DiscoverPage[]>(defaultDiscoverPages);
  const [discoverBusy, setDiscoverBusy] = useState<string | null>(null);
  const [categories, setCategories] =
    useState<PortalCategory[]>(portalCategories);
  const [editingCategory, setEditingCategory] = useState<number | null>(null);
  const [categoryCreating,setCategoryCreating]=useState(false);
  const [categoryType,setCategoryType]=useState("parent");
  function closeCategoryEditor(){setEditingCategory(null);setCategoryCreating(false);window.scrollTo({top:0,behavior:"instant"});}
  const [fipeType, setFipeType] = useState("carros");
  const [fipeBrands, setFipeBrands] = useState<CatalogBrand[]>([]);
  const [fipeModels, setFipeModels] = useState<
    Record<string, { code: string; name: string }[]>
  >({});
  const [fipeStatus, setFipeStatus] = useState("");
  const [fipeBusy,setFipeBusy]=useState(false);
  const [fipeProgress,setFipeProgress]=useState({processed:0,total:0,models:0,errors:0});
  const [fipeStats,setFipeStats]=useState<{brands:Record<string,number>;models:Record<string,number>;last?:{finishedAt?:string;errors?:string[]}|null}>({brands:{},models:{}});
  const [vehicleCatalog, setVehicleCatalog] = useState<VehicleCatalog>({
    carros: [],
    motos: [],
    caminhoes: [],
  });

  useEffect(() => {
    queueMicrotask(() => {
      void loadStores().then(() => loadUsers());
      setSiteName(localStorage.getItem("balcao-site-name") || "Portal Balcão");
      fetch("/api/settings").then((response) => response.json()).then((data) => {
        if (Array.isArray(data.discover_pages) && data.discover_pages.length) setDiscoverPages(data.discover_pages);
        if (Array.isArray(data.categories) && data.categories.length) setCategories(normalizePortalCategories(data.categories));
      }).catch(() => undefined);
      fetch("/api/admin/ai-integrator", {cache:"no-store"}).then(response=>response.ok?response.json():null).then((data:AIIntegratorState|null)=>{if(data&&Array.isArray(data.providers))setAiChatReady(aiChatIsReady(data));}).catch(()=>undefined);
      fetch("/api/admin/map-settings").then((response) => response.json()).then((data) => {
        setMapProvider(data.provider === "mapbox" ? "mapbox" : "google");
        setHasGoogleMapsApi(Boolean(data.googleConfigured)); setHasMapboxApi(Boolean(data.mapboxConfigured));
        if (typeof data.googleKeyHint === "string") setGoogleMapsKeyHint(data.googleKeyHint);
        if (typeof data.mapboxKeyHint === "string") setMapboxKeyHint(data.mapboxKeyHint);
      }).catch(() => undefined);
      fetch("/api/admin/mercadopago-settings").then((response) => response.json()).then((data) => setMercadoPago((current) => ({
        ...current,
        configured: data.configured === true,
        enabled: data.enabled === true,
        pixEnabled: data.pixEnabled !== false,
        cardEnabled: data.cardEnabled !== false,
        publicKeyHint: typeof data.publicKeyHint === "string" ? data.publicKeyHint : "",
        mode: data.mode === "test" ? "test" : "production",
        testConfigured: data.testConfigured === true,
        productionConfigured: data.productionConfigured === true,
        publicKeyHints: {
          test: typeof data.publicKeyHints?.test === "string" ? data.publicKeyHints.test : "",
          production: typeof data.publicKeyHints?.production === "string" ? data.publicKeyHints.production : "",
        },
      }))).catch(() => undefined);
      fetch("/api/admin/fipe-sync").then(response=>response.json()).then(data=>{if(data?.brands)setFipeStats(data);}).catch(()=>undefined);
      fetch("/api/admin/verification-settings").then((response) => response.json()).then((data) => {
        if (data.configured && typeof data.configured === "object") setConfiguredVerification(data.configured);
        setRegistrationCodeEnabled(data.enabled === true);
        setVerificationSettings((current) => ({
          ...current,
          wapi_instance_id: typeof data.instanceId === "string" ? data.instanceId : "",
          wapi_test_whatsapp: typeof data.testWhatsapp === "string" ? maskUserPhone(data.testWhatsapp) : "",
        }));
      }).catch(() => undefined);
      fetch("/api/admin/seo-settings").then((response) => response.json()).then((data) => {
        setSeoSettings((current) => ({ ...current,
          analyticsConfigured: data.analyticsConfigured === true,
          analyticsHint: typeof data.analyticsHint === "string" ? data.analyticsHint : "",
          analyticsMobileConfigured:data.analyticsMobileConfigured===true, analyticsMobileHint:data.analyticsMobileHint||"", analyticsDesktopConfigured:data.analyticsDesktopConfigured===true, analyticsDesktopHint:data.analyticsDesktopHint||"", adsTxt:typeof data.adsTxt==="string"?data.adsTxt:current.adsTxt,
          adsenseCode: typeof data.adsenseCode === "string" ? data.adsenseCode : "",
          adsenseConfigured: data.adsenseConfigured === true,
          adsenseEnabled: data.adsenseEnabled === true,
          adsenseHint: typeof data.adsenseHint === "string" ? data.adsenseHint : "",
          adsenseSlotHint: typeof data.adsenseSlotHint === "string" ? data.adsenseSlotHint : "",
          siteTitle: typeof data.siteTitle === "string" ? data.siteTitle : current.siteTitle,
          description: typeof data.description === "string" ? data.description : current.description,
          keywords: typeof data.keywords === "string" ? data.keywords : current.keywords,
          googleVerification: typeof data.googleVerification === "string" ? data.googleVerification : "",
          schemaEnabled: data.schemaEnabled !== false,
          sitemapUrl: typeof data.sitemapUrl === "string" ? data.sitemapUrl : current.sitemapUrl,
          robotsUrl: typeof data.robotsUrl === "string" ? data.robotsUrl : current.robotsUrl,
        }));
      }).catch(() => undefined);
      fetch("/api/admin/google-search-settings").then((response) => response.json()).then((data) => { setGoogleSearch((current) => ({ ...current, enabled: data.enabled === true, configured: data.configured === true, credentialHint: typeof data.credentialHint === "string" ? data.credentialHint : "", siteUrl: typeof data.siteUrl === "string" ? data.siteUrl : current.siteUrl, sitemapUrl: typeof data.sitemapUrl === "string" ? data.sitemapUrl : current.sitemapUrl, lastSubmittedAt: typeof data.lastSubmittedAt === "string" ? data.lastSubmittedAt : "" })); }).catch(() => undefined);
      fetch("/api/admin/cloudflare-settings").then((response) => response.json()).then((data) => {
        setCloudflareSettings((current) => ({ ...current,
          configured: data.configured === true,
          tokenHint: typeof data.tokenHint === "string" ? data.tokenHint : "",
          zoneId: typeof data.zoneId === "string" ? data.zoneId : "",
          zoneName: typeof data.zoneName === "string" ? data.zoneName : "",
          zoneStatus: typeof data.zoneStatus === "string" ? data.zoneStatus : "",
          lastTestAt: typeof data.lastTestAt === "string" ? data.lastTestAt : "",
          lastPurgeAt: typeof data.lastPurgeAt === "string" ? data.lastPurgeAt : "",
        }));
      }).catch(() => undefined);
      const savedCategories = normalizePortalCategories(readLocal(
        "balcao-categories",
        portalCategories,
      ));
      setCategories(savedCategories);
      localStorage.setItem(
        "balcao-categories",
        JSON.stringify(savedCategories),
      );
    });
    fetch("/data/vehicle-catalog.json")
      .then((response) => response.json())
      .then((catalog: VehicleCatalog) => {
        setVehicleCatalog(catalog);
        localStorage.setItem("balcao-vehicle-catalog", JSON.stringify(catalog));
      })
      .catch(() => undefined);
  }, [adminEmail]);

  useEffect(() => {
    if (section === "anuncios" || section === "pendentes" || fullListingsLoaded.current) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch("/api/listings?fresh=1", { signal: controller.signal })
        .then((response) => response.json())
        .then((payload) => {
          if (!Array.isArray(payload.data)) return;
          fullListingsLoaded.current = true;
          setListings(payload.data.map((item: Record<string, unknown>) => ({
            id: String(item.id),
            slug: typeof item.slug === "string" ? item.slug : undefined,
            url: typeof item.url === "string" ? item.url : undefined,
            featured: item.featured === true,
            storeListing: item.storeListing === true,
            videoUrl: typeof item.videoUrl === "string" ? item.videoUrl : undefined,
            title: String(item.title),
            category: migrateCategoryName(String(item.category)),
            subcategory: typeof item.subcategory === "string" ? item.subcategory : "",
            location: String(item.locationLabel),
            price: Number(item.price || 0),
            priceLabel: String(item.formattedPrice),
            image: listingImageFromApi(item),
            age: "Importado",
            description: String(item.description || ""),
            negotiationType: typeof item.negotiationType === "string" ? item.negotiationType : "Venda",
            createdAt: typeof item.createdAt === "string" ? item.createdAt : undefined,
            images: Array.isArray(item.images) ? item.images.filter((value): value is string => typeof value === "string") : [],
            sellerName: item.seller && typeof item.seller === "object" ? String((item.seller as Record<string, unknown>).name || "") : "",
            sellerEmail: item.seller && typeof item.seller === "object" ? String((item.seller as Record<string, unknown>).email || "") : "",
            analytics: item.analytics && typeof item.analytics === "object" ? { views: Number((item.analytics as Record<string, unknown>).views || 0), pageViews: Number((item.analytics as Record<string, unknown>).pageViews || 0), sessions: Number((item.analytics as Record<string, unknown>).sessions || 0), phoneClicks: Number((item.analytics as Record<string, unknown>).phoneClicks || 0), whatsappClicks: Number((item.analytics as Record<string, unknown>).whatsappClicks || 0) } : undefined,
            status: typeof item.status === "string" ? item.status : undefined,
            publicationType: typeof item.publicationType === "string" ? item.publicationType : undefined,
            featuredPlan: typeof item.featuredPlan === "string" ? item.featuredPlan : null,
            paymentStatus: typeof item.paymentStatus === "string" ? item.paymentStatus : null,
            paymentMethod: typeof item.paymentMethod === "string" ? item.paymentMethod : null,
            paymentAmountCents: typeof item.paymentAmountCents === "number" ? item.paymentAmountCents : null,
            paymentExpiresAt: typeof item.paymentExpiresAt === "string" ? item.paymentExpiresAt : null,
          })));
        })
        .catch(() => undefined);
    }, 300);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [section]);

  useEffect(() => {
    if (section !== "anuncios" && section !== "pendentes") return;
    const controller = new AbortController();
    setAdminListingLoading(true);
    setAdminListingError("");
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ page: String(adminListingPage) });
        if (adminListingQuery.trim()) params.set("query", adminListingQuery.trim());
        if (adminListingCategory) params.set("category", adminListingCategory);
        if (section === "pendentes" || adminListingStatus) params.set("status", section === "pendentes" ? "pending_review" : adminListingStatus);
        if (adminListingFrom) params.set("from", new Date(`${adminListingFrom}T00:00:00`).toISOString());
        if (adminListingTo) {
          const end = new Date(`${adminListingTo}T00:00:00`);
          end.setDate(end.getDate() + 1);
          params.set("to", end.toISOString());
        }
        const response = await fetch(`/api/admin/catalog?${params}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Não foi possível carregar os anúncios.");
        const data = await response.json() as { data?: PortalListing[]; total?: number; pendingCount?: number };
        if (!Array.isArray(data.data)) throw new Error("Não foi possível carregar os anúncios.");
        const total = Number(data.total || 0);
        if (adminListingPage > 1 && adminListingPage > Math.ceil(total / 30)) {
          setAdminListingPage(Math.max(1, Math.ceil(total / 30)));
          return;
        }
        setAdminListingRows(data.data);
        setAdminListingTotal(total);
        setAdminPendingCount(Number(data.pendingCount || 0));
      } catch (error) {
        if (controller.signal.aborted) return;
        setAdminListingError(error instanceof Error ? error.message : "Não foi possível carregar os anúncios.");
      } finally {
        if (!controller.signal.aborted) setAdminListingLoading(false);
      }
    }, adminListingQuery ? 250 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [section, adminListingPage, adminListingQuery, adminListingCategory, adminListingStatus, adminListingFrom, adminListingTo, adminListingRefresh]);

  useEffect(() => {
    if (section !== "painel") return;
    const controller = new AbortController();
    fetch("/api/admin/catalog?page=1", { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => setAdminPendingCount(Number(data.pendingCount || 0)))
      .catch(() => undefined);
    return () => controller.abort();
  }, [section, adminListingRefresh]);

  useEffect(() => {
    if (section !== "painel") return;
    const load = () => fetch(`/api/admin/analytics?range=${analyticsRange}`, { cache: "no-store" }).then((response) => response.ok ? response.json() : Promise.reject()).then((data: AnalyticsDashboard) => setAnalyticsDashboard(data)).catch(() => undefined);
    void load(); const timer = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(timer);
  }, [section, analyticsRange]);

  function saveTasks(next: Array<{ id: string; text: string; done: boolean }>) {
    setTasks(next);
    localStorage.setItem("balcao-admin-tasks", JSON.stringify(next));
  }
  useEffect(() => {
    if (section !== "chat-ia") return;
    const load = () => { setAssistantConversationsBusy(true); fetch("/api/admin/assistant-conversations", { cache: "no-store" }).then((response) => response.ok ? response.json() : Promise.reject()).then((data) => setAssistantConversations(Array.isArray(data.conversations) ? data.conversations : [])).catch(() => undefined).finally(() => setAssistantConversationsBusy(false)); };
    void load(); const timer = window.setInterval(load, 20_000); return () => window.clearInterval(timer);
  }, [section]);

  useEffect(()=>{if(section!=="assinantes")return;void loadNewsletter();},[section]);

  const counts = useMemo(
    () =>
      categories.map((category) => ({
        ...category,
        count: listings.filter((item) => item.category === category.name)
          .length,
      })),
    [listings, categories],
  );
  const realStoreOwnerIds=useMemo(()=>new Set(stores.filter(store=>!store.isDemo).map(store=>String(store.userId))),[stores]);
  const filteredAdminUsers = useMemo(() => applyAdvertiserFilters(users,{query:adminUserQuery,order:userListOrder,status:userListStatus,accountType:userListAccountType,plan:userListPlan,activity:userListActivity,finance:userListFinance,pending:userListPending,storePresence:storesLoaded&&!storesError?userListStore:"",realStoreOwnerIds}), [users,adminUserQuery,userListOrder,userListStatus,userListAccountType,userListPlan,userListActivity,userListFinance,userListPending,userListStore,realStoreOwnerIds,storesLoaded,storesError]);
  const adminUserPlans=useMemo(()=>advertiserPlanOptions(users),[users]);
  const currentUserListPage=Math.min(userListPage,Math.max(0,Math.ceil(filteredAdminUsers.length/20)-1));

  const availableMercadoPagoTestMethod = !mercadoPago.pixEnabled && mercadoPago.cardEnabled
    ? "card"
    : mercadoPago.pixEnabled && !mercadoPago.cardEnabled
      ? "pix"
      : mercadoPagoTestMethod;

  function saveCategories(next: PortalCategory[]) {
    setCategories(next);
    localStorage.setItem("balcao-categories", JSON.stringify(next));
    window.dispatchEvent(new Event("balcao-categories-updated"));
    void fetch("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ categories: next }) });
  }

  function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") || "").trim();
    const type = String(data.get("type"));
    const parentValue = String(data.get("parent") || "");
    const parent = parentValue === "" ? -1 : Number(parentValue);
    const showInMenu = data.get("showInMenu") === "on";
    const order = Number(data.get("order") || 0);
    if (!name) return;
    if (type === "child") {
      if (!Number.isInteger(parent) || !categories[parent])
        return flash("Selecione uma categoria mãe.");
      const next = categories.map((item, index) =>
        index === parent && !item.subs.includes(name)
          ? { ...item, subs: [...item.subs, name] }
          : item,
      );
      saveCategories(next);
      flash("Subcategoria adicionada com sucesso.");
    } else {
      saveCategories([
        ...categories,
        {
          name,
          icon: "▦",
          aliases: [name.toLowerCase()],
          subs: [],
          showInMenu,
          order,
        },
      ]);
      flash("Categoria principal adicionada com sucesso.");
    }
    event.currentTarget.reset();
    closeCategoryEditor();
  }

  function updateCategory(event: FormEvent<HTMLFormElement>, index: number) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") || "").trim();
    const subs = String(data.get("subs") || "")
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
    const showInMenu = data.get("showInMenu") === "on";
    const order = Number(data.get("order") || 0);
    saveCategories(
      categories.map((item, itemIndex) =>
        itemIndex === index ? { ...item, name, subs, showInMenu, order } : item,
      ),
    );
    closeCategoryEditor();
    flash("Categoria e subcategorias atualizadas.");
  }

  function flash(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(""), 2600);
  }

  async function moderateAdminListing(item: PortalListing, action: "approve" | "reject") {
    setModeratingId(item.id);
    try {
      const response = await fetch(`/api/admin/listings/${encodeURIComponent(item.id)}/moderation`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string; message?: string; status?: string };
      if (!response.ok || !data.status) throw new Error(data.error || "Não foi possível atualizar o anúncio.");
      setListings((current) => current.map((listing) => listing.id === item.id ? { ...listing, status: data.status } : listing));
      setAdminListingRefresh((current) => current + 1);
      flash(data.message || (action === "approve" ? "Anúncio aprovado e publicado." : "Anúncio rejeitado."));
    } catch (error) {
      flash(error instanceof Error ? error.message : "Não foi possível atualizar o anúncio.");
    } finally {
      setModeratingId(null);
    }
  }

  async function loadUsers() {
    const response = await fetch("/api/admin/users", { cache: "no-store" }).catch(() => null);
    const data = response ? await response.json().catch(() => ({})) : {};
    if (response?.ok && Array.isArray(data.users)) {
      setUsers(data.users);
      setManagedContentUser(current=>current?(data.users as AdminUser[]).find(user=>user.id===current.id)||current:null);
    }
  }

  async function loadStores(){setStoresError("");const response=await fetch("/api/admin/stores",{cache:"no-store"}).catch(()=>null);const data=response?await response.json().catch(()=>({})):{};if(response?.ok&&Array.isArray(data.stores)){setStores(data.stores);if(Array.isArray(data.plans))setStorePlans(data.plans);}else setStoresError(data.error||"Não foi possível carregar as lojas.");setStoresLoaded(true);}
  async function loadNewsletter(){const response=await fetch("/api/admin/newsletter",{cache:"no-store"}).catch(()=>null);const data=response?await response.json().catch(()=>({})):{};if(response?.ok){setSubscribers(Array.isArray(data.subscribers)?data.subscribers:[]);setCampaigns(Array.isArray(data.campaigns)?data.campaigns:[]);}}


  function prepareNewUser() {
    if(userPhotoPreview.startsWith("blob:"))URL.revokeObjectURL(userPhotoPreview);
    setEditingUser(null);
    setUserDraft(emptyManagedUser);
    setUserError("");
    setUserPhotoFile(null);
    setUserPhotoPreview("");
    setSendUserWelcome(!adminRoute.returnStore);
    setNewUserStorePlan("");
    setNewUserPublicProfile(emptyPublicProfile());
    setUserFormOpen(true);
  }

  function prepareUserEditor(user: AdminUser) {
    if (user.systemAdmin) return;
    if(userPhotoPreview.startsWith("blob:"))URL.revokeObjectURL(userPhotoPreview);
    setEditingUser(user);
    setUserDraft({
      accountType: user.accountType === "empresa" ? "empresa" : "particular",
      taxId: user.accountType === "empresa" ? maskUserCnpj(user.taxId || "") : maskUserCpf(user.taxId || ""),
      name: user.name,
      email: user.email,
      whatsapp: maskUserPhone(user.whatsapp || ""),
      password: "",
      profileImageUrl: user.profileImageUrl || DEFAULT_AVATAR,
      publicSlug: user.publicSlug || "",
      isAdmin: Boolean(user.isAdmin),
    });
    setUserError("");
    setUserPhotoFile(null);
    setUserPhotoPreview(user.profileImageUrl || DEFAULT_AVATAR);
    setSendUserWelcome(false);
    setUserFormOpen(true);
  }

  function resetUserEditor(){
    if(userPhotoPreview.startsWith("blob:"))URL.revokeObjectURL(userPhotoPreview);
    setUserPhotoPreview("");setUserPhotoFile(null);setUserError("");setUserDraft(emptyManagedUser);setUserFormOpen(false);
  }
  function openNewUser(){navigateAdmin({section:"usuarios",userEdit:"novo"});}
  function openUserEditor(user:AdminUser){if(!user.systemAdmin)navigateAdmin({...adminRoute,section:"usuarios",userEdit:user.id});}
  function closeUserEditor(){if(userBusy||profileBusy)return;closeAdminRoute(adminParentRoute(adminRoute)||{section:"usuarios"});}
  const openedUserEditor=useRef<string|null>(null);
  useEffect(()=>{const id=section==="usuarios"?adminRoute.userEdit:undefined;if(!id){if(openedUserEditor.current){openedUserEditor.current=null;resetUserEditor();}return;}if(openedUserEditor.current===id)return;if(id==="novo"){openedUserEditor.current=id;prepareNewUser();}else{const user=users.find(u=>u.id===id&&!u.systemAdmin);if(user){openedUserEditor.current=id;prepareUserEditor(user);}}},[section,adminRoute.userEdit,users]);
  useEffect(()=>{if(section!=="categorias"){setEditingCategory(null);setCategoryCreating(false);}if(section!=="assinantes"){setSubscriberCreating(false);setSubscriberEmail("");}},[section]);

  function selectUserProfile(file?: File) {
    if (!file) return;
    const validationError = validateProfileImage(file);
    if (validationError) return setUserError(validationError);
    setUserError("");
    if (userPhotoPreview.startsWith("blob:")) URL.revokeObjectURL(userPhotoPreview);
    setUserPhotoFile(file);
    setUserPhotoPreview(createProfilePreview(file));
  }

  async function saveManagedUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUserBusy(true);
    setUserError("");
    try {
      let profileImageUrl = userDraft.profileImageUrl;
      if (userPhotoFile) {
        setProfileBusy(true);
        profileImageUrl = await uploadProfileImage(userPhotoFile);
        setUserDraft((current) => ({ ...current, profileImageUrl }));
      }
      const customerId = editingUser?.id.startsWith("customer-") ? Number(editingUser.id.replace("customer-", "")) : undefined;
      const response = await fetch("/api/admin/users", {
        method: customerId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...userDraft, profileImageUrl, id: customerId, sendWelcomeEmail: !customerId && sendUserWelcome, storePlan: !customerId&&!adminRoute.returnStore ? newUserStorePlan : undefined, publicProfile: !customerId ? newUserPublicProfile : undefined }),
      }).catch(() => null);
      const result = response ? await response.json().catch(() => ({})) as { error?: string; warning?: string; id?:number } : {};
      if (!response?.ok) throw new Error(result.error || "Não foi possível salvar o usuário.");
      await loadUsers();
      if(userPhotoPreview.startsWith("blob:"))URL.revokeObjectURL(userPhotoPreview);
      setUserDraft(emptyManagedUser);setUserPhotoPreview("");
      setUserFormOpen(false);
      setUserPhotoFile(null);clearAdminDirty();if(!customerId&&adminRoute.returnStore&&Number.isSafeInteger(result.id)&&Number(result.id)>0){closeAdminRoute({section:"lojas",store:"novo",storeOwner:String(result.id)},true);}else closeAdminRoute(adminParentRoute(adminRoute)||{section:"usuarios"},true);
      void loadStores();
      flash(result.warning || (customerId ? "Usuário atualizado com sucesso." : "Usuário cadastrado com sucesso."));
    } catch (error) {
      setUserError(error instanceof Error ? error.message : "Não foi possível salvar o usuário.");
    } finally {
      setProfileBusy(false);
      setUserBusy(false);
    }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    localStorage.setItem("balcao-site-name", siteName);
    window.dispatchEvent(new Event("balcao-settings-updated"));
    flash("Configurações salvas.");
  }

  async function synchronizeFipe(types:string[]){setFipeBusy(true);setFipeProgress({processed:0,total:0,models:0,errors:0});try{for(const type of types){setFipeStatus(`Sincronizando ${type==="cars"?"carros":type==="motorcycles"?"motos":"caminhões"}…`);const start=await fetch("/api/admin/fipe-sync",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"start",type})});const started=await start.json() as {jobId?:string;total?:number;error?:string};if(!start.ok||!started.jobId)throw new Error(started.error||"Não foi possível iniciar a sincronização.");let done=false;while(!done){const response=await fetch("/api/admin/fipe-sync",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"continue",jobId:started.jobId})});const data=await response.json() as {processed?:number;total?:number;modelsFound?:number;errors?:string[];done?:boolean;error?:string};if(!response.ok)throw new Error(data.error||"Falha durante a sincronização.");setFipeProgress({processed:Number(data.processed||0),total:Number(data.total||started.total||0),models:Number(data.modelsFound||0),errors:data.errors?.length||0});done=Boolean(data.done);}}const statsResponse=await fetch("/api/admin/fipe-sync");const stats=await statsResponse.json();if(statsResponse.ok)setFipeStats(stats);setFipeStatus("Sincronização FIPE concluída.");}catch(error){setFipeStatus(error instanceof Error?error.message:"Falha na sincronização FIPE.");}finally{setFipeBusy(false);}}

  function updateDiscoverPage(index: number, changes: Partial<DiscoverPage>) {
    setDiscoverPages((current) => current.map((page, itemIndex) => itemIndex === index ? { ...page, ...changes } : page));
  }

  async function saveDiscoverPages() {
    const response = await fetch("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ discover_pages: discoverPages.slice(0, 10) }) });
    flash(response.ok ? "Páginas Descubra salvas e publicadas." : "Não foi possível salvar as páginas.");
  }

  async function uploadDiscoverImage(index: number, file?: File) {
    if (!file) return;
    setDiscoverBusy(`upload-${index}`);
    const body = new FormData();
    body.set("file", file);
    const response = await fetch("/api/uploads", { method: "POST", body });
    const data = await response.json() as { url?: string; error?: string };
    if (response.ok && data.url) updateDiscoverPage(index, { image: data.url });
    else flash(data.error || "Não foi possível enviar a imagem.");
    setDiscoverBusy(null);
  }

  async function generateDiscoverText(index: number) {
    const page = discoverPages[index];
    setDiscoverBusy(`ai-${index}`);
    const response = await fetch("/api/discover/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: page.title, summary: page.summary }) });
    const data = await response.json() as { content?: string; error?: string };
    if (response.ok && data.content) updateDiscoverPage(index, { content: data.content });
    else flash(data.error || "Não foi possível gerar o texto.");
    setDiscoverBusy(null);
  }

  const pendingReviewCount = Math.max(adminPendingCount, listings.filter((item) => item.status === "pending_review").length);
  const navGroups: { title: string; items: { id: Section; label: string; icon: LucideIcon; count?: number }[] }[] = [
    { title: "Visão geral", items: [
      { id: "painel", label: "Painel", icon: LayoutDashboard },
      { id: "analytics", label: "Analytics", icon: BarChart3 },
    ] },
    { title: "Clientes", items: [
      { id: "leads", label: "Leads", icon: Users },
      { id: "usuarios", label: "Usuários", icon: Users },
      { id: "lojas", label: "Lojas virtuais", icon: Store },
      { id: "assinantes", label: "Assinantes e campanhas", icon: Mail },
    ] },
    { title: "Anúncios", items: [
      { id: "anuncios", label: "Todos os anúncios", icon: ListChecks },
      { id: "pendentes", label: "Pendentes", icon: Clock, count: pendingReviewCount },
      { id: "avaliacoes", label: "Avaliações e depoimentos", icon: Star },
      { id: "pagamentos", label: "Anúncios pagos", icon: CreditCard },
      { id: "categorias", label: "Categorias", icon: FolderTree },
      { id: "veiculos", label: "Marcas e modelos FIPE", icon: Car },
      { id: "landing-pages", label: "Landing pages", icon: PanelsTopLeft },
    ] },
    { title: "Atendimento", items: [
      { id: "chat-ia", label: "Atendimento com IA", icon: Bot },
      { id: "ligacoes", label: "Ligações com Gemini", icon: PhoneCall },
    ] },
    { title: "Conteúdo", items: [
      { id: "noticias", label: "Últimas notícias", icon: Newspaper },
      { id: "achadinhos", label: "Achadinhos Balcão", icon: Tags },
      { id: "videos", label: "Vídeos", icon: PlayCircle },
      { id: "banners", label: "Banners Pro", icon: ImageIcon },
      { id: "publicidade-legal", label: "Publicidade Legal", icon: Scale },
      { id: "descubra", label: "Páginas Descubra", icon: Compass },
      { id: "paginas", label: "Páginas institucionais", icon: FileText },
    ] },
    { title: "Sistema", items: [
      { id: "seo", label: "SEO, Analytics e Cloudflare", icon: Gauge },
      { id: "google-seo", label: "Google e SEO", icon: Globe },
      { id: "configuracoes", label: "Configurações gerais", icon: Settings },
      { id: "ai-integrator", label: "AI Integrador", icon: Bot },
      { id: "database-connection", label: "Conectar banco", icon: DatabaseBackup },
      { id: "r2-connection", label: "Conectar R2", icon: DatabaseBackup },
      { id: "backup-migration", label: "Backup e migração", icon: DatabaseBackup },
    ] },
  ];
  const currentNav = navGroups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.title }))).find((item) => item.id === section);
  const adminFirstName = adminEmail.split("@")[0].split(/[._-]/)[0].replace(/^./, (letter) => letter.toUpperCase());

  return (
    <main className="dashboard-layout admin-layout bx-admin">
      <aside
        id="admin-navigation"
        className={`dash-nav admin-sidebar bx-side ${mobileMenuOpen ? "open" : ""}`}
        aria-label="Menu administrativo"
      >
        <a className="bx-side-brand" href="/" aria-label={`${siteName} — abrir o site`}>
          {logo ? <img src={logo} alt="" width="112" height="28" /> : <strong>BALCÃO</strong>}
          <small>Admin</small>
        </a>
        <nav className="bx-side-nav">
          {navGroups.map((group) => (
            <div className="bx-side-group" key={group.title}>
              <span>{group.title}</span>
              {group.items.map(({ id, label, icon: Icon, count }) => (
                <button
                  type="button"
                  className="bx-side-item"
                  aria-current={section === id ? "page" : undefined}
                  onClick={() => {if(setSection(id))setMobileMenuOpen(false);}}
                  key={id}
                >
                  <Icon aria-hidden="true" />
                  {label}
                  {count ? <span className="bx-side-count">{count}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="bx-side-foot">
          <span className="bx-avatar" aria-hidden="true">{adminFirstName.slice(0, 2).toUpperCase()}</span>
          <div>
            <strong>{adminFirstName}</strong>
            <small>{adminEmail}</small>
          </div>
          <a
            href="/admin/login"
            aria-label="Sair do painel"
            onClick={(event) => {
              event.preventDefault();
              if(!confirmAdminDiscard())return;
              fetch("/api/admin/logout", { method: "POST" }).finally(() => {
                location.href = "/admin/login";
              });
            }}
          >
            <LogOut aria-hidden="true" />
          </a>
        </div>
      </aside>
      {mobileMenuOpen ? (
        <button
          className="admin-sidebar-backdrop"
          type="button"
          aria-label="Fechar menu administrativo"
          onClick={() => setMobileMenuOpen(false)}
        />
      ) : null}
      <section className="dash-main" id="conteudo">
        <header className="dash-top bx-topbar">
          <button
            className="admin-mobile-menu-toggle bx-icon-btn"
            type="button"
            aria-label="Abrir menu administrativo"
            aria-controls="admin-navigation"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            <Menu aria-hidden="true" />
          </button>
          <div className="bx-topbar-title">
            <small>{currentNav?.group || "Administração"} · {siteName}</small>
            <strong>{currentNav?.label || "Central administrativa"}</strong>
          </div>
          <div className="bx-topbar-actions">
            <span className="bx-live-pill" title="Visitantes ativos nos últimos cinco minutos">
              <i className="bx-live-dot" aria-hidden="true" />
              <strong>{analyticsDashboard?.summary.activeVisitors ?? "—"}</strong>
              <span>online agora</span>
            </span>
            <a className="bx-btn bx-btn-ghost bx-btn-sm" href="/" target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden="true" />
              <span>Ver site</span>
            </a>
            <a className="bx-btn bx-btn-primary bx-btn-sm" href="/anunciar?admin=1">
              <Plus aria-hidden="true" />
              <span>Novo anúncio</span>
            </a>
            <AdminProfileMenu />
          </div>
        </header>
        <div className="dash-content">
          {notice && <div className="admin-notice">✓ {notice}</div>}
          {section === "achadinhos" && <DealsManager route={adminRoute} />}
          {section === "avaliacoes" && <ReviewsManager/>}
          {section === "publicidade-legal" && <LegalPublicationsManager />}
          {section === "videos" && <VideosManager />}
          {section === "veiculos" && (
            <section className="admin-section vehicle-admin">
              <div className="admin-section-head">
                <div>
                  <span className="hero-kicker">Catálogo automotivo</span>
                  <h1>Marcas e modelos de veículos</h1>
                  <p>
                    Catálogo importado dos arquivos enviados, com atualização
                    opcional pela tabela FIPE.
                  </p>
                </div>
              </div>
              <div className="admin-two-columns">
                <form
                  className="panel-card admin-form"
                  onSubmit={(event) => {event.preventDefault();void synchronizeFipe([fipeType==="carros"?"cars":fipeType==="motos"?"motorcycles":"trucks"]);}}
                >
                  <h2>Catálogo configurado</h2>
                  <label>
                    Tipo de veículo
                    <select
                      value={fipeType}
                      onChange={(event) => {
                        setFipeType(event.target.value);
                        setFipeBrands([]);
                        setFipeModels({});
                      }}
                    >
                      <option value="carros">Carros e utilitários</option>
                      <option value="motos">Motos</option>
                      <option value="caminhoes">Caminhões</option>
                    </select>
                  </label>
                  <div className="catalog-summary">
                    <b>
                      {fipeStats.brands[fipeType==="carros"?"cars":fipeType==="motos"?"motorcycles":"trucks"]||0}{" "}
                      marcas
                    </b>
                    <span>
                      {fipeStats.models[fipeType==="carros"?"cars":fipeType==="motos"?"motorcycles":"trucks"]||0}{" "}
                      modelos importados
                    </span>
                  </div>
                  <button className="primary-button" disabled={fipeBusy}>{fipeBusy?"Sincronizando…":"Sincronizar tipo selecionado"}</button>
                  <div className="integration-actions"><button type="button" className="soft-button" disabled={fipeBusy} onClick={()=>void synchronizeFipe(["cars"])}>Sincronizar Carros</button><button type="button" className="soft-button" disabled={fipeBusy} onClick={()=>void synchronizeFipe(["motorcycles"])}>Sincronizar Motos</button><button type="button" className="soft-button" disabled={fipeBusy} onClick={()=>void synchronizeFipe(["trucks"])}>Sincronizar Caminhões</button><button type="button" className="soft-button" disabled={fipeBusy} onClick={()=>void synchronizeFipe(["cars","motorcycles","trucks"])}>Sincronizar FIPE</button></div>
                  {fipeBusy||fipeProgress.total?<div className="ai-review-progress"><div><span style={{width:`${fipeProgress.total?Math.round(fipeProgress.processed/fipeProgress.total*100):0}%`}}/></div><small>{fipeProgress.processed} de {fipeProgress.total} marcas · {fipeProgress.models} modelos · {fipeProgress.errors} erros</small></div>:null}
                  {fipeStats.last?.finishedAt?<small>Última sincronização: {new Date(fipeStats.last.finishedAt).toLocaleString("pt-BR")}</small>:null}
                  {fipeStatus && <p className="fipe-status">{fipeStatus}</p>}
                </form>
                <section className="panel-card fipe-list">
                  <h2>Marcas cadastradas</h2>
                  {(fipeBrands.length
                    ? fipeBrands
                    : vehicleCatalog[fipeType as keyof VehicleCatalog] || []
                  ).map((brand) => (
                    <article key={brand.code}>
                      <div>
                        <b>{brand.name}</b>
                        <span>
                          {brand.models?.length ||
                            fipeModels[brand.code]?.length ||
                            0}{" "}
                          modelos cadastrados
                        </span>
                      </div>
                      {fipeBrands.length > 0 && (
                        <button
                          onClick={async () => {
                            setFipeStatus(`Carregando modelos ${brand.name}…`);
                            try {
                              const response = await fetch(
                                `/api/fipe?type=${fipeType}&brand=${brand.code}`,
                              );
                              const data = await response.json();
                              const models = Array.isArray(data.models)
                                ? data.models
                                : [];
                              const next = {
                                ...fipeModels,
                                [brand.code]: models,
                              };
                              setFipeModels(next);
                              localStorage.setItem(
                                `balcao-fipe-${fipeType}`,
                                JSON.stringify({
                                  brands: fipeBrands,
                                  models: next,
                                }),
                              );
                              setFipeStatus(
                                `${models.length} modelos de ${brand.name} importados.`,
                              );
                            } catch {
                              setFipeStatus("Erro ao importar os modelos.");
                            }
                          }}
                        >
                          Atualizar modelos
                        </button>
                      )}
                    </article>
                  ))}
                </section>
              </div>
            </section>
          )}
          {section === "painel" && (
            <AdminOverview
              totals={overviewTotals}
              adminName={adminFirstName}
              listings={listings}
              usersCount={users.length}
              activeStores={stores.filter((store) => adminStoreStatus(store).publicActive).length}
              analytics={analyticsDashboard}
              pendingCount={pendingReviewCount}
              categories={counts}
              tasks={tasks}
              onTasksChange={saveTasks}
              onNavigate={(next) => { if(next==="pagamentos"||next.startsWith("pagamentos:")){navigateAdmin({section:"pagamentos",finance:asFinancePreset(next.split(":")[1])});return;} if(!isAdminSection(next)||!setSection(next))return; if(next==="anuncios"||next==="pendentes"){setAdminListingPage(1);setAdminListingQuery("");setAdminListingCategory("");setAdminListingStatus("");setAdminListingFrom("");setAdminListingTo("");} }}
              onCreateListing={() => window.location.assign("/anunciar?admin=1")}
            />
          )}
          {(section === "anuncios" || section === "pendentes") && (
            <section className="admin-section al-list-page">
              <div className="admin-section-head">
                <div>
                  <span className="hero-kicker">Catálogo</span>
                  <h1>{section === "pendentes" ? "Anúncios pendentes" : "Todos os anúncios"}</h1>
                  <p>Filtre, edite, destaque, publique ou reprove anúncios do catálogo.</p>
                  <strong className="moderation-summary">{adminPendingCount} pendente(s) de aprovação</strong>
                </div>
                <a className="primary-button" href="/anunciar?admin=1">
                  ＋ Novo anúncio
                </a>
              </div>
              <div className="al-list-filter-card"><header><h2>Filtros do catálogo</h2><p>Pesquise anúncios, anunciantes, categorias e período.</p></header><div className="panel-card admin-listing-filters">
                <label>Palavra-chave ou e-mail<input value={adminListingQuery} onChange={(event) => { setAdminListingPage(1); setAdminListingQuery(event.target.value); }} placeholder="Título, descrição ou e-mail" /></label>
                <label>Categoria<select value={adminListingCategory} onChange={(event) => { setAdminListingPage(1); setAdminListingCategory(event.target.value); }}><option value="">Todas</option>{categories.map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
                <label>Status<select value={adminListingStatus} onChange={(event) => { setAdminListingPage(1); setAdminListingStatus(event.target.value); }}><option value="">Todos</option><option value="active">Publicado</option><option value="pending_review">Pendente</option><option value="awaiting_payment">Aguardando pagamento</option><option value="rejected">Recusado</option></select></label>
                <label>Data inicial<input type="date" value={adminListingFrom} max={adminListingTo || undefined} onChange={(event) => { setAdminListingPage(1); setAdminListingFrom(event.target.value); }} /></label>
                <label>Data final<input type="date" value={adminListingTo} min={adminListingFrom || undefined} onChange={(event) => { setAdminListingPage(1); setAdminListingTo(event.target.value); }} /></label>
                <button type="button" onClick={() => { setAdminListingPage(1); setAdminListingQuery(""); setAdminListingCategory(""); setAdminListingStatus(""); setAdminListingFrom(""); setAdminListingTo(""); }}>Limpar</button>
              </div></div>
              <div className="al-list-heading"><div><h2>{section === "pendentes" ? "Fila de aprovação" : "Anúncios cadastrados"}</h2><p>{adminListingLoading?"Carregando…":`${adminListingTotal.toLocaleString("pt-BR")} anúncios encontrados`}</p><p>Métricas registradas no portal: sessões distintas, pageviews e cliques de abertura do anúncio desde a implantação da coleta. Contatos são medidos separadamente; “—” indica dados indisponíveis.</p></div></div>
              <div className="panel-card admin-list al-list-table" aria-busy={adminListingLoading}>
                {adminListingLoading ? <p role="status">Carregando anúncios…</p> : null}
                {adminListingError ? <p role="alert">{adminListingError} <button type="button" onClick={() => setAdminListingRefresh((current) => current + 1)}>Tentar novamente</button></p> : null}
                {!adminListingLoading && !adminListingError && adminListingRows.map((item) => (
                  <article className="al-list-row" key={item.id}>
                    <img src={item.image} alt="" loading="lazy" />
                    <div className="al-list-row-info">
                      <b>{item.title}</b>
                      <span>
                        {item.category}{item.subcategory ? ` / ${item.subcategory}` : ""} · {item.sellerEmail || item.sellerName || item.location}
                      </span>
                      <strong>{item.priceLabel} · {item.createdAt ? new Date(item.createdAt).toLocaleDateString("pt-BR") : "sem data"} · {item.publicationType === "featured" ? item.featuredPlan === "super" ? "Super destaque" : "Destacado" : "Grátis"}</strong><small>Contatos registrados: {item.analytics?.phoneClicks ?? 0} telefone · {item.analytics?.whatsappClicks ?? 0} WhatsApp</small>
                    </div>
                    <div className="al-list-metrics" role="group" aria-label="Métricas do anúncio">
                      {[["Sessões",item.analytics?.sessions],["Pageviews",item.analytics?.pageViews],["Cliques",item.analytics?.cardClicks]].map(([label,value])=><div key={String(label)} className="al-list-metric"><span>{label}</span><b>{typeof value==="number"?value.toLocaleString("pt-BR"):"—"}</b></div>)}
                    </div>
                    <i className={`status-pill ${item.status || "active"}`}>{listingStatusLabel(item.status || "active")}</i>
                    <div className="admin-list-actions">
                      {item.status === "pending_review" ? <div className="admin-moderation-actions">
                        <button className="approve" type="button" disabled={moderatingId === item.id} onClick={() => void moderateAdminListing(item, "approve")}>{moderatingId === item.id ? "Processando…" : "Aprovar e publicar"}</button>
                        <button className="reject" type="button" disabled={moderatingId === item.id} onClick={() => void moderateAdminListing(item, "reject")}>Rejeitar</button>
                      </div> : null}
                      {item.status === "awaiting_payment" ? <button className="approve" type="button" onClick={async () => { const response = await fetch(`/api/admin/listings/${encodeURIComponent(item.id)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "confirm-payment" }) }); if (response.ok) { setListings((current) => current.map((listing) => listing.id === item.id ? { ...listing, status: "pending_review", paymentStatus: "paid", publicationType: "featured" } : listing)); setAdminListingRefresh((current) => current + 1); flash("Pagamento confirmado. Anúncio encaminhado para revisão."); } else flash("Não foi possível confirmar este pagamento."); }}>Confirmar pagamento Pix</button> : null}
                      <div className="admin-list-actions-primary">
                      <a className="admin-listing-action" href={`/editar-anuncio/${encodeURIComponent(item.id)}?admin=1`} title="Abrir o formulário completo para editar o anúncio">Editar</a>
                      <a className="admin-listing-action review" href={`/editar-anuncio/${encodeURIComponent(item.id)}?admin=1&intent=review`} title="Abrir o formulário completo para revisar o anúncio">Revisar</a>
                      <button type="button" title="Destacar anúncio" aria-label="Destacar anúncio" onClick={async () => { const response = await fetch(`/api/admin/listings/${encodeURIComponent(item.id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "feature" }) }); if (response.ok) { setListings((current) => current.map((listing) => listing.id === item.id ? { ...listing, publicationType: "featured", featuredPlan: "monthly", status: "active", paymentStatus: "paid" } : listing)); setAdminListingRefresh((current) => current + 1); flash("Anúncio destacado por 30 dias."); } }}>★ Destacar</button>
                      <button
                        className="danger"
                        type="button"
                        onClick={async () => { if (!window.confirm(`Excluir “${item.title}” definitivamente?`)) return; const response = await fetch(`/api/admin/listings/${encodeURIComponent(item.id)}`, { method: "DELETE" }); if (response.ok) { setListings((current) => current.filter((listing) => listing.id !== item.id)); setAdminListingRefresh((current) => current + 1); flash("Anúncio excluído."); } else flash("Não foi possível excluir o anúncio."); }}
                      >
                        Excluir
                      </button>
                      </div>
                    </div>
                  </article>
                ))}
                {!adminListingLoading && !adminListingError && !adminListingRows.length ? <p>Nenhum anúncio corresponde aos filtros.</p> : null}
              </div>
              {!adminListingLoading && !adminListingError && adminListingTotal > 0 ? <nav className="admin-list-pagination" aria-label="Páginas de anúncios">
                <span>Exibindo {(adminListingPage - 1) * 30 + 1}–{Math.min(adminListingPage * 30, adminListingTotal)} de {adminListingTotal} anúncios · Mais recentes primeiro</span>
                <div><button type="button" disabled={adminListingPage === 1} onClick={() => setAdminListingPage((page) => page - 1)}>Anterior</button><span>Página {adminListingPage} de {Math.ceil(adminListingTotal / 30)}</span><button type="button" disabled={adminListingPage * 30 >= adminListingTotal} onClick={() => setAdminListingPage((page) => page + 1)}>Próxima</button></div>
              </nav> : null}
            </section>
          )}
          {section === "pagamentos" && <FinanceManager preset={financeFilter} key={financeFilter}/>}
          {section === "analytics" && <AnalyticsManager categories={categories}/>}
          {section === "chat-ia" && (
            <section className="admin-section assistant-conversations-page">
              <div className="admin-section-head"><div><span className="hero-kicker">Atendimento digital</span><h1>Conversas do Assistente com IA</h1><p>Histórico autorizado pelos visitantes, com endereço IP, identificação da conta e mensagens registradas.</p></div><span className={`ai-api-indicator ${aiChatReady ? "connected" : ""}`}>{aiChatReady ? "● Atendimento ativo" : "○ Atendimento desativado"}</span></div>
              <div className="panel-card assistant-conversation-list"><header><strong>{assistantConversations.length} conversa{assistantConversations.length === 1 ? "" : "s"}</strong><small>Atualização automática a cada 20 segundos</small></header>{assistantConversationsBusy && !assistantConversations.length ? <p>Carregando conversas…</p> : assistantConversations.map((conversation) => <article key={conversation.id}><div><span className="assistant-conversation-avatar">{conversation.customerName ? conversation.customerName.charAt(0).toUpperCase() : "IA"}</span><span><b>{conversation.customerName || "Visitante não identificado"}</b><small>{conversation.customerEmail || `IP: ${conversation.ipAddress}`}</small></span></div><p>{conversation.lastMessage || "Conversa iniciada"}</p><aside><b>{Number(conversation.messageCount || 0)} mensagens</b><small>{new Date(conversation.lastMessageAt).toLocaleString("pt-BR")}</small><a href={`/admin/conversas-ia/${encodeURIComponent(conversation.id)}`} target="_blank" rel="noreferrer">Abrir conversa ↗</a></aside></article>)}{!assistantConversationsBusy && !assistantConversations.length ? <p>Nenhuma conversa iniciada.</p> : null}</div>
            </section>
          )}
          {section === "assinantes" && (subscriberCreating ? <CatalogEditorPage title="Cadastrar assinante" backLabel="Assinantes" description="Adicione um e-mail à lista de comunicação do portal." submitLabel="Cadastrar assinante" busy={newsletterBusy} notice={newsletterStatus} onSave={async(event)=>{event.preventDefault();setNewsletterBusy(true);const response=await fetch("/api/admin/newsletter",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:subscriberEmail})});const data=await response.json().catch(()=>({})) as {error?:string};setNewsletterBusy(false);if(!response.ok)return setNewsletterStatus(data.error||"Não foi possível adicionar.");setSubscriberEmail("");setSubscriberCreating(false);window.scrollTo({top:0,behavior:"instant"});setNewsletterStatus("Assinante adicionado à lista.");void loadNewsletter();}} onCancel={()=>{setSubscriberCreating(false);setSubscriberEmail("");setNewsletterStatus("");window.scrollTo({top:0,behavior:"instant"});}}><CatalogEditorCard title="Dados do assinante"><label className="bp-editor-field">E-mail <span className="bp-editor-required">*</span><input type="email" value={subscriberEmail} onChange={event=>setSubscriberEmail(event.target.value)} placeholder="novo@assinante.com.br" required disabled={newsletterBusy}/></label></CatalogEditorCard></CatalogEditorPage> : (
            <section className="admin-section newsletter-admin-page">
              <div className="admin-section-head"><div><span className="hero-kicker">E-mail marketing</span><h1>Assinantes e campanhas</h1><p>Gerencie a lista, envie mensagens individuais e crie campanhas com os 20 anúncios mais recentes.</p></div><button className="primary-button" type="button" disabled={newsletterBusy} onClick={async()=>{setNewsletterBusy(true);setNewsletterStatus("Gerando a campanha com inteligência artificial…");const response=await fetch("/api/admin/newsletter/campaigns",{method:"POST"});const data=await response.json().catch(()=>({})) as {campaign?:NewsletterCampaign;error?:string};setNewsletterBusy(false);if(!response.ok||!data.campaign)return setNewsletterStatus(data.error||"Não foi possível gerar a campanha.");setCampaignPreview(data.campaign);setNewsletterStatus("Campanha criada. Revise a prévia antes de enviar.");void loadNewsletter();}}>✦ Gerar campanha com IA</button></div>
              {newsletterStatus?<p className="integration-status" role="status">{newsletterStatus}</p>:null}
              <div className="newsletter-summary-grid"><article><span>Assinantes ativos</span><strong>{subscribers.filter(item=>item.status==="active").length}</strong></article><article><span>Campanhas enviadas</span><strong>{campaigns.filter(item=>item.status==="sent"||item.status==="partial").length}</strong></article><article><span>E-mails entregues</span><strong>{campaigns.reduce((total,item)=>total+Number(item.sentCount||0),0)}</strong></article></div>
              <div className="newsletter-admin-grid">
                <section className="panel-card newsletter-subscribers"><header><div><h2>Assinantes da lista</h2><small>{subscribers.length} e-mails cadastrados</small></div><button className="primary-button" type="button" disabled={newsletterBusy} onClick={()=>{setNewsletterStatus("");setSubscriberEmail("");setSubscriberCreating(true);}}>+ Adicionar assinante</button></header><div className="newsletter-subscriber-list">{subscribers.map(item=><article key={item.id}><div><b>{item.email}</b><small>{item.source==="admin"?"Adicionado pelo administrador":"Cadastro pelo site"} · {new Date(item.createdAt).toLocaleDateString("pt-BR")}</small></div><em className={item.status}>{item.status==="active"?"Ativo":"Descadastrado"}</em><button type="button" onClick={()=>setManualEmail(current=>({...current,email:item.email}))}>Enviar e-mail</button><button className="danger" type="button" onClick={async()=>{if(!confirm(`Excluir ${item.email} da lista?`))return;await fetch(`/api/admin/newsletter?id=${encodeURIComponent(item.id)}`,{method:"DELETE"});void loadNewsletter();}}>Excluir</button></article>)}{!subscribers.length?<p>Nenhum assinante cadastrado.</p>:null}</div></section>
                <form className="panel-card admin-form newsletter-manual" onSubmit={async(event)=>{event.preventDefault();setNewsletterBusy(true);setNewsletterStatus("Enviando e-mail…");const response=await fetch("/api/admin/newsletter",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"send-email",...manualEmail})});const data=await response.json().catch(()=>({})) as {error?:string};setNewsletterBusy(false);if(!response.ok)return setNewsletterStatus(data.error||"Não foi possível enviar.");setManualEmail(current=>({...current,subject:"",message:""}));setNewsletterStatus("E-mail enviado pelo SMTP configurado.");}}><h2>Enviar e-mail individual</h2><label>Assinante<input type="email" list="newsletter-emails" value={manualEmail.email} onChange={event=>setManualEmail(current=>({...current,email:event.target.value}))} required/><datalist id="newsletter-emails">{subscribers.filter(item=>item.status==="active").map(item=><option value={item.email} key={item.id}/>)}</datalist></label><label>Assunto<input value={manualEmail.subject} onChange={event=>setManualEmail(current=>({...current,subject:event.target.value}))} maxLength={120} required/></label><label>Mensagem<textarea rows={8} value={manualEmail.message} onChange={event=>setManualEmail(current=>({...current,message:event.target.value}))} required/></label><button className="primary-button" disabled={newsletterBusy}>Enviar e-mail</button></form>
              </div>
              <section className="panel-card newsletter-campaigns"><header><div><h2>Campanhas</h2><small>Histórico e prévias geradas pela IA</small></div></header>{(campaignPreview?[campaignPreview,...campaigns.filter(item=>item.id!==campaignPreview.id)]:campaigns).map(item=><article key={item.id}><div><b>{item.subject}</b><small>{new Date(item.createdAt).toLocaleString("pt-BR")} · {item.status==="draft"?"Rascunho":item.status==="sent"?"Enviada":item.status==="partial"?"Envio parcial":"Falha"}</small></div><span>{item.sentCount||0} enviados · {item.failedCount||0} falhas</span><button type="button" onClick={()=>setCampaignPreview(item)}>Visualizar</button>{item.status==="draft"?<button className="primary-button" type="button" disabled={newsletterBusy} onClick={async()=>{if(!confirm(`Enviar esta campanha para ${subscribers.filter(subscriber=>subscriber.status==="active").length} assinantes?`))return;setNewsletterBusy(true);setNewsletterStatus("Enviando campanha para os assinantes…");const response=await fetch("/api/admin/newsletter/campaigns",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({id:item.id})});const data=await response.json().catch(()=>({})) as {error?:string;sent?:number;failed?:number};setNewsletterBusy(false);setNewsletterStatus(response.ok?`Campanha concluída: ${data.sent||0} enviados e ${data.failed||0} falhas.`:data.error||"Não foi possível enviar a campanha.");void loadNewsletter();}}>Enviar campanha</button>:null}</article>)}{!campaigns.length&&!campaignPreview?<p>Nenhuma campanha criada.</p>:null}</section>
              {campaignPreview?<div className="admin-modal newsletter-preview-modal" role="dialog" aria-modal="true"><section><header><div><span className="hero-kicker">Prévia da campanha</span><h2>{campaignPreview.subject}</h2></div><button type="button" onClick={()=>setCampaignPreview(null)}>×</button></header><iframe title={`Prévia: ${campaignPreview.subject}`} srcDoc={campaignPreview.html}/><footer><button className="soft-button" type="button" onClick={()=>setCampaignPreview(null)}>Fechar</button>{campaignPreview.status==="draft"?<button className="primary-button" type="button" disabled={newsletterBusy} onClick={async()=>{if(!confirm("Enviar esta campanha para todos os assinantes ativos?"))return;setNewsletterBusy(true);const response=await fetch("/api/admin/newsletter/campaigns",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({id:campaignPreview.id})});const data=await response.json().catch(()=>({})) as {error?:string;sent?:number;failed?:number};setNewsletterBusy(false);setNewsletterStatus(response.ok?`Campanha concluída: ${data.sent||0} enviados e ${data.failed||0} falhas.`:data.error||"Não foi possível enviar.");setCampaignPreview(null);void loadNewsletter();}}>Enviar para todos</button>:null}</footer></section></div>:null}
            </section>
          ))}
          {section === "leads" && <LeadsManager/>}
          {section === "usuarios" && (
            <section className="admin-section au-users-hub">
              <div className="au-users-list-page" hidden={userFormOpen||Boolean(managedContentUser)}>
                <header className="au-page-header"><div><span className="hero-kicker">Acessos</span><h1>Central de Usuários</h1><p>Gerencie anunciantes, contas administrativas e permissões de acesso.</p></div><div className="integration-actions"><button type="button" className="soft-button" onClick={()=>setCustomerImportOpen(v=>!v)}>{customerImportOpen?"Fechar importação":"Importar usuários"}</button><button className="primary-button au-save" type="button" onClick={openNewUser}><Plus size={16} aria-hidden="true"/> Cadastrar anunciante</button></div></header>
                {customerImportOpen&&<CustomerImport onComplete={()=>{void loadUsers();}}/>}
                <section className="au-filters" aria-label="Filtrar usuários">
                  <label className="au-search">Pesquisar<input value={adminUserQuery} onChange={event=>{setAdminUserQuery(event.target.value);setUserListPage(0);}} placeholder="Nome, e-mail ou CPF/CNPJ" /></label>
                    <label>Ordenar<select value={userListOrder} onChange={e=>{setUserListOrder(e.target.value);setUserListPage(0);}}><option value="date">Mais recentes</option><option value="oldest">Mais antigos</option><option value="name">Nome (A–Z)</option></select></label>
                    <label>Plano<select value={userListPlan} onChange={e=>{setUserListPlan(e.target.value);setUserListPage(0);}}><option value="">Todos os planos</option>{adminUserPlans.map(plan=><option key={plan.code} value={plan.code}>{plan.code==="free-10"?"Anunciante gratuito":plan.name}</option>)}</select></label>
                    <label>Tipo de cadastro<select value={userListAccountType} onChange={e=>{setUserListAccountType(e.target.value);setUserListPage(0);}}><option value="">Todos os tipos</option><option value="particular">Pessoa física</option><option value="empresa">Pessoa jurídica</option></select></label>
                    <label>Situação<select value={userListStatus} onChange={e=>{setUserListStatus(e.target.value);setUserListPage(0);}}><option value="">Todas</option><option>Ativo</option><option>Pendente</option><option>Bloqueado</option></select></label>
                    <label>Anúncios<select value={userListActivity} onChange={e=>{setUserListActivity(e.target.value);setUserListPage(0);}}><option value="">Todos</option><option value="active">Com anúncios ativos</option><option value="inactive">Sem anúncios ativos</option></select></label>
                    <label>Financeiro<select value={userListFinance} onChange={e=>{setUserListFinance(e.target.value);setUserListPage(0);}}><option value="">Todos</option><option value="debtors">Devedores / faturas em aberto</option><option value="clear">Sem faturas em aberto</option></select></label>
                    <label>Cadastro<select value={userListPending} onChange={e=>{setUserListPending(e.target.value);setUserListPage(0);}}><option value="">Todos</option><option value="pending">Com pendências de dados</option><option value="complete">Sem pendências de dados</option></select></label>
                    <label>Loja virtual<select value={userListStore} disabled={!storesLoaded||Boolean(storesError)} onChange={e=>{setUserListStore(e.target.value as ""|"with"|"without");setUserListPage(0);}}><option value="">Todos</option><option value="with">Com loja virtual</option><option value="without">Sem loja virtual</option></select>{(!storesLoaded||storesError)&&<small>{storesError?"Filtro indisponível":"Carregando lojas…"}</small>}</label>
                    <button className="soft-button" type="button" onClick={()=>{setAdminUserQuery("");setUserListOrder("date");setUserListPlan("");setUserListAccountType("");setUserListStatus("");setUserListActivity("");setUserListFinance("");setUserListPending("");setUserListStore("");setUserListPage(0);}}>Limpar filtros</button>
                </section>
                <section className="au-list" aria-labelledby="au-list-title">
                  <header className="au-list-title"><h2 id="au-list-title">Usuários cadastrados</h2><span>{filteredAdminUsers.length} de {users.length} registro{users.length === 1 ? "" : "s"}</span></header>
                  {!users.length ? <p className="au-list-empty">Nenhum usuário cadastrado.</p> : !filteredAdminUsers.length ? <p className="au-list-empty">Nenhum usuário corresponde aos filtros.</p> : <div className="au-table-wrap"><table className="au-table"><thead><tr><th scope="col">Usuário</th><th scope="col">Data do cadastro</th><th scope="col">Perfil</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead><tbody>
                    {filteredAdminUsers.slice(currentUserListPage*20,currentUserListPage*20+20).map((user) => (
                      <tr key={user.id}>
                        <td data-label="Usuário"><div className="au-account-identity">
                          <img className="au-avatar" src={user.profileImageUrl||DEFAULT_AVATAR} alt={`Foto de ${user.name}`} />
                          <div className="au-account-text">
                            <b>{user.systemAdmin?user.name:<button type="button" onClick={()=>openManagedContent(user,"perfil")}>{user.name||"Nome pendente"}</button>}</b>
                            <small>{user.email}{user.whatsapp ? ` · ${maskUserPhone(user.whatsapp)}` : ""}</small>
                            {user.accountType ? <small>{user.accountType === "empresa" ? "Empresa" : "Particular"} · {user.taxId ? (user.accountType === "empresa" ? maskUserCnpj(user.taxId) : maskUserCpf(user.taxId)) : "CPF/CNPJ pendente"}</small> : <small>Administrador principal do sistema</small>}
                            {user.planName&&<small>Plano: {user.planName}</small>}{storesLoaded&&!storesError&&user.role==="Anunciante"&&<small>{realStoreOwnerIds.has(user.id.replace(/^customer-/,""))?"Com loja virtual":"Sem loja virtual"}</small>}
                            {Boolean(user.outstandingInvoices)&&<small className="au-debt">{user.outstandingInvoices} fatura(s) em aberto · {((user.outstandingAmountCents||0)/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</small>}
                          </div>
                        </div></td>
                        <td data-label="Data do cadastro"><time dateTime={user.createdAt}>{user.createdAt&&Number.isFinite(Date.parse(user.createdAt))?new Date(user.createdAt).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"—"}</time></td>
                        <td data-label="Perfil"><span className="au-role">{user.role}</span></td>
                        <td data-label="Situação"><span className={`au-status ${user.status==="Ativo"?"active":user.status==="Bloqueado"?"blocked":"pending"}`}>{user.status}</span>{!!user.pendingFields?.length&&<small className="au-pending">Com pendências: {user.pendingFields.join(", ")}</small>}</td>
                        <td data-label="Ações"><div className="au-row-actions"><button type="button" disabled={user.systemAdmin} title={user.systemAdmin ? "Administrador principal protegido" : "Editar usuário"} onClick={()=>openUserEditor(user)}>Editar</button>{!user.systemAdmin?<><button type="button" onClick={()=>openManagedContent(user,"perfil")}>Abrir ficha do cliente</button><button type="button" onClick={()=>openManagedContent(user,"anuncios")}>Anúncios ({user.activeAds||0})</button><button type="button" onClick={()=>openManagedContent(user,"faturas")}>Faturas</button><button type="button" onClick={()=>openManagedContent(user,"historico")}>Histórico</button><a href={`/anunciar?admin=1&adminUserId=${encodeURIComponent(user.id.replace("customer-",""))}`}>+ Anúncio</a></>:null}</div>{!user.systemAdmin&&<small>{(user as any).contentCounts?.listings||0} anúncios · {(user as any).contentCounts?.videos||0} vídeos · {(user as any).contentCounts?.banners||0} banners</small>}</td>
                      </tr>
                    ))}
                  </tbody></table></div>}
                  <div className="au-pagination"><button type="button" disabled={currentUserListPage===0} onClick={()=>setUserListPage(currentUserListPage-1)}>Anterior</button><span>Página {currentUserListPage+1} de {Math.max(1,Math.ceil(filteredAdminUsers.length/20))}</span><button type="button" disabled={(currentUserListPage+1)*20>=filteredAdminUsers.length} onClick={()=>setUserListPage(currentUserListPage+1)}>Próxima</button></div>
                </section>
              </div>
              {managedContentUser&&<div className="au-ficha" hidden={userFormOpen}>{managedContentUser&&<UserContentManager key={managedContentUser.id+managedContentTab} user={managedContentUser} storeAvailable={storesLoaded&&!storesError} store={stores.find(s=>!s.isDemo&&String(s.userId)===managedContentUser.id.replace(/^customer-/,""))||null} onManageStore={id=>navigateAdmin({section:"lojas",store:id})} onOpenStoreFinance={id=>navigateAdmin({section:"lojas",store:id,storeTab:"finance"})} onCreateStore={()=>navigateAdmin({section:"lojas",store:"novo",storeOwner:managedContentUser.id.replace(/^customer-/,"")})} initialTab={managedContentTab} onEdit={()=>openUserEditor(managedContentUser)} onClose={()=>closeAdminRoute({section:"usuarios"})} onTabChange={tab=>{const key=(Object.keys(CUSTOMER_TABS) as CustomerTab[]).find(key=>CUSTOMER_TABS[key]===tab);if(key)openManagedContent(managedContentUser,key);}} onStatusChange={status=>{setManagedContentUser(current=>current?{...current,status}:current);void loadUsers();}}/>}</div>}
              {userFormOpen&&<AdminUserEditorPage pageRef={userEditorRef} editing={Boolean(editingUser)} busy={userBusy||profileBusy} error={userError} pendingFields={editingUser?.pendingFields} onSave={saveManagedUser} onCancel={closeUserEditor}
                identity={<>
                        {!editingUser&&!adminRoute.returnStore&&<label>Modalidade da conta<select value={newUserStorePlan} onChange={e=>setNewUserStorePlan(e.target.value)}><option value="">Anunciante gratuito · 10 anúncios</option><option value="store-free">Loja virtual · Essencial (gratuita, 50 anúncios)</option><option value="store-pro">Loja virtual · Profissional (200 anúncios, requer pagamento)</option><option value="store-unlimited">Loja virtual · Ilimitada (requer pagamento)</option></select></label>}
                        <label>Tipo de usuário<select value={userDraft.accountType} onChange={(event) => setUserDraft((current) => ({ ...current, accountType: event.target.value as "particular" | "empresa", taxId: "" }))}><option value="particular">Pessoa física</option><option value="empresa">Pessoa jurídica</option></select></label>
                        <label>{userDraft.accountType === "empresa" ? "CNPJ" : "CPF"}<input value={userDraft.taxId} onChange={(event) => setUserDraft((current) => ({ ...current, taxId: current.accountType === "empresa" ? maskUserCnpj(event.target.value) : maskUserCpf(event.target.value) }))} inputMode="numeric" placeholder={userDraft.accountType === "empresa" ? "00.000.000/0000-00" : "000.000.000-00"} required={!editingUser?.allowIncompleteEdit} /></label>
                        <label className="user-name-field">{userDraft.accountType === "empresa" ? "Nome da empresa" : "Nome completo"}<input value={userDraft.name} onChange={(event) => setUserDraft((current) => ({ ...current, name: event.target.value }))} maxLength={120} autoComplete="name" required={!editingUser?.allowIncompleteEdit} /></label>
                        <label className="user-name-field">Endereço público do anunciante<input value={userDraft.publicSlug} onChange={event=>setUserDraft(current=>({...current,publicSlug:event.target.value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9-]+/g,"-").slice(0,80)}))} placeholder={userDraft.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"nome-do-anunciante"} maxLength={80}/><small>/anunciante/{userDraft.publicSlug||userDraft.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"nome-do-anunciante"} · Se vazio, gera automaticamente um endereço exclusivo.</small>{editingUser?.publicSlug&&<a href={`/anunciante/${editingUser.publicSlug}`} target="_blank" rel="noreferrer">Abrir perfil público ↗</a>}</label>
                        <label>E-mail<input type="email" value={userDraft.email} onChange={(event) => setUserDraft((current) => ({ ...current, email: event.target.value }))} autoComplete="email" required /></label>
                        <label>WhatsApp<input type="tel" value={userDraft.whatsapp} onChange={(event) => setUserDraft((current) => ({ ...current, whatsapp: maskUserPhone(event.target.value) }))} inputMode="tel" autoComplete="tel" placeholder="(31) 99999-9999" required={!editingUser?.allowIncompleteEdit} /></label>
                        {editingUser?.createdAt ? <label>Data do cadastro<input value={new Date(editingUser.createdAt).toLocaleDateString("pt-BR")} readOnly aria-readonly="true" /></label> : null}
                </>}
                credentials={<>
                        <label className="user-password-field">Senha<input type="password" value={userDraft.password} onChange={(event) => setUserDraft((current) => ({ ...current, password: event.target.value }))} autoComplete="new-password" minLength={8} required={!editingUser} placeholder={editingUser ? "Deixe vazio para manter a senha atual" : "Mínimo de 8 caracteres"} /><small>{editingUser ? "Preencha somente para alterar a senha." : "A senha será usada no acesso do anunciante."}</small></label>
                </>}
                access={<>
                        <label className="admin-access-checkbox"><input type="checkbox" checked={userDraft.isAdmin} onChange={(event) => setUserDraft((current) => ({ ...current, isAdmin: event.target.checked }))} /><span><strong>Administrador do site</strong><small>Permitir acesso à dashboard administrativa com este e-mail e senha.</small></span></label>
                        {!editingUser?<label className="admin-access-checkbox"><input type="checkbox" checked={sendUserWelcome} onChange={(event)=>setSendUserWelcome(event.target.checked)} /><span><strong>Enviar e-mail de boas-vindas</strong><small>Envia ao anunciante o link para acessar a conta depois do cadastro.</small></span></label>:null}
                </>}
                photo={<><DefaultAvatarPicker value={userPhotoPreview||userDraft.profileImageUrl} disabled={profileBusy||userBusy} onChange={url=>{markAdminEditorDirty();if(userPhotoPreview.startsWith("blob:"))URL.revokeObjectURL(userPhotoPreview);setUserPhotoFile(null);setUserPhotoPreview(url);setUserDraft(prev=>({...prev,profileImageUrl:url}));}}/><p className="au-hint">Prévia da imagem salva nesta conta:</p><label className="au-photo"><img src={userPhotoPreview||userDraft.profileImageUrl||DEFAULT_AVATAR} alt="Prévia da foto do perfil"/><b>{profileBusy?"Enviando…":userPhotoFile?"Imagem selecionada":"Selecionar foto"}</b><input type="file" aria-label="Selecionar foto do perfil" accept="image/jpeg,image/png,image/webp" disabled={profileBusy||userBusy} onChange={event=>selectUserProfile(event.target.files?.[0])}/></label><p className="au-hint">A miniatura escolhida será salva ao concluir o cadastro ou edição. Se preferir, clique na prévia para enviar uma imagem quadrada em JPG, PNG ou WebP. A visibilidade de fotos próprias é definida no Perfil público.</p></>}
                summary={<dl><div><dt>Nome</dt><dd>{userDraft.name||"Não informado"}</dd></div><div><dt>E-mail</dt><dd>{userDraft.email||"Não informado"}</dd></div><div><dt>Tipo</dt><dd>{userDraft.accountType==="empresa"?"Pessoa jurídica":"Pessoa física"}</dd></div><div><dt>Perfil</dt><dd>{userDraft.isAdmin?"Administrador":"Anunciante"}</dd></div>{editingUser&&<div><dt>Situação</dt><dd>{editingUser.status}</dd></div>}</dl>}
                newPublicProfile={!editingUser?<PublicProfileFields profile={newUserPublicProfile} onChange={setNewUserPublicProfile} fields={["name",...publicContactFields]} disabled={userBusy||profileBusy}/>:undefined}
              />}
            </section>
          )}
          {section === "lojas" && <AdminStoresManager route={adminRoute} stores={stores} plans={storePlans} owners={users} loaded={storesLoaded} error={storesError} onRefresh={async()=>{await loadStores();await loadUsers();}} onCreateAdvertiser={()=>navigateAdmin({section:"usuarios",userEdit:"novo",returnStore:true})} onOpenAdvertiser={id=>navigateAdmin({section:"usuarios",customerId:String(id),customerTab:"dados"})}/>}
          {section === "categorias" && (categoryCreating||editingCategory!==null ? (
            <CatalogEditorPage title={categoryCreating?"Adicionar categoria":"Editar categoria"} backLabel="Categorias" description="Organize as categorias e subcategorias disponíveis no portal." submitLabel={categoryCreating?"Adicionar categoria":"Salvar alterações"} onSave={categoryCreating?saveCategory:(event)=>updateCategory(event,editingCategory!)} onCancel={closeCategoryEditor} aside={<CatalogEditorCard title="Organização do catálogo"><p className="bp-editor-hint">Categorias mães organizam os grupos principais. As subcategorias ficam vinculadas à categoria mãe.</p></CatalogEditorCard>}>
              {categoryCreating ? <CatalogEditorCard title="Dados da categoria">
                <label className="bp-editor-field">Nome <span className="bp-editor-required">*</span><input name="name" required placeholder="Nome da categoria"/></label>
                <div className="bp-editor-grid"><label className="bp-editor-field">Tipo<select name="type" value={categoryType} onChange={event=>setCategoryType(event.target.value)}><option value="parent">Categoria mãe</option><option value="child">Categoria filha</option></select></label>
                {categoryType==="child"?<label className="bp-editor-field">Categoria mãe <span className="bp-editor-required">*</span><select name="parent" required defaultValue=""><option value="">Selecione para categoria filha</option>{categories.map((item,index)=><option value={index} key={item.name}>{item.name}</option>)}</select></label>:<label className="bp-editor-field">Ordem no menu<input name="order" type="number" min="0" defaultValue={categories.length}/></label>}</div>
                {categoryType==="parent"&&<label className="catalog-editor-check"><input name="showInMenu" type="checkbox" defaultChecked/>Exibir no menu do topo</label>}
              </CatalogEditorCard>:<><CatalogEditorCard title="Categoria mãe"><label className="bp-editor-field">Nome da categoria mãe <span className="bp-editor-required">*</span><input name="name" defaultValue={categories[editingCategory!]?.name} required/></label><label className="bp-editor-field">Ordem no menu<input name="order" type="number" min="0" defaultValue={categories[editingCategory!]?.order??editingCategory??0}/></label><label className="catalog-editor-check"><input name="showInMenu" type="checkbox" defaultChecked={categories[editingCategory!]?.showInMenu!==false}/>Exibir no menu do topo</label></CatalogEditorCard><CatalogEditorCard title="Subcategorias" description="Informe uma subcategoria por linha."><label className="bp-editor-field">Subcategorias<textarea name="subs" defaultValue={categories[editingCategory!]?.subs.join("\n")} rows={Math.max(5,(categories[editingCategory!]?.subs.length||0)+1)}/></label></CatalogEditorCard></>}
            </CatalogEditorPage>
          ) : (
            <section className="admin-section category-manager">
              <div className="admin-section-head"><div><span className="hero-kicker">Estrutura do portal</span><h1>Categorias e subcategorias</h1><p>Gerencie a estrutura do catálogo e a navegação do portal.</p></div><button type="button" className="primary-button" onClick={()=>{setCategoryType("parent");setEditingCategory(null);setCategoryCreating(true);}}>+ Adicionar categoria</button></div>
              <div className="category-admin-list">{counts.map((category,index)=><article className="panel-card" key={`${category.name}-${index}`}><header><i>{category.icon}</i><div><b>{category.name}</b><span>{category.count} anúncios · {category.subs.length} subcategorias · {category.showInMenu!==false?`visível no topo · ordem ${category.order??index}`:"oculta no topo"}</span></div><button type="button" onClick={()=>{setCategoryCreating(false);setEditingCategory(index);}}>Editar</button></header><div className="subcategory-list">{category.subs.length?category.subs.map(sub=><span key={sub}>{sub}</span>):<em>Nenhuma subcategoria cadastrada</em>}</div></article>)}</div>
            </section>
          ))}
          {section === "noticias" && <NewsManager onSettings={()=>setSection("configuracoes")}/>}
          {section === "descubra" && (
            <section className="admin-section discover-manager">
              <span className="hero-kicker">Conteúdo institucional</span>
              <h1>Páginas Descubra</h1>
              <p>Edite as dez imagens exibidas em duas linhas de cinco itens e o conteúdo completo de cada página.</p>
              <div className="discover-admin-grid">
                {discoverPages.slice(0, 10).map((page, index) => <article className="panel-card" key={page.id}>
                  <img src={page.image} alt="" />
                  <label>Título<input value={page.title} onChange={(event) => updateDiscoverPage(index, { title: event.target.value })} /></label>
                  <label>Endereço da página<input value={page.slug} onChange={(event) => updateDiscoverPage(index, { slug: event.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") })} /></label>
                  <label>Resumo<input value={page.summary} onChange={(event) => updateDiscoverPage(index, { summary: event.target.value })} /></label>
                  <label>Imagem por URL<input value={page.image} onChange={(event) => updateDiscoverPage(index, { image: event.target.value })} /></label>
                  <label>Enviar imagem<input type="file" accept="image/*" onChange={(event) => uploadDiscoverImage(index, event.target.files?.[0])} disabled={discoverBusy === `upload-${index}`} /></label>
                  <label>Texto da página<textarea rows={7} value={page.content} onChange={(event) => updateDiscoverPage(index, { content: event.target.value })} /></label>
                  <div className="discover-admin-actions">
                    <label className="checkbox-field"><input type="checkbox" checked={page.active} onChange={(event) => updateDiscoverPage(index, { active: event.target.checked })} /> Exibir</label>
                    <button type="button" className="soft-button" onClick={() => generateDiscoverText(index)} disabled={discoverBusy === `ai-${index}`}>{discoverBusy === `ai-${index}` ? "Gerando…" : "Gerar texto com IA"}</button>
                  </div>
                </article>)}
              </div>
              <button type="button" className="primary-button discover-save" onClick={saveDiscoverPages}>Salvar as 10 páginas</button>
            </section>
          )}
          {section === "banners" && <BannersManager route={adminRoute} />}
          {section === "landing-pages" && <LandingPagesManager />}
          {section === "ligacoes" && <CallCampaignsManager users={users.filter((user) => user.id.startsWith("customer-")).map((user) => ({ id: user.id, name: user.name, email: user.email, whatsapp: user.whatsapp }))} />}
          {section === "google-seo" && <GoogleSeoManager />}
          {section === "database-connection" && <DatabaseConnection />}
          {section === "r2-connection" && <R2Connection />}
          {section === "backup-migration" && <BackupManager />}
          {section === "seo" && (
            <section className="admin-section seo-admin-section">
              <span className="hero-kicker">Indexação, métricas e cache</span>
              <h1>SEO, Google Analytics e Cloudflare</h1>
              <p>Configurações globais aplicadas automaticamente às páginas públicas, anúncios, vídeos, categorias e lojas.</p>
              <div className="seo-admin-grid">
                <form className="panel-card admin-form seo-main-form" onSubmit={async (event) => {
                  event.preventDefault(); setSeoBusy(true); setSeoStatus("");
                  const response = await fetch("/api/admin/seo-settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({...seoSettings,adsTxt:adsTxtDirty?seoSettings.adsTxt:undefined}) });
                  const payload = await response.json().catch(() => ({})) as { error?: string; analyticsConfigured?: boolean; analyticsHint?: string; analyticsMobileConfigured?:boolean;analyticsMobileHint?:string;analyticsDesktopConfigured?:boolean;analyticsDesktopHint?:string;adsTxt?:string; adsenseConfigured?: boolean; adsenseEnabled?: boolean; adsenseHint?: string; adsenseSlotHint?: string; adsenseCode?: string };
                  setSeoBusy(false);
                  if (!response.ok) return setSeoStatus(payload.error || "Não foi possível salvar as configurações de SEO.");
                  setSeoSettings((current) => ({ ...current, analyticsCode: "", analyticsMobileCode:"",analyticsDesktopCode:"",analyticsMobileClear:false,analyticsDesktopClear:false,analyticsMobileConfigured:payload.analyticsMobileConfigured===true,analyticsMobileHint:payload.analyticsMobileHint||"",analyticsDesktopConfigured:payload.analyticsDesktopConfigured===true,analyticsDesktopHint:payload.analyticsDesktopHint||"",adsTxt:payload.adsTxt??current.adsTxt, adsenseCode: payload.adsenseCode || "", adsenseSlot: "", analyticsConfigured: payload.analyticsConfigured === true, analyticsHint: payload.analyticsHint || current.analyticsHint, adsenseConfigured: payload.adsenseConfigured === true, adsenseEnabled: payload.adsenseEnabled === true, adsenseHint: payload.adsenseHint || current.adsenseHint, adsenseSlotHint: payload.adsenseSlotHint || current.adsenseSlotHint }));
                  setAdsTxtDirty(false);setSeoStatus("Configurações salvas e aplicadas globalmente no portal.");
                }}>
                  <h2>SEO global</h2>
                  <p className="settings-help">Título, descrição e termos usados como padrão nas páginas que não possuem conteúdo específico.</p>
                  <label>Título padrão do site<input value={seoSettings.siteTitle} maxLength={80} onChange={(event) => setSeoSettings((current) => ({ ...current, siteTitle: event.target.value }))} required /></label>
                  <label>Descrição padrão<textarea rows={4} value={seoSettings.description} maxLength={180} onChange={(event) => setSeoSettings((current) => ({ ...current, description: event.target.value }))} required /><small>{seoSettings.description.length}/180 caracteres</small></label>
                  <label>Palavras-chave separadas por vírgula<textarea rows={3} value={seoSettings.keywords} maxLength={500} onChange={(event) => setSeoSettings((current) => ({ ...current, keywords: event.target.value }))} /></label>
                  <label>Código de verificação do Google Search Console<input value={seoSettings.googleVerification} onChange={(event) => setSeoSettings((current) => ({ ...current, googleVerification: event.target.value }))} placeholder="Conteúdo da meta tag google-site-verification" /></label>
                  <label className="admin-access-checkbox"><input type="checkbox" checked={seoSettings.schemaEnabled} onChange={(event) => setSeoSettings((current) => ({ ...current, schemaEnabled: event.target.checked }))} /><span><strong>Gerar dados estruturados Schema.org</strong><small>Organization, WebSite, SearchAction, Product/Offer, VideoObject, Store e ItemList.</small></span></label>
                  <h2>Google Analytics 4</h2>
                  <p className={`integration-config-state ${seoSettings.analyticsConfigured ? "configured" : "missing"}`}>{seoSettings.analyticsConfigured ? `Google Analytics configurado ${seoSettings.analyticsHint}` : "Google Analytics ainda não configurado"}</p>
                  <label>ID ou script do Google Analytics<textarea rows={6} value={seoSettings.analyticsCode} onChange={(event) => setSeoSettings((current) => ({ ...current, analyticsCode: event.target.value }))} placeholder={seoSettings.analyticsConfigured ? "Cole um novo ID G-XXXXXXXXXX ou script para substituir" : "G-XXXXXXXXXX ou o script completo fornecido pelo Google Analytics"} autoComplete="off" /><small>O painel extrai o ID G- e instala o código oficial do Google em todas as páginas públicas.</small></label>
                  <label>ID ou script para celular<textarea rows={4} value={seoSettings.analyticsMobileCode} onChange={event=>setSeoSettings(current=>({...current,analyticsMobileCode:event.target.value,analyticsMobileClear:false}))} placeholder={seoSettings.analyticsMobileConfigured?"Configurado "+seoSettings.analyticsMobileHint+" — deixe vazio para manter":"Opcional: usa o principal se vazio"}/></label>
                  {seoSettings.analyticsMobileConfigured?<label className="admin-access-checkbox"><input type="checkbox" checked={seoSettings.analyticsMobileClear} onChange={event=>setSeoSettings(current=>({...current,analyticsMobileClear:event.target.checked,analyticsMobileCode:""}))}/>Remover código específico de celular</label>:null}
                  <label>ID ou script para desktop<textarea rows={4} value={seoSettings.analyticsDesktopCode} onChange={event=>setSeoSettings(current=>({...current,analyticsDesktopCode:event.target.value,analyticsDesktopClear:false}))} placeholder={seoSettings.analyticsDesktopConfigured?"Configurado "+seoSettings.analyticsDesktopHint+" — deixe vazio para manter":"Opcional: usa o principal se vazio"}/></label>
                  {seoSettings.analyticsDesktopConfigured?<label className="admin-access-checkbox"><input type="checkbox" checked={seoSettings.analyticsDesktopClear} onChange={event=>setSeoSettings(current=>({...current,analyticsDesktopClear:event.target.checked,analyticsDesktopCode:""}))}/>Remover código específico de desktop</label>:null}
                  <h2>Arquivo ads.txt</h2><label>Conteúdo oficial dos vendedores autorizados<textarea rows={5} value={seoSettings.adsTxt} onChange={event=>{setAdsTxtDirty(true);setSeoSettings(current=>({...current,adsTxt:event.target.value}));}} placeholder="google.com, pub-…, DIRECT, f08c47fec0942fa0" spellCheck={false}/><small>Disponível em <a href="/ads.txt" target="_blank" rel="noreferrer">/ads.txt</a>. O mesmo arquivo também pode ser editado em Google e SEO.</small></label>
                  <h2>Google AdSense</h2>
                  <p className={`integration-config-state ${seoSettings.adsenseConfigured ? "configured" : "missing"}`}>{seoSettings.adsenseConfigured ? "Unidade global configurada" : "AdSense ainda não configurado"}</p>
                  <label>Código AdSense<textarea rows={7} maxLength={20000} value={seoSettings.adsenseCode} onChange={(event)=>setSeoSettings(current=>({...current,adsenseCode:event.target.value,adsenseEnabled:Boolean(event.target.value.trim())}))} placeholder="Cole o código completo da unidade de anúncios responsiva do Google AdSense"/><small>Código da unidade de anúncios (não somente o script de anúncios automáticos). Exibido depois dos banners cadastrados, sem recarga automática.</small></label>
                  <label className="admin-access-checkbox"><input type="checkbox" checked={seoSettings.adsenseEnabled} onChange={(event)=>setSeoSettings(current=>({...current,adsenseEnabled:event.target.checked}))}/>Ativar AdSense global</label>
                  <div className="integration-actions"><button className="primary-button" disabled={seoBusy}>{seoBusy ? "Salvando…" : "Salvar SEO, Analytics e AdSense"}</button>{seoSettings.analyticsConfigured ? <button type="button" className="soft-button" disabled={seoBusy} onClick={async () => { if (!window.confirm("Remover o Google Analytics de todas as páginas?")) return; setSeoBusy(true); const response = await fetch("/api/admin/seo-settings", { method: "DELETE" }); setSeoBusy(false); if (response.ok) { setSeoSettings((current) => ({ ...current, analyticsConfigured: false, analyticsHint: "", analyticsCode: "",analyticsMobileConfigured:false,analyticsMobileHint:"",analyticsMobileCode:"",analyticsMobileClear:false,analyticsDesktopConfigured:false,analyticsDesktopHint:"",analyticsDesktopCode:"",analyticsDesktopClear:false })); setSeoStatus("Google Analytics removido das páginas."); } }}>Remover Analytics</button> : null}</div>
                  <p>Gerencie os demais banners e os espaços de exibição no Banners Pro.</p>
                  <button type="button" className="soft-button" onClick={() => setSection("banners")}>Abrir Banners Pro</button>
                  {seoStatus ? <p className="integration-status" role="status">{seoStatus}</p> : null}
                </form>

                <div className="seo-admin-side">
                  <GA4Connection/>
                  <section className="panel-card seo-index-card">
                    <h2>Indexação do Google</h2>
                    <p>Arquivos gerados automaticamente e atualizados com os anúncios publicados.</p>
                    <a href={seoSettings.sitemapUrl} target="_blank"><span>Mapa do site</span><strong>/sitemap.xml ↗</strong></a>
                    <a href={seoSettings.robotsUrl} target="_blank"><span>Diretrizes dos robôs</span><strong>/robots.txt ↗</strong></a>
                    <ul><li>✓ URLs canônicas</li><li>✓ Open Graph e Twitter Cards</li><li>✓ Metadados específicos por anúncio</li><li>✓ Categorias e subcategorias no sitemap</li><li>✓ Páginas administrativas bloqueadas</li><li>✓ Imagens e vídeos descritos nos schemas</li></ul>
                  </section>

                  <form className="panel-card admin-form" onSubmit={async (event) => { event.preventDefault(); setGoogleSearchBusy(true); setGoogleSearchStatus(""); const response = await fetch("/api/admin/google-search-settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credentials: googleSearch.credentials, enabled: googleSearch.enabled }) }); const payload = await response.json().catch(() => ({})) as { error?: string; configured?: boolean; credentialHint?: string; enabled?: boolean; lastSubmittedAt?: string }; setGoogleSearchBusy(false); if (!response.ok) return setGoogleSearchStatus(payload.error || "Não foi possível salvar a integração."); setGoogleSearch((current) => ({ ...current, credentials: "", configured: payload.configured === true, credentialHint: payload.credentialHint || current.credentialHint, enabled: payload.enabled === true, lastSubmittedAt: payload.lastSubmittedAt || current.lastSubmittedAt })); setGoogleSearchStatus("Integração do Google Search Console salva."); }}><h2>Google Search Console</h2><p className="settings-help">Envia o sitemap do domínio jornalbalcao.com.br ao Google após a importação das matérias.</p><p className={`integration-config-state ${googleSearch.configured ? "configured" : "missing"}`}>{googleSearch.configured ? googleSearch.credentialHint : "Conta de serviço ainda não configurada"}</p><label>JSON da conta de serviço<textarea rows={7} value={googleSearch.credentials} onChange={(event) => setGoogleSearch((current) => ({ ...current, credentials: event.target.value }))} placeholder={googleSearch.configured ? "Credencial configurada — cole outra para substituir" : "Cole o JSON da conta de serviço do Google Cloud"} autoComplete="off" /></label><label className="admin-access-checkbox"><input type="checkbox" checked={googleSearch.enabled} onChange={(event) => setGoogleSearch((current) => ({ ...current, enabled: event.target.checked }))} /><span><strong>Ativar envio automático ao Google</strong><small>Envia {googleSearch.sitemapUrl} depois de cada importação de notícias.</small></span></label><div className="integration-actions"><button className="primary-button" disabled={googleSearchBusy}>{googleSearchBusy ? "Salvando…" : "Salvar integração"}</button><button className="soft-button" type="button" disabled={googleSearchBusy || (!googleSearch.configured && !googleSearch.credentials.trim())} onClick={async () => { setGoogleSearchBusy(true); setGoogleSearchStatus("Enviando sitemap ao Google…"); const response = await fetch("/api/admin/google-search-settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credentials: googleSearch.credentials, enabled: googleSearch.enabled, test: true }) }); const payload = await response.json().catch(() => ({})) as { error?: string; lastSubmittedAt?: string; configured?: boolean }; setGoogleSearchBusy(false); if (!response.ok) return setGoogleSearchStatus(payload.error || "Falha no teste."); setGoogleSearch((current) => ({ ...current, credentials: "", configured: payload.configured === true, lastSubmittedAt: payload.lastSubmittedAt || current.lastSubmittedAt })); setGoogleSearchStatus("Sitemap enviado ao Google com sucesso."); }}>Testar e enviar sitemap</button></div>{googleSearch.lastSubmittedAt ? <small>Último envio: {new Date(googleSearch.lastSubmittedAt).toLocaleString("pt-BR")}</small> : null}{googleSearchStatus ? <p className="integration-status" role="status">{googleSearchStatus}</p> : null}</form>

                  <form className="panel-card admin-form cloudflare-admin-form" onSubmit={async (event) => {
                    event.preventDefault(); setCloudflareBusy(true); setCloudflareStatus("");
                    const response = await fetch("/api/admin/cloudflare-settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cloudflareSettings) });
                    const payload = await response.json().catch(() => ({})) as { error?: string; configured?: boolean; tokenHint?: string; zoneId?: string };
                    setCloudflareBusy(false); if (!response.ok) return setCloudflareStatus(payload.error || "Não foi possível salvar a integração Cloudflare.");
                    setCloudflareSettings((current) => ({ ...current, apiToken: "", configured: true, tokenHint: payload.tokenHint || current.tokenHint, zoneId: payload.zoneId || current.zoneId }));
                    setCloudflareStatus("Credenciais salvas. Execute o teste para confirmar a zona e as permissões.");
                  }}>
                    <h2>Cloudflare</h2>
                    <p className="settings-help">Integração segura para validar a zona e sincronizar a camada de cache do domínio.</p>
                    <p className={`integration-config-state ${cloudflareSettings.configured ? "configured" : "missing"}`}>{cloudflareSettings.configured ? `Integração configurada ${cloudflareSettings.tokenHint}` : "Cloudflare ainda não configurada"}</p>
                    <label>API Token<input type="password" value={cloudflareSettings.apiToken} onChange={(event) => setCloudflareSettings((current) => ({ ...current, apiToken: event.target.value }))} placeholder={cloudflareSettings.configured ? "Token configurado — informe outro para substituir" : "Token com Zone Read e Cache Purge"} autoComplete="off" /></label>
                    <label>Zone ID<input value={cloudflareSettings.zoneId} maxLength={32} onChange={(event) => setCloudflareSettings((current) => ({ ...current, zoneId: event.target.value.trim() }))} placeholder="32 caracteres" required /></label>
                    <small className="settings-help">Permissões mínimas recomendadas: Zone Read e Cache Purge para a zona do domínio.</small>
                    {cloudflareSettings.zoneName ? <div className="cloudflare-zone-state"><strong>{cloudflareSettings.zoneName}</strong><span>Zona {cloudflareSettings.zoneStatus || "verificada"}</span>{cloudflareSettings.lastTestAt ? <small>Último teste: {new Date(cloudflareSettings.lastTestAt).toLocaleString("pt-BR")}</small> : null}{cloudflareSettings.lastPurgeAt ? <small>Última sincronização de cache: {new Date(cloudflareSettings.lastPurgeAt).toLocaleString("pt-BR")}</small> : null}</div> : null}
                    <div className="integration-actions">
                      <button className="primary-button" disabled={cloudflareBusy}>{cloudflareBusy ? "Salvando…" : "Salvar Cloudflare"}</button>
                      <button type="button" className="soft-button" disabled={cloudflareBusy || (!cloudflareSettings.apiToken.trim() && !cloudflareSettings.configured)} onClick={async () => {
                        setCloudflareBusy(true); setCloudflareStatus("Validando token, zona e permissões…");
                        const response = await fetch("/api/admin/cloudflare-settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cloudflareSettings) });
                        const payload = await response.json().catch(() => ({})) as { error?: string; zoneName?: string; zoneStatus?: string; testedAt?: string };
                        setCloudflareBusy(false); if (!response.ok) return setCloudflareStatus(payload.error || "Falha ao testar a Cloudflare.");
                        setCloudflareSettings((current) => ({ ...current, apiToken: "", configured: true, zoneName: payload.zoneName || current.zoneName, zoneStatus: payload.zoneStatus || current.zoneStatus, lastTestAt: payload.testedAt || current.lastTestAt }));
                        setCloudflareStatus(`Integração validada para ${payload.zoneName || "a zona informada"}.`);
                      }}>Testar integração</button>
                    </div>
                    <button type="button" className="cloudflare-purge-button" disabled={cloudflareBusy || !cloudflareSettings.configured} onClick={async () => {
                      if (!window.confirm("Limpar todo o cache da zona Cloudflare? Os arquivos serão recarregados nos próximos acessos.")) return;
                      setCloudflareBusy(true); setCloudflareStatus("Sincronizando a camada de cache…");
                      const response = await fetch("/api/admin/cloudflare-settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "purge-cache" }) });
                      const payload = await response.json().catch(() => ({})) as { error?: string; message?: string; purgedAt?: string };
                      setCloudflareBusy(false); if (!response.ok) return setCloudflareStatus(payload.error || "Falha ao limpar o cache.");
                      setCloudflareSettings((current) => ({ ...current, lastPurgeAt: payload.purgedAt || current.lastPurgeAt })); setCloudflareStatus(payload.message || "Cache sincronizado.");
                    }}>Sincronizar projeto e limpar cache</button>
                    {cloudflareStatus ? <p className="integration-status" role="status">{cloudflareStatus}</p> : null}
                  </form>
                </div>
              </div>
            </section>
          )}
          {section === "ai-integrator" && <AIIntegrator onBack={()=>closeAdminRoute({section:"configuracoes"})} onUpdate={data=>setAiChatReady(aiChatIsReady(data))} />}
          {section === "configuracoes" && (
            <section className="admin-section">
              <span className="hero-kicker">Personalização</span>
              <h1>Configurações do projeto</h1>
              <ProjectSettingsTabs panels={{
                appearance: <>
                  <div className="admin-two-columns">
                <form className="panel-card admin-form" onSubmit={saveSettings}>
                  <h2>Identidade visual</h2>
                  <label>
                    Nome do portal
                    <input
                      value={siteName}
                      onChange={(event) => setSiteName(event.target.value)}
                    />
                  </label>
                  <label className="logo-upload">
                    Logomarca oficial
                    <span>
                      <img src={logo} alt="Prévia da logo oficial" />
                    </span>
                  </label>
                  <p className="settings-help">
                    Esta é a logomarca permanente utilizada no desktop, no
                    celular, no rodapé e na administração.
                  </p>
                  <label>
                    Cor principal
                    <input type="color" defaultValue="#ed111a" />
                  </label>
                  <button className="primary-button">
                    Salvar configurações
                  </button>
                </form>
                    <SiteIconSettings />
                  </div>
                  <AuthImagesSettings />
                </>,
                access: <>
                  <SocialAuthSettings />
                  <div className="admin-two-columns">
                <form className="panel-card admin-form verification-settings-form" onSubmit={async (event) => {
                  event.preventDefault();
                  if (registrationCodeEnabled && !verificationSettings.wapi_token.trim() && !configuredVerification.wapi_token) return setVerificationStatus("Informe o token da W-API antes de ativar o Send Code.");
                  if (registrationCodeEnabled && !verificationSettings.wapi_instance_id.trim()) return setVerificationStatus("Informe o ID da instância da W-API antes de ativar o Send Code.");
                  setVerificationBusy(true); setVerificationStatus("");
                  const response = await fetch("/api/admin/verification-settings", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ ...verificationSettings, registration_code_enabled: registrationCodeEnabled }),
                  });
                  const payload = await response.json().catch(() => ({})) as { error?: string };
                  setVerificationBusy(false);
                  if (!response.ok) return setVerificationStatus(payload.error || "Não foi possível salvar a integração Send Code.");
                  setConfiguredVerification((current) => ({
                    ...current,
                    resend_api_key: current.resend_api_key || Boolean(verificationSettings.resend_api_key.trim()),
                    verification_email_from: current.verification_email_from || Boolean(verificationSettings.verification_email_from.trim()),
                    wapi_token: current.wapi_token || Boolean(verificationSettings.wapi_token.trim()),
                  }));
                  setVerificationSettings((current) => ({ ...current, resend_api_key: "", verification_email_from: "", wapi_token: "" }));
                  setVerificationStatus(registrationCodeEnabled ? "Integração salva e geração de códigos ativada." : "Integração salva. Novos cadastros públicos ficam suspensos até reativar o Send Code.");
                }}>
                  <h2>Send Code · W-API</h2>
                  <p className="settings-help">Gera um código aleatório de quatro números no cadastro e envia pelo WhatsApp informado pelo usuário.</p>
                  <label className="admin-access-checkbox">
                    <input type="checkbox" checked={registrationCodeEnabled} onChange={(event) => setRegistrationCodeEnabled(event.target.checked)} />
                    <span><strong>Ativar Send Code</strong><small>O WhatsApp é obrigatório para novos cadastros. Desativar esta integração suspende temporariamente novos cadastros públicos, sem afetar contas existentes.</small></span>
                  </label>
                  <label>Token da W-API<input type="password" value={verificationSettings.wapi_token} onChange={(event) => setVerificationSettings((current) => ({ ...current, wapi_token: event.target.value }))} placeholder={configuredVerification.wapi_token ? "Token configurado — informe outro para substituir" : "Token da instância"} autoComplete="off" /></label>
                  <label>ID da instância W-API<input type="text" value={verificationSettings.wapi_instance_id} onChange={(event) => setVerificationSettings((current) => ({ ...current, wapi_instance_id: event.target.value }))} placeholder="Ex.: T34398-VYR3QD-MS29SL" autoComplete="off" /></label>
                  <label>WhatsApp para teste<input type="tel" value={verificationSettings.wapi_test_whatsapp} onChange={(event) => setVerificationSettings((current) => ({ ...current, wapi_test_whatsapp: maskUserPhone(event.target.value) }))} placeholder="(31) 99999-9999" inputMode="tel" autoComplete="tel" /><small className="settings-help">O botão Testar enviará uma mensagem real para este número.</small></label>
                  <div className="integration-actions">
                    <button className="primary-button" disabled={verificationBusy}>{verificationBusy ? "Salvando…" : "Salvar Send Code"}</button>
                    <button type="button" className="soft-button" disabled={verificationBusy || (!verificationSettings.wapi_token.trim() && !configuredVerification.wapi_token) || !verificationSettings.wapi_instance_id.trim() || !verificationSettings.wapi_test_whatsapp.trim()} onClick={async () => {
                      setVerificationBusy(true); setVerificationStatus("Enviando mensagem de teste pela W-API…");
                      const response = await fetch("/api/admin/verification-settings", {
                        method: "PUT",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({ wapi_token: verificationSettings.wapi_token.trim() || undefined, wapi_instance_id: verificationSettings.wapi_instance_id.trim(), wapi_test_whatsapp: verificationSettings.wapi_test_whatsapp }),
                      });
                      const payload = await response.json().catch(() => ({})) as { error?: string };
                      setVerificationStatus(response.ok ? "Teste concluído: a mensagem foi aceita pela W-API." : payload.error || "Falha ao testar a W-API."); setVerificationBusy(false);
                    }}>Testar envio</button>
                  </div>
                  {verificationStatus ? <p className="integration-status" role="status">{verificationStatus}</p> : null}
                  <details className="verification-email-options">
                    <summary>Canal de e-mail: boas-vindas e confirmação social</summary>
                    <label>Chave da API Resend<input type="password" value={verificationSettings.resend_api_key} onChange={(event) => setVerificationSettings((current) => ({ ...current, resend_api_key: event.target.value }))} placeholder={configuredVerification.resend_api_key ? "Configurada — informe outra para substituir" : "re_..."} autoComplete="off" /></label>
                    <label>Remetente verificado<input type="text" value={verificationSettings.verification_email_from} onChange={(event) => setVerificationSettings((current) => ({ ...current, verification_email_from: event.target.value }))} placeholder={configuredVerification.verification_email_from ? "Configurado — informe outro para substituir" : "Portal Balcão <cadastro@seudominio.com.br>"} autoComplete="off" /></label>
                  </details>
                </form>
                <form
                  className="panel-card admin-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const data = new FormData(form);
                    if (data.get("password") !== data.get("confirm"))
                      return flash("As senhas precisam ser iguais.");
                    const response = await fetch("/api/admin/password", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ password: data.get("password") }),
                    });
                    const payload = await response.json().catch(() => ({})) as { error?: string };
                    if (!response.ok) return flash(payload.error || "Não foi possível atualizar a senha.");
                    form.reset();
                    location.href = "/admin/login";
                  }}
                >
                  <h2>Segurança administrativa</h2>
                  <label>
                    E-mail do administrador
                    <input value={adminEmail} readOnly />
                  </label>
                  <label>
                    Nova senha
                    <input
                      name="password"
                      type="password"
                      minLength={8}
                      required
                    />
                  </label>
                  <label>
                    Confirmar nova senha
                    <input
                      name="confirm"
                      type="password"
                      minLength={8}
                      required
                    />
                  </label>
                  <button className="soft-button">Atualizar senha</button>
                </form>
                  </div>
                </>,
                communication: <TransactionalEmailSettings />,
                content: <>
                  <NewsWordPressSettings />
                  <InstagramFeedSettings />
                  <VimeoSettings />
                </>,
                integrations: <div className="admin-two-columns">
                <form className="panel-card admin-form" onSubmit={async (event) => {
                  event.preventDefault();
                  const configured = mapProvider === "mapbox" ? hasMapboxApi : hasGoogleMapsApi;
                  const credential = mapProvider === "mapbox" ? mapboxAccessToken.trim() : googleMapsApi.trim();
                  if (!credential && !configured) return setGoogleMapsStatus(`Informe ${mapProvider === "mapbox" ? "o token público do Mapbox" : "a chave da API do Google Maps"}.`);
                  setGoogleMapsBusy(true);
                  const response = await fetch("/api/admin/map-settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: mapProvider, google_maps_api: googleMapsApi.trim() || undefined, mapbox_access_token: mapboxAccessToken.trim() || undefined }) });
                  const data = await response.json().catch(() => ({})) as { error?: string; googleConfigured?: boolean; mapboxConfigured?: boolean; googleKeyHint?: string; mapboxKeyHint?: string };
                  setGoogleMapsBusy(false); if (!response.ok) return setGoogleMapsStatus(data.error || "Não foi possível salvar a integração de mapas.");
                  setHasGoogleMapsApi(Boolean(data.googleConfigured)); setHasMapboxApi(Boolean(data.mapboxConfigured)); setGoogleMapsKeyHint(data.googleKeyHint || googleMapsKeyHint); setMapboxKeyHint(data.mapboxKeyHint || mapboxKeyHint); setGoogleMapsApi(""); setMapboxAccessToken(""); setGoogleMapsTest(null); window.dispatchEvent(new Event("balcao-maps-updated"));
                  setGoogleMapsStatus(`${mapProvider === "mapbox" ? "Mapbox" : "Google Maps"} salvo e definido como provedor ativo.`);
                }}>
                  <h2>Mapas e endereços</h2>
                  <p className="settings-help">Escolha o provedor usado na pesquisa do cadastro e na exibição do mapa no detalhe do anúncio.</p>
                  <label>Provedor ativo<select value={mapProvider} onChange={(event) => { setMapProvider(event.target.value === "mapbox" ? "mapbox" : "google"); setGoogleMapsStatus(""); setGoogleMapsTest(null); }}><option value="google">Google Maps API</option><option value="mapbox">Mapbox API</option></select></label>
                  {mapProvider === "google" ? <>
                    <p className={`integration-config-state ${hasGoogleMapsApi ? "configured" : "missing"}`}>{hasGoogleMapsApi ? `Google Maps configurado ${googleMapsKeyHint}` : "Google Maps ainda não configurado"}</p>
                    <label>Chave da API do Google Maps<input type="password" value={googleMapsApi} onChange={(event) => setGoogleMapsApi(event.target.value)} placeholder={hasGoogleMapsApi ? "Chave configurada — informe outra para substituir" : "AIza..."} autoComplete="off" /></label>
                    <small className="settings-help">Ative Maps JavaScript API, Places API (New) e Geocoding API e autorize o domínio do portal.</small>
                  </> : <>
                    <p className={`integration-config-state ${hasMapboxApi ? "configured" : "missing"}`}>{hasMapboxApi ? `Mapbox configurado ${mapboxKeyHint}` : "Mapbox ainda não configurado"}</p>
                    <label>Token público do Mapbox<input type="password" value={mapboxAccessToken} onChange={(event) => setMapboxAccessToken(event.target.value)} placeholder={hasMapboxApi ? "Token configurado — informe outro para substituir" : "pk.ey..."} autoComplete="off" /></label>
                    <small className="settings-help">Use um token público iniciado por pk. com acesso aos mapas, estilos e geocodificação.</small>
                  </>}
                  <div className="integration-actions">
                    <button className="primary-button" disabled={googleMapsBusy}>{googleMapsBusy ? "Salvando…" : "Salvar provedor"}</button>
                    <button type="button" className="soft-button" disabled={googleMapsBusy || (!(mapProvider === "mapbox" ? mapboxAccessToken.trim() : googleMapsApi.trim()) && !(mapProvider === "mapbox" ? hasMapboxApi : hasGoogleMapsApi))} onClick={async () => {
                      setGoogleMapsBusy(true); setGoogleMapsStatus(`Testando ${mapProvider === "mapbox" ? "Mapbox" : "Google Maps"}…`); setGoogleMapsTest(null);
                      const response = await fetch("/api/admin/map-settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: mapProvider, google_maps_api: googleMapsApi.trim() || undefined, mapbox_access_token: mapboxAccessToken.trim() || undefined }) });
                      const data = await response.json().catch(() => ({})) as Partial<GoogleMapsTestResult> & { googleConfigured?: boolean; mapboxConfigured?: boolean; googleKeyHint?: string; mapboxKeyHint?: string };
                      if (!response.ok) { setGoogleMapsStatus(data.error || "Não foi possível validar a integração."); setGoogleMapsTest(data.services ? data as GoogleMapsTestResult : null); setGoogleMapsBusy(false); return; }
                      setHasGoogleMapsApi(Boolean(data.googleConfigured)); setHasMapboxApi(Boolean(data.mapboxConfigured)); setGoogleMapsKeyHint(data.googleKeyHint || googleMapsKeyHint); setMapboxKeyHint(data.mapboxKeyHint || mapboxKeyHint); setGoogleMapsApi(""); setMapboxAccessToken(""); window.dispatchEvent(new Event("balcao-maps-updated"));
                      const completeTest = mapProvider === "google" ? await testGoogleMapsInBrowser() : data as GoogleMapsTestResult;
                      setGoogleMapsTest(completeTest); setGoogleMapsStatus(completeTest.ok ? `Integração ${mapProvider === "mapbox" ? "Mapbox" : "Google Maps"} validada: busca, coordenadas e mapa operacionais.` : "Teste concluído. Consulte abaixo qual serviço precisa ser ativado ou liberado."); setGoogleMapsBusy(false);
                    }}>Testar integração</button>
                  </div>
                  {googleMapsStatus ? <p className="integration-status" role="status">{googleMapsStatus}</p> : null}
                  {googleMapsTest ? <div className="integration-check-list">{Object.entries(googleMapsTest.services).map(([key, service]) => <p key={key} className={service.ok ? "ok" : "failed"}><b>{service.ok ? "✓" : "×"}</b>{service.message}</p>)}{googleMapsTest.defaultLocation ? <p className="ok"><b>✓</b>Local de teste: {googleMapsTest.defaultLocation.label} ({googleMapsTest.defaultLocation.latitude.toFixed(6)}, {googleMapsTest.defaultLocation.longitude.toFixed(6)})</p> : null}</div> : null}
                </form>
                <section className="panel-card admin-form">
                  <h2>AI Integrador</h2>
                  <p className="settings-help">Configure OpenAI, Google Gemini ou Token Shop, consulte os modelos disponíveis e escolha o modelo principal para a integração de IA. As configurações de atendimento estão na mesma seção.</p>
                  <button type="button" className="primary-button" onClick={()=>setSection("ai-integrator")}>Abrir AI Integrador</button>
                </section>
                </div>,
                payments: <div className="admin-two-columns">
                <form className="panel-card admin-form" onSubmit={async (event) => {
                  event.preventDefault();
                  if (mercadoPago.enabled && (!mercadoPago.accessToken.trim() || !mercadoPago.publicKey.trim()) && !mercadoPago.configured) return flash("Informe o Access Token e a Public Key antes de ativar o Mercado Pago.");
                  if (mercadoPago.enabled && !mercadoPago.pixEnabled && !mercadoPago.cardEnabled) return flash("Ative Pix ou cartão antes de ativar o Mercado Pago.");
                  setMercadoPagoBusy(true); setMercadoPagoStatus("");
                  const response = await fetch("/api/admin/mercadopago-settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: mercadoPago.mode, accessToken: mercadoPago.accessToken.trim() || undefined, publicKey: mercadoPago.publicKey.trim() || undefined, enabled: mercadoPago.enabled, pixEnabled: mercadoPago.pixEnabled, cardEnabled: mercadoPago.cardEnabled }) });
                  const data = await response.json().catch(() => ({})) as { error?: string; configured?: boolean; enabled?: boolean; pixEnabled?: boolean; cardEnabled?: boolean; publicKeyHint?: string; mode?: "test" | "production"; testConfigured?: boolean; productionConfigured?: boolean; publicKeyHints?: { test?: string; production?: string } };
                  setMercadoPagoBusy(false);
                  if (!response.ok) return setMercadoPagoStatus(data.error || "Não foi possível salvar o Mercado Pago.");
                  setMercadoPago((current) => ({ ...current, accessToken: "", publicKey: "", configured: data.configured === true, enabled: data.enabled === true, pixEnabled: data.pixEnabled === true, cardEnabled: data.cardEnabled === true, publicKeyHint: data.publicKeyHint || current.publicKeyHint, mode: data.mode === "test" ? "test" : "production", testConfigured: data.testConfigured === true, productionConfigured: data.productionConfigured === true, publicKeyHints: { test: data.publicKeyHints?.test || current.publicKeyHints.test, production: data.publicKeyHints?.production || current.publicKeyHints.production } }));
                  setMercadoPagoStatus(data.enabled ? `Mercado Pago ativado no ambiente de ${data.mode === "test" ? "teste" : "produção"}.` : "Módulo de pagamentos desativado. Os anúncios gratuitos continuam disponíveis.");
                }}>
                  <h2>Mercado Pago</h2>
                  <p className="settings-help">Único módulo de pagamento do portal, com recebimento por Pix e cartão. O Access Token permanece somente no servidor.</p>
                  <p className={`integration-config-state ${mercadoPago.enabled ? "configured" : "missing"}`}>{mercadoPago.enabled ? "Módulo de pagamentos ativo" : "Módulo de pagamentos desativado"}</p>
                  <label>Ambiente do Mercado Pago<select value={mercadoPago.mode} onChange={(event) => { const mode = event.target.value === "test" ? "test" : "production"; setMercadoPago((current) => ({ ...current, mode, accessToken: "", publicKey: "", configured: mode === "test" ? current.testConfigured : current.productionConfigured, publicKeyHint: current.publicKeyHints[mode] })); setMercadoPagoStatus(""); }}><option value="test">Teste — sem cobranças reais</option><option value="production">Produção — pagamentos reais</option></select></label>
                  <p className={`payment-environment-note ${mercadoPago.mode}`}>{mercadoPago.mode === "test" ? "Ambiente de teste selecionado. Use as credenciais de teste antes de validar o fluxo." : "Ambiente de produção selecionado. As cobranças realizadas serão reais."}</p>
                  <label className="admin-access-checkbox"><input type="checkbox" checked={mercadoPago.enabled} onChange={(event) => { setMercadoPago((current) => ({ ...current, enabled: event.target.checked })); setMercadoPagoStatus(""); }} /><span><strong>Ativar pagamentos pelo Mercado Pago</strong><small>Quando desativado, nenhuma cobrança é criada e somente as opções gratuitas ficam disponíveis.</small></span></label>
                  <label>Access Token de {mercadoPago.mode === "test" ? "teste" : "produção"}<input type="password" value={mercadoPago.accessToken} onChange={(event) => setMercadoPago((current) => ({ ...current, accessToken: event.target.value }))} placeholder={mercadoPago.configured ? "Token configurado — informe outro para substituir" : "APP_USR-…"} autoComplete="new-password" /></label>
                  <label>Public Key de {mercadoPago.mode === "test" ? "teste" : "produção"}<input type="password" value={mercadoPago.publicKey} onChange={(event) => setMercadoPago((current) => ({ ...current, publicKey: event.target.value }))} placeholder={mercadoPago.publicKeyHint || "APP_USR-…"} autoComplete="off" /></label>
                  <div className="integration-options">
                    <label><input type="checkbox" checked={mercadoPago.pixEnabled} onChange={(event) => setMercadoPago((current) => ({ ...current, pixEnabled: event.target.checked }))} /> Disponibilizar Pix</label>
                    <label><input type="checkbox" checked={mercadoPago.cardEnabled} onChange={(event) => setMercadoPago((current) => ({ ...current, cardEnabled: event.target.checked }))} /> Disponibilizar cartão</label>
                  </div>
                  <div className="integration-actions">
                    <button className="primary-button" disabled={mercadoPagoBusy}>{mercadoPagoBusy ? "Salvando…" : mercadoPago.enabled ? "Ativar e salvar Mercado Pago" : "Desativar pagamentos"}</button>
                    <button type="button" className="soft-button" disabled={mercadoPagoBusy || (!mercadoPago.configured && !mercadoPago.accessToken.trim())} onClick={async () => { setMercadoPagoBusy(true); setMercadoPagoStatus("Testando conexão…"); const response = await fetch("/api/admin/mercadopago-settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: mercadoPago.mode, accessToken: mercadoPago.accessToken.trim() || undefined }) }); const data = await response.json().catch(() => ({})) as { error?: string }; setMercadoPagoStatus(response.ok ? `Integração de ${mercadoPago.mode === "test" ? "teste" : "produção"} validada com sucesso.` : data.error || "Falha ao testar o Mercado Pago."); setMercadoPagoBusy(false); }}>Testar integração</button>
                  </div>
                  {mercadoPagoStatus ? <p className="integration-status" role="status">{mercadoPagoStatus}</p> : null}
                </form>
                {mercadoPago.mode === "test" && mercadoPago.enabled && mercadoPago.configured ? <form className="panel-card admin-form mercado-pago-transaction-test" onSubmit={async (event) => {
                  event.preventDefault();
                  setMercadoPagoTestBusy(true);
                  setMercadoPagoTestResult(null);
                  try {
                    const form = new FormData(event.currentTarget);
                    const amountValue = String(form.get("testAmount") || "").trim();
                    const normalizedAmount = amountValue.includes(",") ? amountValue.replace(/\./g, "").replace(",", ".") : amountValue;
                    const amountCents = Math.round(Number(normalizedAmount) * 100);
                    const card = availableMercadoPagoTestMethod === "card" ? await encryptMercadoPagoCard(form) : {};
                    const response = await fetch("/api/admin/mercadopago-test-payment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method: availableMercadoPagoTestMethod, amountCents, name: form.get("testPayerName"), email: form.get("testPayerEmail"), taxId: form.get("testPayerTaxId"), ...card }) });
                    const data = await response.json().catch(() => ({})) as { error?: string; status?: string; providerStatus?: string; providerReference?: string; qrCodeText?: string; qrCodeImage?: string; paid?: boolean };
                    setMercadoPagoTestResult(response.ok ? { ok: true, providerReference: data.providerReference, qrCodeText: data.qrCodeText, qrCodeImage: data.qrCodeImage, message: availableMercadoPagoTestMethod === "pix" ? "Pix de teste gerado. O QR Code abaixo pertence ao ambiente sandbox." : data.paid ? "Pagamento de teste aprovado pelo Mercado Pago." : `Pagamento de teste processado com status ${data.providerStatus || data.status || "pendente"}.` } : { ok: false, message: data.error || "Não foi possível processar a cobrança de teste." });
                  } catch (error) {
                    setMercadoPagoTestResult({ ok: false, message: error instanceof Error ? error.message : "Não foi possível processar a cobrança de teste." });
                  }
                  setMercadoPagoTestBusy(false);
                }}>
                  <h2>Testar cobrança transparente</h2>
                  <p className="settings-help">Gere uma cobrança sandbox por Pix ou cartão para validar o fluxo completo. Este formulário só aparece no ambiente de teste.</p>
                  <div className="listing-fields two">
                    <label>Valor do teste<input name="testAmount" inputMode="decimal" defaultValue="1,00" required /></label>
                    <label>Forma de pagamento<select value={availableMercadoPagoTestMethod} onChange={(event) => { setMercadoPagoTestMethod(event.target.value === "card" ? "card" : "pix"); setMercadoPagoTestResult(null); }}><option value="pix" disabled={!mercadoPago.pixEnabled}>Pix</option><option value="card" disabled={!mercadoPago.cardEnabled}>Cartão de crédito</option></select></label>
                    <label>Nome do pagador<input name="testPayerName" required minLength={2} autoComplete="name" /></label>
                    <label>E-mail da conta de teste<input name="testPayerEmail" type="email" defaultValue={adminEmail} required autoComplete="email" /></label>
                    <label className="full">CPF ou CNPJ da conta de teste<input name="testPayerTaxId" inputMode="numeric" required minLength={11} maxLength={18} /></label>
                  </div>
                  {availableMercadoPagoTestMethod === "card" ? <MercadoPagoCardFields /> : <p className="payment-security-note">O QR Code será emitido pelo Mercado Pago no ambiente sandbox e não criará anúncio no portal.</p>}
                  <button className="primary-button" disabled={mercadoPagoTestBusy}>{mercadoPagoTestBusy ? "Processando teste…" : availableMercadoPagoTestMethod === "pix" ? "Gerar Pix de teste" : "Processar cartão de teste"}</button>
                  {mercadoPagoTestResult ? <div className={`mercado-pago-test-result ${mercadoPagoTestResult.ok ? "success" : "error"}`} role="status"><p>{mercadoPagoTestResult.message}</p>{mercadoPagoTestResult.providerReference ? <small>Referência Mercado Pago: {mercadoPagoTestResult.providerReference}</small> : null}{mercadoPagoTestResult.qrCodeImage ? <img src={mercadoPagoTestResult.qrCodeImage} alt="QR Code Pix do ambiente de teste" /> : null}{mercadoPagoTestResult.qrCodeText ? <label>Pix Copia e Cola<textarea value={mercadoPagoTestResult.qrCodeText} readOnly /></label> : null}</div> : null}
                </form> : null}
                </div>,
                seo: <>
                  <HeadTagsSettings />
                  <BingWebmasterSettings />
                </>,
              }} />
            </section>
          )}
          {section === "paginas" && <PagesManager />}
        </div>
      </section>
    </main>
  );
}
