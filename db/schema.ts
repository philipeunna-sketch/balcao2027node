import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const portalSettings = sqliteTable("portal_settings", {
  key: text("setting_key").primaryKey(),
  value: text("setting_value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const portalBanners = sqliteTable("portal_banners", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  placement: text("placement").notNull(),
  type: text("type").notNull(),
  imageUrl: text("image_url"),
  scriptCode: text("script_code"),
  targetUrl: text("target_url"),
  startAt: text("start_at"),
  endAt: text("end_at"),
  status: text("status").notNull().default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("portal_banners_placement_idx").on(table.placement, table.status, table.startAt, table.endAt)]);

export const portalBannerEvents = sqliteTable("portal_banner_events", {
  id: text("id").primaryKey(),
  bannerId: text("banner_id").notNull(),
  eventType: text("event_type").notNull(),
  sessionId: text("session_id").notNull(),
  pagePath: text("page_path").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("portal_banner_events_banner_idx").on(table.bannerId, table.eventType, table.createdAt),
  index("portal_banner_events_session_idx").on(table.bannerId, table.sessionId),
]);

export const portalAdmins = sqliteTable("portal_admins", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  passwordSalt: text("password_salt").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("admin"),
  status: text("status").notNull().default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const portalAdminSessions = sqliteTable("portal_admin_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  adminId: integer("admin_id").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
});

export const portalAdminLoginAttempts = sqliteTable("portal_admin_login_attempts", {
  key: text("key").primaryKey(),
  failures: integer("failures").notNull().default(0),
  lastAttemptAt: text("last_attempt_at").notNull(),
  blockedUntil: text("blocked_until"),
});

export const portalUsers = sqliteTable("portal_users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountType: text("account_type").notNull(),
  taxId: text("tax_id").notNull().unique(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  whatsapp: text("whatsapp").notNull(),
  profileImageUrl: text("profile_image_url"),
  isAdmin: integer("is_admin", { mode: "boolean" }).notNull().default(false),
  passwordSalt: text("password_salt").notNull(),
  passwordHash: text("password_hash").notNull(),
  status: text("status").notNull().default("active"),
  planCode: text("plan_code").notNull().default("free-10"),
  planName: text("plan_name").notNull().default("Plano Gratuito"),
  adLimit: integer("ad_limit").notNull().default(10),
  activeAds: integer("active_ads").notNull().default(0),
  verifiedAt: text("verified_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  lastAccessAt: text("last_access_at"),
});

export const portalRegistrationVerifications = sqliteTable("portal_registration_verifications", {
  id: text("id").primaryKey(),
  accountType: text("account_type").notNull(),
  taxId: text("tax_id").notNull(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  whatsapp: text("whatsapp").notNull(),
  passwordSalt: text("password_salt").notNull(),
  passwordHash: text("password_hash").notNull(),
  codeHash: text("code_hash").notNull(),
  profileImageUrl: text("profile_image_url"),
  verificationChannel: text("verification_channel").notNull().default("legacy"),
  whatsappAcceptedAt: text("whatsapp_accepted_at"),
  resendCount: integer("resend_count").notNull().default(0),
  lastDeliveryAttemptAt: text("last_delivery_attempt_at"),
  expiresAt: text("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const portalRegistrationDeliveryLimits=sqliteTable("portal_registration_delivery_limits",{
 scopeHash:text("scope_hash").primaryKey(),
 attempts:integer("attempts").notNull().default(0),
 expiresAt:text("expires_at").notNull(),
});

export const portalCustomerSessions = sqliteTable("portal_customer_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: integer("user_id").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
});

export const portalListings = sqliteTable("portal_listings", {
  id: text("id").primaryKey(),
  slug: text("slug"),
  userId: integer("user_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  negotiationType: text("negotiation_type").notNull(),
  category: text("category").notNull(),
  subcategory: text("subcategory").notNull(),
  priceCents: integer("price_cents"),
  monthlyRentCents: integer("monthly_rent_cents"),
  iptuCents: integer("iptu_cents"),
  condoCents: integer("condo_cents"),
  negotiable: integer("negotiable", { mode: "boolean" }).notNull().default(false),
  address: text("address").notNull(),
  latitude: text("latitude"),
  longitude: text("longitude"),
  displayName: text("display_name").notNull(),
  whatsapp: text("whatsapp").notNull(),
  attributesJson: text("attributes_json").notNull().default("{}"),
  featuresJson: text("features_json").notNull().default("[]"),
  imagesJson: text("images_json").notNull().default("[]"),
  coverImage: text("cover_image").notNull(),
  publicationType: text("publication_type").notNull().default("free"),
  featuredPlan: text("featured_plan"),
  featuredUntil: text("featured_until"),
  expiresAt: text("expires_at"),
  status: text("status").notNull().default("pending_review"),
  paymentProvider: text("payment_provider"),
  paymentReference: text("payment_reference"),
  paymentMethod: text("payment_method"),
  paymentAmountCents: integer("payment_amount_cents"),
  paymentExpiresAt: text("payment_expires_at"),
  paymentStatus: text("payment_status"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("portal_listings_user_id_idx").on(table.userId),
  index("portal_listings_status_idx").on(table.status, table.createdAt),
  uniqueIndex("portal_listings_slug_idx").on(table.slug),
  uniqueIndex("portal_listings_payment_reference_idx").on(table.paymentReference),
]);

export const portalListingSlugs = sqliteTable("portal_listing_slugs", {
  sourceKey: text("source_key").primaryKey(),
  slug: text("slug").notNull().unique(),
  createdAt: text("created_at").notNull(),
});

export const portalListingSuppressions = sqliteTable("portal_listing_suppressions", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
});

export const portalPayments = sqliteTable("portal_payments", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull(),
  listingId: text("listing_id").notNull(),
  provider: text("provider").notNull().default("mercadopago"),
  providerReference: text("provider_reference"),
  method: text("method").notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull().default("pending"),
  providerStatus: text("provider_status"),
  planCode: text("plan_code"),
  planLabel: text("plan_label"),
  description: text("description").notNull(),
  cardBrand: text("card_brand"),
  cardLast4: text("card_last4"),
  paidAt: text("paid_at"),
  expiresAt: text("expires_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("portal_payments_user_id_idx").on(table.userId, table.createdAt),
  index("portal_payments_listing_id_idx").on(table.listingId, table.createdAt),
  uniqueIndex("portal_payments_provider_reference_idx").on(table.providerReference),
]);

export const portalInvoices = sqliteTable("portal_invoices", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull(),
  listingId: text("listing_id").notNull().unique(),
  invoiceNumber: text("invoice_number").notNull().unique(),
  listingTitle: text("listing_title").notNull(),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull().default(0),
  status: text("status").notNull().default("pending"),
  paymentMethod: text("payment_method"),
  issuedAt: text("issued_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  contractType: text("contract_type"),
  startsAt: text("starts_at"),
  endsAt: text("ends_at"),
  amountDefined: integer("amount_defined"),
}, (table) => [
  index("portal_invoices_user_id_idx").on(table.userId, table.issuedAt),
]);

export const portalLiveSessions = sqliteTable("portal_live_sessions", {
  id: text("id").primaryKey(), storeId: text("store_id").notNull(), userId: integer("user_id").notNull(),
  title: text("title").notNull(), description: text("description").notNull().default(""), status: text("status").notNull().default("live"),
  startedAt: text("started_at").notNull(), endedAt: text("ended_at"), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
}, (table) => [index("portal_live_sessions_status_idx").on(table.status, table.startedAt), index("portal_live_sessions_user_idx").on(table.userId, table.status)]);

export const portalLiveMessages = sqliteTable("portal_live_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }), sessionId: text("session_id").notNull(), senderKey: text("sender_key").notNull(),
  senderName: text("sender_name").notNull(), senderRole: text("sender_role").notNull().default("visitor"), message: text("message").notNull(), createdAt: text("created_at").notNull(),
}, (table) => [index("portal_live_messages_session_idx").on(table.sessionId, table.id)]);

export const portalLiveSignals = sqliteTable("portal_live_signals", {
  id: integer("id").primaryKey({ autoIncrement: true }), sessionId: text("session_id").notNull(), senderKey: text("sender_key").notNull(),
  recipientKey: text("recipient_key").notNull(), kind: text("kind").notNull(), payload: text("payload").notNull(), createdAt: text("created_at").notNull(),
}, (table) => [index("portal_live_signals_recipient_idx").on(table.sessionId, table.recipientKey, table.id)]);

export const portalVirtualStores = sqliteTable("portal_virtual_stores", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  type: text("type").notNull().default("general"),
  logoUrl: text("logo_url"),
  bannerUrl: text("banner_url"),
  offerBannerUrl:text("offer_banner_url"),
  purchaseMode:text("purchase_mode").notNull().default("classified"),
  primaryColor: text("primary_color").notNull().default("#d71920"),
  secondaryColor: text("secondary_color").notNull().default("#17191e"),
  description: text("description").notNull().default(""),
  planCode: text("plan_code").notNull().default("store-free"),
  adLimit: integer("ad_limit").notNull().default(50),
  integrationType: text("integration_type").notNull().default("manual"),
  feedUrl: text("feed_url"),
  partnerName: text("partner_name"),
  websiteUrl: text("website_url"),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  whatsapp: text("whatsapp").notNull().default(""),
  socialLinksJson: text("social_links_json").notNull().default("{}"),
  address: text("address").notNull().default(""),
  city: text("city").notNull().default(""),
  state: text("state").notNull().default(""),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
  planStartedAt: text("plan_started_at"),
  planEndsAt: text("plan_ends_at"),
  featuredLimit:integer("featured_limit").notNull().default(0),
  paymentVerified:integer("payment_verified").notNull().default(0),
  accessEnabled:integer("access_enabled",{mode:"boolean"}).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("portal_virtual_stores_type_idx").on(table.type, table.active, table.name),uniqueIndex("portal_virtual_stores_real_owner_idx").on(table.userId).where(sql`${table.isDemo}=0`),check("portal_virtual_stores_purchase_mode_check",sql`${table.purchaseMode} IN ('classified','affiliate')`)]);

export const portalStoreListings = sqliteTable("portal_store_listings", {
  id: text("id").primaryKey(),
  slug: text("slug"),
  storeId: text("store_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  subcategory: text("subcategory").notNull(),
  priceCents: integer("price_cents"),
  address: text("address").notNull(),
  coverImage: text("cover_image").notNull(),
  imagesJson: text("images_json").notNull().default("[]"),
  attributesJson: text("attributes_json").notNull().default("{}"),
  externalUrl: text("external_url"),
  source: text("source").notNull().default("manual"),
  featured: integer("featured", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("portal_store_listings_store_idx").on(table.storeId, table.status, table.createdAt), uniqueIndex("portal_store_listings_slug_idx").on(table.slug)]);

export const portalSupportTickets = sqliteTable("portal_support_tickets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const portalStoreRenewalRequests = sqliteTable("portal_store_renewal_requests", {
  id: text("id").primaryKey(),
  storeId: text("store_id").notNull(),
  userId: integer("user_id").notNull(),
  requestedPlanCode: text("requested_plan_code").notNull(),
  amountCents:integer("amount_cents"),paymentMethod:text("payment_method"),providerReference:text("provider_reference"),providerStatus:text("provider_status"),expiresAt:text("expires_at"),paidAt:text("paid_at"),periodStart:text("period_start"),periodEnd:text("period_end"),failureReason:text("failure_reason"),
  status: text("status").notNull().default("pending"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("portal_store_renewal_requests_store_idx").on(table.storeId, table.createdAt),uniqueIndex("portal_store_renewals_provider_idx").on(table.providerReference).where(sql`${table.providerReference} IS NOT NULL`)]);

export const portalListingContactEvents = sqliteTable("portal_listing_contact_events", {
  id: text("id").primaryKey(),
  listingId: text("listing_id").notNull(),
  ownerUserId: integer("owner_user_id").notNull(),
  actorKey: text("actor_key").notNull(),
  actorUserId: integer("actor_user_id"),
  eventType: text("event_type").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [
  uniqueIndex("portal_listing_contact_actor_idx").on(table.listingId, table.actorKey, table.eventType),
  index("portal_listing_contact_owner_idx").on(table.ownerUserId, table.createdAt),
]);

export const portalAnalyticsSessions = sqliteTable("portal_analytics_sessions", {
  id: text("id").primaryKey(),
  firstSeenAt: text("first_seen_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(),
  landingPath: text("landing_path").notNull(),
  currentPath: text("current_path").notNull(),
  deviceType: text("device_type").notNull(),
  pageviews: integer("pageviews").notNull().default(0),
}, (table) => [
  index("portal_analytics_sessions_last_seen_idx").on(table.lastSeenAt),
]);

export const portalAnalyticsPageviews = sqliteTable("portal_analytics_pageviews", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  path: text("path").notNull(),
  listingId: text("listing_id"),
  occurredAt: text("occurred_at").notNull(),
}, (table) => [
  index("portal_analytics_pageviews_occurred_idx").on(table.occurredAt),
  index("portal_analytics_pageviews_path_idx").on(table.path, table.occurredAt),
  index("portal_analytics_pageviews_listing_idx").on(table.listingId, table.occurredAt),
]);

export const portalChatConversations = sqliteTable("portal_chat_conversations", {
  id: text("id").primaryKey(),
  listingId: text("listing_id").notNull(),
  listingTitle: text("listing_title").notNull(),
  buyerUserId: integer("buyer_user_id").notNull(),
  sellerUserId: integer("seller_user_id").notNull(),
  status: text("status").notNull().default("active"),
  lastMessageAt: text("last_message_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("portal_chat_conversation_participants_idx").on(table.listingId, table.buyerUserId, table.sellerUserId),
  index("portal_chat_conversation_buyer_idx").on(table.buyerUserId, table.lastMessageAt),
  index("portal_chat_conversation_seller_idx").on(table.sellerUserId, table.lastMessageAt),
]);

export const portalChatMessages = sqliteTable("portal_chat_messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  senderUserId: integer("sender_user_id").notNull(),
  body: text("body").notNull(),
  readAt: text("read_at"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("portal_chat_messages_conversation_idx").on(table.conversationId, table.createdAt),
  index("portal_chat_messages_unread_idx").on(table.conversationId, table.readAt),
]);

export const portalAiChatSessions = sqliteTable("portal_ai_chat_sessions", {
  id: text("id").primaryKey(),
  ipAddress: text("ip_address").notNull(),
  userAgent: text("user_agent").notNull().default(""),
  customerUserId: integer("customer_user_id"),
  status: text("status").notNull().default("active"),
  consentAt: text("consent_at").notNull(),
  lastMessageAt: text("last_message_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("portal_ai_chat_sessions_last_message_idx").on(table.lastMessageAt),
  index("portal_ai_chat_sessions_customer_idx").on(table.customerUserId, table.lastMessageAt),
]);

export const portalAiChatMessages = sqliteTable("portal_ai_chat_messages", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  role: text("role").notNull(),
  body: text("body").notNull(),
  intent: text("intent"),
  metadataJson: text("metadata_json").notNull().default("{}"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("portal_ai_chat_messages_session_idx").on(table.sessionId, table.createdAt)]);

export const portalAiReviewJobs = sqliteTable("portal_ai_review_jobs", {
  id: text("id").primaryKey(),
  status: text("status").notNull(),
  total: integer("total").notNull().default(0),
  processed: integer("processed").notNull().default(0),
  changed: integer("changed").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const portalAiReviewQueue = sqliteTable("portal_ai_review_queue", {
  jobId: text("job_id").notNull(),
  listingId: text("listing_id").notNull(),
  source: text("source").notNull(),
  position: integer("position").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  currentCategory: text("current_category").notNull(),
  currentSubcategory: text("current_subcategory").notNull(),
  status: text("status").notNull().default("pending"),
}, (table) => [
  uniqueIndex("portal_ai_review_queue_job_listing_idx").on(table.jobId, table.listingId),
  index("portal_ai_review_queue_status_idx").on(table.jobId, table.status, table.position),
]);

export const portalAiReviewLogs = sqliteTable("portal_ai_review_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  jobId: text("job_id").notNull(),
  listingId: text("listing_id").notNull(),
  title: text("title").notNull(),
  oldCategory: text("old_category").notNull(),
  oldSubcategory: text("old_subcategory").notNull(),
  newCategory: text("new_category"),
  newSubcategory: text("new_subcategory"),
  status: text("status").notNull(),
  message: text("message").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("portal_ai_review_logs_job_idx").on(table.jobId, table.id)]);

export const portalListingAiOverrides = sqliteTable("portal_listing_ai_overrides", {
  listingId: text("listing_id").primaryKey(),
  category: text("category").notNull(),
  subcategory: text("subcategory").notNull(),
  confidence: integer("confidence").notNull(),
  reason: text("reason").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const portalImportJobs = sqliteTable("portal_import_jobs", {
  id: text("id").primaryKey(),
  sourceUrl: text("source_url").notNull(),
  status: text("status").notNull(),
  total: integer("total").notNull().default(0),
  processed: integer("processed").notNull().default(0),
  imported: integer("imported").notNull().default(0),
  updated: integer("updated").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const portalImportQueue = sqliteTable("portal_import_queue", {
  jobId: text("job_id").notNull(),
  listingId: text("listing_id").notNull(),
  position: integer("position").notNull(),
  payloadJson: text("payload_json").notNull(),
  status: text("status").notNull().default("pending"),
}, (table) => [
  uniqueIndex("portal_import_queue_job_listing_idx").on(table.jobId, table.listingId),
  index("portal_import_queue_status_idx").on(table.jobId, table.status, table.position),
]);

export const portalImportLogs = sqliteTable("portal_import_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  jobId: text("job_id").notNull(),
  listingId: text("listing_id").notNull(),
  title: text("title").notNull(),
  category: text("category"),
  subcategory: text("subcategory"),
  status: text("status").notNull(),
  message: text("message").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("portal_import_logs_job_idx").on(table.jobId, table.id)]);

export const portalNewsletterSubscribers = sqliteTable("portal_newsletter_subscribers", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  status: text("status").notNull().default("active"),
  source: text("source").notNull().default("site_popup"),
  unsubscribeToken: text("unsubscribe_token").notNull().unique(),
  consentAt: text("consent_at").notNull(),
  welcomeSentAt: text("welcome_sent_at"),
  unsubscribedAt: text("unsubscribed_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  index("portal_newsletter_subscribers_status_idx").on(table.status, table.createdAt),
]);

export const portalNewsletterCampaigns = sqliteTable("portal_newsletter_campaigns", {
  id: text("id").primaryKey(),
  subject: text("subject").notNull(),
  preheader: text("preheader").notNull().default(""),
  heading: text("heading").notNull().default(""),
  intro: text("intro").notNull().default(""),
  html: text("html").notNull(),
  status: text("status").notNull().default("draft"),
  recipientCount: integer("recipient_count").notNull().default(0),
  sentCount: integer("sent_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  createdAt: text("created_at").notNull(),
  sentAt: text("sent_at"),
}, (table) => [index("portal_newsletter_campaigns_created_idx").on(table.createdAt)]);

export const portalLegalPublications = sqliteTable("portal_legal_publications", {
  id: text("id").primaryKey(),
  source: text("source").notNull().default("manual"),
  sourceId: text("source_id"),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  filename: text("filename").notNull(),
  pdfUrl: text("pdf_url").notNull(),
  pdfKey: text("pdf_key"),
  originalPdfUrl: text("original_pdf_url"),
  imagesJson: text("images_json").notNull().default("[]"),
  sourcePostUrl: text("source_post_url"),
  publishedAt: text("published_at").notNull(),
  status: text("status").notNull().default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [
  uniqueIndex("portal_legal_publications_source_idx").on(table.source, table.sourceId),
  index("portal_legal_publications_published_idx").on(table.status, table.publishedAt),
]);

export const portalNewsComments = sqliteTable("portal_news_comments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  postSlug: text("post_slug").notNull(),
  name: text("name").notNull(),
  comment: text("comment").notNull(),
  status: text("status").notNull().default("pending"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("portal_news_comments_post_idx").on(table.postSlug, table.status, table.createdAt)]);

export const portalAiCallCampaigns = sqliteTable("portal_ai_call_campaigns", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull(),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  customerPhone: text("customer_phone").notNull(),
  offerType: text("offer_type").notNull(),
  prompt: text("prompt").notNull(),
  script: text("script").notNull(),
  audioKey: text("audio_key").notNull(),
  audioMimeType: text("audio_mime_type").notNull().default("audio/wav"),
  createdAt: text("created_at").notNull(),
}, (table) => [
  index("portal_ai_call_campaigns_created_idx").on(table.createdAt),
  index("portal_ai_call_campaigns_user_idx").on(table.userId, table.createdAt),
]);

// The legacy banner tables remain untouched for historical preservation.
export const portalBannersPro = sqliteTable("portal_banners_pro", {
 id:text("id").primaryKey(),payload:text("payload").notNull(),status:text("status").notNull(),
 startAt:text("start_at").notNull(),endAt:text("end_at"),deletedAt:text("deleted_at"),
 createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull(),
},t=>[index("portal_banners_pro_schedule_idx").on(t.status,t.startAt,t.endAt)]);
export const portalBannerProPlacements=sqliteTable("portal_banner_pro_placements",{
 id:text("id").primaryKey(),bannerId:text("banner_id").notNull(),placement:text("placement").notNull(),device:text("device").notNull(),
},t=>[uniqueIndex("portal_banner_pro_placement_unique").on(t.bannerId,t.placement),index("portal_banner_pro_placement_lookup").on(t.placement,t.device,t.bannerId)]);
export const portalBannerProSessions=sqliteTable("portal_banner_pro_sessions",{
 id:text("id").primaryKey(),firstSeenAt:text("first_seen_at").notNull(),lastSeenAt:text("last_seen_at").notNull(),
});
export const portalBannerProEvents=sqliteTable("portal_banner_pro_events",{
 id:text("id").primaryKey(),bannerId:text("banner_id").notNull(),placement:text("placement").notNull(),device:text("device").notNull(),
 eventType:text("event_type").notNull(),sessionId:text("session_id").notNull(),pagePath:text("page_path").notNull(),createdAt:text("created_at").notNull(),
},t=>[index("portal_banner_pro_events_report_idx").on(t.bannerId,t.createdAt,t.eventType),index("portal_banner_pro_events_slot_idx").on(t.placement,t.device,t.createdAt)]);
export const portalBannerProArchive=sqliteTable("portal_banner_pro_archive",{
 id:text("id").primaryKey(),kind:text("kind").notNull(),payload:text("payload").notNull(),archivedAt:text("archived_at").notNull(),
});

export const portalPublicProfiles = sqliteTable('portal_public_profiles', {
 userId: integer('user_id').primaryKey(),
 payload: text('payload').notNull(),
 updatedAt: text('updated_at').notNull(),
 updatedBy: text('updated_by').notNull(),
});

// Backup metadata only; application records are never changed by exports.
export const backupHistory = sqliteTable('backup_history', {
 id: text('id').primaryKey(), type: text('type').notNull(), owner: text('owner').notNull(),
 status: text('status').notNull(), createdAt: text('created_at').notNull(),
 completedAt: text('completed_at'), filename: text('filename').notNull(),
 storagePath: text('storage_path'), sizeBytes: integer('size_bytes').notNull().default(0),
 recordCount: integer('record_count').notNull().default(0), fileCount: integer('file_count').notNull().default(0),
 progress: integer('progress').notNull().default(0), integrityHash: text('integrity_hash'),
 error: text('error'), metadata: text('metadata').notNull(), expiresAt: text('expires_at'),
 lockUntil: integer('lock_until').notNull().default(0), lockToken: text('lock_token'),
},t=>[index('backup_history_status_idx').on(t.status),index('backup_history_created_idx').on(t.createdAt)]);

// Editorial, externally linked offers, independent of classified listings.
export const portalDeals = sqliteTable("portal_deals", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  merchant: text("merchant").notNull(),
  sourceUrl: text("source_url").notNull(),
  sourceKey: text("source_key").notNull(),
  affiliateUrl: text("affiliate_url").notNull().default(""),
  imageUrl: text("image_url").notNull().default(""),
  priceCents: integer("price_cents"),
  priceNote: text("price_note").notNull().default(""),
  source: text("source").notNull().default("Manual"),
  status: text("status").notNull().default("pending"),
  foundAt: text("found_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  publishedAt: text("published_at"),
  userId: integer("user_id"),
  isDemo: integer("is_demo").notNull().default(0),
  highlightUntil: text("highlight_until"),
}, t => [uniqueIndex("portal_deals_source_key_idx").on(t.sourceKey), index("portal_deals_public_idx").on(t.status, t.publishedAt), index("portal_deals_advertiser_idx").on(t.userId,t.status,t.publishedAt), index("portal_deals_highlight_idx").on(t.status,t.highlightUntil)]);

export const portalLeads = sqliteTable("portal_leads", {
  id: text("id").primaryKey().notNull(),
  name: text("name").notNull(),
  email: text("email").notNull().default(""),
  whatsapp: text("whatsapp").notNull().default(""),
  notes: text("notes").notNull().default(""),
  status: text("status").notNull().default("novo"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  createdBy: text("created_by"),
  customerId: integer("customer_id"),
}, (table) => [index("portal_leads_status_updated").on(table.status,table.updatedAt)]);

export const portalLeadEvents = sqliteTable("portal_lead_events", {
 id: text("id").primaryKey().notNull(),
 leadId: text("lead_id").notNull(),
 eventType: text("event_type").notNull(),
 detail: text("detail").notNull(),
 actor: text("actor").notNull(),
 createdAt: text("created_at").notNull(),
}, table=>[index("portal_lead_events_lead_created").on(table.leadId,table.createdAt)]);

export const portalAdvertiserSlugs=sqliteTable("portal_advertiser_slugs",{
 slug:text("slug").primaryKey(),
 userId:integer("user_id").notNull(),
 isCurrent:integer("is_current").notNull().default(1),
},t=>[uniqueIndex("portal_advertiser_current_slug_idx").on(t.userId).where(sql`${t.isCurrent}=1`),index("portal_advertiser_slug_owner_idx").on(t.userId)]);

export const portalAdvertiserVerifications=sqliteTable("portal_advertiser_verifications",{
 userId:integer("user_id").primaryKey(),
 emailVerified:integer("email_verified").notNull().default(0),
 whatsappVerified:integer("whatsapp_verified").notNull().default(0),
 profileVerified:integer("profile_verified").notNull().default(0),
 emailFingerprint:text("email_fingerprint"),
 whatsappFingerprint:text("whatsapp_fingerprint"),
 profileFingerprint:text("profile_fingerprint"),
 updatedAt:text("updated_at").notNull(),
 updatedBy:text("updated_by").notNull(),
});

export const portalNewsArticles = sqliteTable("portal_news_articles", {
  id: integer("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  sourceKey: text("source_key").unique(),
  sourceSlug: text("source_slug"),
  sourceUrl: text("source_url").unique(),
  articleJson: text("article_json").notNull(),
  categoryKey: text("category_key").notNull().default(""),
  publishedAt: text("published_at").notNull(),
  modifiedAt: text("modified_at").notNull(),
  editorEditedAt: text("editor_edited_at"),
  deletedAt: text("deleted_at"),
}, (table) => [
  index("portal_news_articles_active_date_idx").on(table.deletedAt, table.publishedAt),
  index("portal_news_articles_category_date_idx").on(table.deletedAt, table.categoryKey, table.publishedAt),
]);

export const portalDealCategories = sqliteTable("portal_deal_categories",{
 id:text("id").primaryKey().notNull(),name:text("name").notNull(),slug:text("slug").notNull().unique()
});
export const portalDealCatalog = sqliteTable("portal_deal_catalog",{
 dealId:text("deal_id").primaryKey().notNull(),slug:text("slug").notNull().unique(),description:text("description").notNull().default(""),productDescription:text("product_description").notNull().default(""),imagesJson:text("images_json").notNull().default("[]"),categoryId:text("category_id").notNull().default(""),portalCategoriesJson:text("portal_categories_json").notNull().default("[]"),showHome:integer("show_home",{mode:"boolean"}).notNull().default(true),showDetail:integer("show_detail",{mode:"boolean"}).notNull().default(false),showCategory:integer("show_category",{mode:"boolean"}).notNull().default(false),countdownEnabled:integer("countdown_enabled",{mode:"boolean"}).notNull().default(true),publishMode:text("publish_mode").notNull().default("direct"),accessCount:integer("access_count").notNull().default(0),deletedAt:text("deleted_at")
},t=>[index("portal_deal_catalog_category_idx").on(t.categoryId)]);
export const portalDealAccessEvents = sqliteTable("portal_deal_access_events",{
 eventId:text("event_id").primaryKey().notNull(),dealId:text("deal_id").notNull(),sessionId:text("session_id").notNull(),eventType:text("event_type").notNull(),occurredAt:text("occurred_at").notNull()
},t=>[index("portal_deal_access_deal_idx").on(t.dealId,t.sessionId,t.eventType)]);

export const portalReviews = sqliteTable("portal_reviews",{
 id:text("id").primaryKey().notNull(),targetKind:text("target_kind").notNull(),targetId:text("target_id").notNull(),targetTitle:text("target_title").notNull(),targetUrl:text("target_url").notNull(),userId:integer("user_id").notNull(),authorName:text("author_name").notNull(),rating:integer("rating").notNull(),comment:text("comment").notNull(),status:text("status").notNull().default("pending"),revision:text("revision").notNull(),createdAt:text("created_at").notNull(),updatedAt:text("updated_at").notNull(),moderatedAt:text("moderated_at"),moderatedBy:integer("moderated_by"),reason:text("reason")
},t=>[check("portal_reviews_rating_check",sql`${t.rating} BETWEEN 1 AND 5`),uniqueIndex("portal_reviews_user_target_idx").on(t.targetKind,t.targetId,t.userId),index("portal_reviews_target_status_idx").on(t.targetKind,t.targetId,t.status,t.createdAt),index("portal_reviews_status_idx").on(t.status,t.createdAt)]);
export const portalReviewMedia = sqliteTable("portal_review_media",{
 id:text("id").primaryKey().notNull(),reviewId:text("review_id").notNull(),objectKey:text("object_key").notNull().unique(),contentType:text("content_type").notNull(),size:integer("size").notNull(),kind:text("kind").notNull(),position:integer("position").notNull()
},t=>[index("portal_review_media_review_idx").on(t.reviewId,t.position)]);

export const portalVideoClickEvents = sqliteTable("portal_video_click_events",{
 eventId:text("event_id").primaryKey().notNull(),listingId:text("listing_id").notNull(),eventType:text("event_type").notNull(),contactField:text("contact_field"),occurredAt:text("occurred_at").notNull()
},t=>[index("portal_video_click_listing_idx").on(t.listingId,t.occurredAt)]);

export const portalStoreImportStaging=sqliteTable("portal_store_import_staging",{importId:text("import_id").notNull(),id:text("id").notNull(),payload:text("payload").notNull(),createdAt:text("created_at").notNull()},t=>[primaryKey({columns:[t.importId,t.id]})]);

export const portalUserHistory=sqliteTable("portal_user_history",{
 id:text("id").primaryKey().notNull(),userId:integer("user_id").notNull(),eventType:text("event_type").notNull(),detail:text("detail").notNull(),actor:text("actor").notNull(),createdAt:text("created_at").notNull(),
},t=>[index("portal_user_history_owner_created_idx").on(t.userId,t.createdAt,t.id)]);

export const portalListingClickEvents=sqliteTable("portal_listing_click_events",{
 eventId:text("event_id").primaryKey().notNull(),listingId:text("listing_id").notNull(),occurredAt:text("occurred_at").notNull(),
},t=>[index("portal_listing_click_listing_idx").on(t.listingId,t.occurredAt)]);

// Public social auth: transient flows/grants are never portable; durable identity mappings are app scoped.
export const portalSocialAuthFlows=sqliteTable("portal_social_auth_flows",{stateHash:text("state_hash").primaryKey(),browserHash:text("browser_hash").notNull(),provider:text("provider").notNull(),clientId:text("client_id").notNull(),verifier:text("verifier").notNull(),nonce:text("nonce").notNull(),returnTo:text("return_to").notNull(),expiresAt:text("expires_at").notNull()},t=>[index("portal_social_flows_expiry_idx").on(t.expiresAt)]);
export const portalSocialIdentities=sqliteTable("portal_social_identities",{provider:text("provider").notNull(),clientId:text("client_id").notNull(),subject:text("subject").notNull(),userId:integer("user_id").notNull(),createdAt:text("created_at").notNull()},t=>[primaryKey({columns:[t.provider,t.clientId,t.subject]}),uniqueIndex("portal_social_identity_user_idx").on(t.provider,t.clientId,t.userId)]);
export const portalSocialAuthGrants=sqliteTable("portal_social_auth_grants",{tokenHash:text("token_hash").primaryKey(),provider:text("provider").notNull(),clientId:text("client_id").notNull(),subject:text("subject").notNull(),email:text("email").notNull(),name:text("name").notNull(),authoritativeEmail:integer("authoritative_email").notNull(),returnTo:text("return_to").notNull(),mode:text("mode").notNull(),pendingId:text("pending_id"),emailCodeHash:text("email_code_hash"),attempts:integer("attempts").notNull().default(0),busy:integer("busy").notNull().default(0),expiresAt:text("expires_at").notNull()},t=>[index("portal_social_grants_expiry_idx").on(t.expiresAt),uniqueIndex("portal_social_grants_identity_idx").on(t.provider,t.clientId,t.subject)]);
export const portalSocialLinkAttempts=sqliteTable("portal_social_link_attempts",{attemptKey:text("attempt_key").primaryKey(),attempts:integer("attempts").notNull(),expiresAt:text("expires_at").notNull()});

// Own administrator presentation only; login credentials and privileges remain in portal_admins.
export const portalAdminProfiles=sqliteTable("portal_admin_profiles",{adminId:integer("admin_id").primaryKey().references(()=>portalAdmins.id,{onDelete:"cascade"}),displayName:text("display_name").notNull().default(""),photoKey:text("photo_key"),photoType:text("photo_type"),photoSize:integer("photo_size"),updatedAt:text("updated_at").notNull()});
