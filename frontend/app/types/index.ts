export interface ApiErrorDetail {
  code: string
  message: string
  details: Record<string, unknown> | null
}

export interface ApiErrorEnvelope {
  success: false
  error: ApiErrorDetail
}

export interface PaginatedResponse<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface CustomerProfile {
  id: number
  phone: string
  full_name: string
  birth_date: string | null
  subscription_code: string | null
  subscription_issued_at: string | null
  is_blocked: boolean
  is_staff?: boolean
  is_superuser?: boolean
  date_joined: string
  created_at: string
}

export interface CustomerProfileUpdatePayload {
  full_name?: string
  birth_date?: string | null
}

export type CustomerNotificationKind =
  | 'ORDER_PAID'
  | 'ORDER_READY'
  | 'ORDER_PREP_TIME_CHANGED'
  | 'ORDER_CANCELED'
  | 'ORDER_REFUNDED'
  | 'PROMO'
  | 'SYSTEM'

export interface CustomerNotification {
  id: number
  kind: CustomerNotificationKind
  title: string
  message: string
  order_id: number | null
  is_read: boolean
  read_at: string | null
  created_at: string
}

export interface NotificationUnreadCountResponse {
  unread_count: number
}

export interface NotificationReadAllResponse {
  updated_count: number
}

export interface FavoriteProductResponse {
  product_id: number
  is_favorite: boolean
}

export interface OTPRequestPayload {
  phone: string
}

export interface OTPRequestResponse {
  message: string
  expires_in: number
  dev_code?: string
}

export interface OTPVerifyPayload {
  phone: string
  code: string
}

export interface OTPVerifyResponse {
  user: CustomerProfile
  access: string
  refresh: string
}

export interface TokenRefreshResponse {
  access: string
  refresh: string
}

export interface CustomerAddress {
  id: number
  title: string
  address_text: string
  recipient_name: string
  recipient_phone: string
  is_out_of_zone: boolean
  is_default: boolean
  created_at: string
  updated_at: string
}

export interface CustomerAddressPayload {
  title?: string
  address_text: string
  recipient_name?: string
  recipient_phone?: string
  is_out_of_zone?: boolean
  is_default?: boolean
  replace_address_id?: number
}

export type StaffRole = 'KITCHEN' | 'CASHIER' | 'MANAGER'

export interface StaffProfile {
  id: number
  phone: string
  full_name: string
  is_staff: boolean
  is_superuser: boolean
  staff_role: StaffRole
  date_joined: string
}

export interface StaffLoginPayload {
  phone: string
  password: string
}

export interface StaffLoginResponse {
  user: StaffProfile
  csrf_token: string
}

export interface StaffListRow {
  id: number
  phone: string
  full_name: string
  staff_role: StaffRole
  is_active: boolean
  is_blocked: boolean
  is_superuser: boolean
  last_login: string | null
  date_joined: string
}

export interface StaffListParams {
  limit?: number
  offset?: number
}

export interface StaffCreatePayload {
  phone: string
  full_name?: string
  password: string
  staff_role?: StaffRole
  confirm_promotion?: boolean
}

export interface StaffUpdatePayload {
  full_name?: string
  staff_role?: StaffRole
  is_active?: boolean
  is_blocked?: boolean
}

export interface StaffPasswordResetPayload {
  new_password: string
}

export interface ChangePasswordPayload {
  current_password: string
  new_password: string
}

export interface AuditLogEntry {
  id: number
  actor_id: number | null
  actor_phone_snapshot: string
  action: string
  target_type: string
  target_id: string
  summary: string
  changes: Record<string, unknown>
  ip_address: string | null
  created_at: string
}

export interface AuditLogListParams {
  action?: string
  target_type?: string
  target_id?: string
  actor_id?: number
  date_from?: string
  date_to?: string
  limit?: number
  offset?: number
}

export interface CustomerListRow {
  id: number
  phone: string
  full_name: string
  is_blocked: boolean
  is_active: boolean
  subscription_code: string | null
  subscription_issued_at: string | null
  paid_orders_count: number
  total_spent: number
  avg_orders_per_month: number
  active_rewards_count: number
  date_joined: string
  created_at: string
}

export interface CustomerListParams {
  search?: string
  is_blocked?: boolean
  has_subscription?: boolean
  min_orders?: number
  max_orders?: number
  min_total_spent?: number
  min_avg_orders_per_month?: number
  min_aov?: number
  product_id?: number
  min_product_purchases?: number
  inactive_days?: number
  limit?: number
  offset?: number
}

export interface CustomerAddressBackoffice {
  id: number
  title: string
  address_text: string
  recipient_name: string
  recipient_phone: string
  is_out_of_zone: boolean
  is_default: boolean
  created_at: string
}

export interface CustomerNote {
  id: number
  text: string
  author_phone: string | null
  created_at: string
}

export interface CustomerOrderSummary {
  id: number
  daily_number: number | null
  status: OrderStatus
  payment_status: PaymentStatus
  delivery_type: DeliveryType
  total_amount: number
  created_at: string
}

export interface Customer360Detail {
  id: number
  phone: string
  full_name: string
  is_blocked: boolean
  is_active: boolean
  subscription_code: string | null
  subscription_issued_at: string | null
  date_joined: string
  created_at: string
  addresses: CustomerAddressBackoffice[]
  notes: CustomerNote[]
  recent_orders: CustomerOrderSummary[]
  orders_count: number
  completed_orders_count: number
  lifetime_value: number
  paid_orders_count: number
  total_spent: number
  avg_orders_per_month: number
  active_rewards_count: number
  last_order_at: string | null
}

export interface CustomerUpdatePayload {
  full_name?: string
  is_blocked?: boolean
  is_active?: boolean
}

export interface RestaurantStatus {
  is_open: boolean
  is_temporarily_closed: boolean
  open_time: string
  close_time: string
  support_phone: string
  in_zone_delivery_fee: number
  out_zone_delivery_fee: number
  min_delivery_order_amount: number
  packaging_fee: number
  prep_time_buffer_minutes: number
  subscription_min_orders: number
}

export interface RestaurantSettings {
  open_time: string
  close_time: string
  support_phone: string
  is_temporarily_closed: boolean
  in_zone_delivery_fee: number
  out_zone_delivery_fee: number
  min_delivery_order_amount: number
  packaging_fee: number
  prep_time_buffer_minutes: number
  subscription_min_orders: number
  updated_at: string
}

export type SiteSectionKey =
  | 'hero'
  | 'header'
  | 'footer'
  | 'announcement'
  | 'lucky_wheel'
  | 'about_us'

export interface SocialLinkItem {
  label: string
  url: string
}

export interface HeroSectionContent {
  title: string
  subtitle: string
  cta_text: string
  cta_link: string
  background_image_url: string
}

export interface HeaderSectionContent {
  logo_url: string
  restaurant_name: string
  tagline: string
  phone: string
  social_links: SocialLinkItem[]
}

export interface FooterSectionContent {
  copyright_text: string
  address: string
  phone: string
  working_hours_text: string
  social_links: SocialLinkItem[]
}

export interface AnnouncementSectionContent {
  text: string
  is_active: boolean
  link: string
}

export interface LuckyWheelSectionContent {
  title: string
  subtitle: string
  is_active: boolean
}

export interface AboutUsSectionContent {
  title: string
  body: string
  image_url: string
}

export interface SiteSectionsMap {
  hero: HeroSectionContent
  header: HeaderSectionContent
  footer: FooterSectionContent
  announcement: AnnouncementSectionContent
  lucky_wheel: LuckyWheelSectionContent
  about_us: AboutUsSectionContent
}

export type MediaAssetKind = 'logo' | 'banner' | 'gallery'

export interface MediaAssetPublic {
  kind: MediaAssetKind
  title: string
  alt_text: string
  url: string | null
}

export interface MediaAssetAdmin {
  id: number
  kind: MediaAssetKind
  title: string
  alt_text: string
  file: string
  webp_file: string | null
  created_at: string
}

export type ProductStatus = 'AVAILABLE' | 'OUT_OF_STOCK' | 'HIDDEN'

export interface CategoryPublic {
  id: number
  name: string
  slug: string
  description: string
  image_url: string | null
}

export interface MenuProductPublic {
  id: number
  name: string
  slug: string
  description: string
  price: number
  compare_at_price: number | null
  discount_percent: number
  is_discounted: boolean
  status: ProductStatus
  is_main_dish: boolean
  prep_time_minutes: number
  image_url: string | null
}

export interface MenuCategoryPublic {
  id: number
  name: string
  slug: string
  description: string
  image_url: string | null
  products: MenuProductPublic[]
}

export interface StorefrontMenuResponse {
  categories: MenuCategoryPublic[]
}

export interface ProductAddOnPublic {
  addon_id: number
  name: string
  price: number
  min_quantity: number
  max_quantity: number
}

export interface ProductSummaryPublic {
  id: number
  name: string
  slug: string
  description: string
  price: number
  compare_at_price: number | null
  discount_percent: number
  is_discounted: boolean
  status: ProductStatus
  is_main_dish: boolean
  prep_time_minutes: number
  image_url: string | null
  category: CategoryPublic
}

export interface ProductDetailPublic extends ProductSummaryPublic {
  addons: ProductAddOnPublic[]
}

export interface ProductSuggestionPublic {
  id: number
  name: string
  slug: string
  price: number
  compare_at_price: number | null
  discount_percent: number
  status: ProductStatus
  image_url: string | null
}

export interface ProductSuggestionsResponse {
  results: ProductSuggestionPublic[]
  did_you_mean: string | null
}

export interface LuckyWheelProduct {
  id: number
  name: string
  slug: string
  price: number
  category_id: number
  image_url: string | null
}

export interface LuckyWheelResponse {
  products: LuckyWheelProduct[]
}

export interface UpsellProductPublic {
  id: number
  name: string
  slug: string
  price: number
  compare_at_price: number | null
  discount_percent: number
  status: ProductStatus
  image_url: string | null
  category_id: number
}

export interface UpsellResponse {
  products: UpsellProductPublic[]
}

export type ProductSortChoice =
  | 'relevance'
  | 'popularity'
  | 'default'
  | 'newest'
  | 'oldest'
  | 'price_asc'
  | 'price_desc'

export interface ProductSearchParams {
  q?: string
  category?: string
  category_id?: number
  min_price?: number
  max_price?: number
  available?: boolean
  discount?: boolean
  is_main_dish?: boolean
  sort?: ProductSortChoice
  limit?: number
  offset?: number
}

export interface ProductListResponse extends PaginatedResponse<ProductSummaryPublic> {
  did_you_mean?: string | null
}

export interface CategoryAdmin {
  id: number
  name: string
  slug: string
  description: string
  image_url: string | null
  webp_image_url: string | null
  display_order: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface CategoryWritePayload {
  name: string
  slug: string
  description?: string
  display_order?: number
  is_active?: boolean
}

export interface AddOnAdmin {
  id: number
  name: string
  price: number
  is_available: boolean
  created_at: string
  updated_at: string
}

export interface AddOnWritePayload {
  name: string
  price: number
  is_available?: boolean
}

export interface AddonLinkInput {
  addon_id: number
  min_quantity: number
  max_quantity: number
}

export interface ProductAddOnAdmin {
  addon_id: number
  name: string
  price: number
  is_available: boolean
  min_quantity: number
  max_quantity: number
}

export interface ProductAdmin {
  id: number
  category: CategoryAdmin
  name: string
  slug: string
  description: string
  image_url: string | null
  webp_image_url: string | null
  price: number
  compare_at_price: number | null
  discount_percent: number
  status: ProductStatus
  is_main_dish: boolean
  prep_time_minutes: number
  display_order: number
  created_at: string
  updated_at: string
}

export interface ProductDetailAdmin extends ProductAdmin {
  addons: ProductAddOnAdmin[]
}

export interface ProductWritePayload {
  name: string
  slug: string
  category_id: number
  description?: string
  price: number
  compare_at_price?: number | null
  status?: ProductStatus
  is_main_dish?: boolean
  prep_time_minutes?: number
  display_order?: number
  addons?: AddonLinkInput[]
}

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PROCESSING'
  | 'READY'
  | 'COMPLETED'
  | 'CANCELED'

export type PaymentStatus =
  | 'UNPAID'
  | 'PAID'
  | 'AWAITING_REFUND'
  | 'REFUNDED'

export type DeliveryType = 'PICKUP' | 'DELIVERY' | 'DINE_IN'

export type PaymentMethod = 'ONLINE' | 'CASH' | 'CARD_POS'

export interface OrderItemAddOnSnapshot {
  addon_id: number
  addon_name_snapshot: string
  unit_price_snapshot: number
  quantity: number
  line_total: number
}

export interface OrderItemSnapshot {
  id: number
  product_name_snapshot: string
  unit_price_snapshot: number
  quantity: number
  addons_total: number
  line_total: number
  is_reward_item: boolean
  addons: OrderItemAddOnSnapshot[]
}

export type CancellationStatusState =
  | 'NONE'
  | 'REQUESTED_PENDING_REVIEW'
  | 'APPROVED_AWAITING_REFUND'
  | 'APPROVED_REFUNDED'
  | 'REJECTED'
  | 'REJECTED_OR_COMPLETED'

export interface CancellationStatusInfo {
  can_request_cancellation: boolean
  state: CancellationStatusState
  message: string
}

export interface OrderRead {
  id: number
  daily_number: number | null
  status: OrderStatus
  payment_status: PaymentStatus
  delivery_type: DeliveryType
  delivery_address_snapshot: string
  delivery_recipient_name: string
  delivery_recipient_phone: string
  subtotal: number
  delivery_fee: number
  packaging_fee: number
  promo_code_snapshot: string
  discount_amount: number
  reward_title_snapshot: string
  reward_discount_amount: number
  total_amount: number
  prep_time_minutes: number
  expected_ready_at: string | null
  paid_at: string | null
  notes_to_kitchen: string
  expires_at: string | null
  canceled_at: string | null
  cancellation_reason: string
  cancellation_requested: boolean
  cancellation_request_reason: string
  cancellation_requested_at: string | null
  cancellation_status_info: CancellationStatusInfo
  refund_card_number?: string
  refund_tracking_code?: string
  refunded_at?: string | null
  created_at: string
  items: OrderItemSnapshot[]
}

export interface OrderCreateAddonPayload {
  addon_id: number
  quantity: number
}

export interface OrderCreateItemPayload {
  product_id: number
  quantity: number
  addons?: OrderCreateAddonPayload[]
}

export interface OrderCreatePayload {
  delivery_type: DeliveryType
  address_id?: number | null
  notes_to_kitchen?: string
  promo_code?: string | null
  customer_reward_id?: number | null
  items: OrderCreateItemPayload[]
}

export type PromoDiscountType = 'PERCENTAGE' | 'FIXED'

export interface ValidatePromoPayload {
  code: string
  subtotal: number
}

export interface ValidatePromoResponse {
  code: string
  discount_type: PromoDiscountType
  discount_value: number
  discount_amount: number
  subtotal: number
  discounted_subtotal: number
}

export interface PromoCodeAdmin {
  id: number
  code: string
  discount_type: PromoDiscountType
  discount_value: number
  max_discount_amount: number | null
  min_order_amount: number
  valid_from: string | null
  valid_until: string | null
  max_total_uses: number | null
  max_uses_per_customer: number
  first_order_only: boolean
  is_active: boolean
  usage_count: number
  created_at: string
  updated_at: string
}

export interface PromoCodeWritePayload {
  code: string
  discount_type: PromoDiscountType
  discount_value: number
  max_discount_amount?: number | null
  min_order_amount?: number
  valid_from?: string | null
  valid_until?: string | null
  max_total_uses?: number | null
  max_uses_per_customer?: number
  first_order_only?: boolean
  is_active?: boolean
}

export interface ReorderAddOn {
  addon_id: number
  name: string
  quantity: number
  unit_price: number
  line_total: number
}

export interface ReorderItem {
  product_id: number
  name: string
  quantity: number
  unit_price: number
  addons: ReorderAddOn[]
  line_total: number
}

export interface ReorderResponse {
  items: ReorderItem[]
  warnings: string[]
}

export interface OrderStreamToken {
  stream_token: string
  expires_in: number
}

export interface CustomerNoteSnapshot {
  text: string
  author_phone: string | null
  author_name: string | null
  created_at: string
}

export interface OrderCustomerSnapshot {
  id: number
  phone: string
  full_name: string
}

export interface OrderListBackoffice {
  id: number
  daily_number: number | null
  status: OrderStatus
  payment_status: PaymentStatus
  delivery_type: DeliveryType
  payment_method: PaymentMethod
  customer_phone: string
  customer_full_name: string
  customer_name: string
  guest_name: string
  guest_phone: string
  created_by_staff_phone: string | null
  total_amount: number
  prep_time_minutes: number
  expected_ready_at: string | null
  is_printed: boolean
  created_at: string
  paid_at: string | null
  cancellation_requested: boolean
}

export interface OrderDetailBackoffice {
  id: number
  daily_number: number | null
  daily_number_date: string | null
  status: OrderStatus
  payment_status: PaymentStatus
  delivery_type: DeliveryType
  payment_method: PaymentMethod
  delivery_address_snapshot: string
  delivery_recipient_name: string
  delivery_recipient_phone: string
  customer: OrderCustomerSnapshot | null
  customer_phone: string
  customer_name: string
  guest_name: string
  guest_phone: string
  created_by_staff_phone: string | null
  subtotal: number
  delivery_fee: number
  packaging_fee: number
  promo_code_snapshot: string
  discount_amount: number
  reward_title_snapshot: string
  reward_discount_amount: number
  total_amount: number
  prep_time_minutes: number
  expected_ready_at: string | null
  paid_at: string | null
  is_printed: boolean
  printed_at: string | null
  notes_to_kitchen: string
  expires_at: string | null
  canceled_at: string | null
  canceled_by_id: number | null
  cancellation_reason: string
  cancellation_requested: boolean
  cancellation_request_reason: string
  cancellation_requested_at: string | null
  cancellation_rejected: boolean
  cancellation_rejection_reason: string
  refund_card_number: string
  refund_tracking_code: string
  refunded_at: string | null
  refunded_by_phone: string | null
  created_at: string
  items: OrderItemSnapshot[]
  customer_notes: CustomerNoteSnapshot[]
}

export interface LiveOrderBackoffice {
  id: number
  daily_number: number | null
  status: OrderStatus
  delivery_type: DeliveryType
  payment_method: PaymentMethod
  customer_phone: string
  customer_name: string
  guest_name: string
  guest_phone: string
  created_by_staff_phone: string | null
  delivery_address_snapshot: string
  reward_title_snapshot: string
  reward_discount_amount: number
  total_amount: number
  prep_time_minutes: number
  expected_ready_at: string | null
  paid_at: string | null
  is_printed: boolean
  printed_at: string | null
  notes_to_kitchen: string
  cancellation_requested: boolean
  cancellation_request_reason: string
  cancellation_requested_at: string | null
  created_at: string
  items: OrderItemSnapshot[]
  customer_notes: CustomerNoteSnapshot[]
}

export interface PosOrderAddOnPayload {
  addon_id: number
  quantity: number
}

export interface PosOrderItemPayload {
  product_id: number
  quantity: number
  addons?: PosOrderAddOnPayload[]
}

export interface PosOrderCreatePayload {
  delivery_type: DeliveryType
  payment_method: PaymentMethod
  customer_phone?: string | null
  guest_name?: string
  guest_phone?: string
  delivery_address_text?: string
  address_id?: number | null
  is_out_of_zone?: boolean
  notes_to_kitchen?: string
  promo_code?: string | null
  customer_reward_id?: number | null
  items: PosOrderItemPayload[]
}

export interface ReceiptAddOn {
  addon_name: string
  quantity: number
  unit_price?: number
  line_total?: number
}

export interface KitchenTicketItem {
  name: string
  quantity: number
  is_reward_item: boolean
  addons: ReceiptAddOn[]
}

export interface CustomerReceiptItem {
  name: string
  quantity: number
  unit_price: number
  addons_total: number
  line_total: number
  is_reward_item: boolean
  addons: ReceiptAddOn[]
}

export interface KitchenTicket {
  daily_number: number | null
  order_id: number
  delivery_type: DeliveryType
  paid_at: string | null
  notes_to_kitchen: string
  items: KitchenTicketItem[]
}

export interface CustomerReceipt {
  daily_number: number | null
  order_id: number
  delivery_type: DeliveryType
  payment_method: PaymentMethod
  customer_phone: string
  customer_subscription_code: string | null
  delivery_address_snapshot: string
  items: CustomerReceiptItem[]
  subtotal: number
  delivery_fee: number
  packaging_fee: number
  promo_code_snapshot: string
  discount_amount: number
  reward_title_snapshot: string
  reward_discount_amount: number
  total_amount: number
  paid_at: string | null
}

export interface OrderReceipt {
  order_id: number
  daily_number: number | null
  delivery_type: DeliveryType
  payment_method: PaymentMethod
  customer_phone: string
  customer_name: string
  customer_subscription_code: string | null
  paid_at: string | null
  kitchen_ticket: KitchenTicket
  customer_receipt: CustomerReceipt
}

export type AnalyticsPeriod = 'today' | '7d' | '30d' | 'custom'

export interface SalesAnalyticsParams {
  period?: AnalyticsPeriod
  date_from?: string
  date_to?: string
}

export interface TopProductStat {
  product_id: number
  product_name: string
  quantity: number
  revenue: number
}

export interface LeastSellingProductStat {
  id: number
  name: string
  quantity_sold: number
}

export interface PeakHourStat {
  hour: number
  order_count: number
  revenue: number
}

export interface DailyTrendStat {
  date: string
  order_count: number
  revenue: number
}

export interface SalesAnalyticsResponse {
  period: AnalyticsPeriod
  date_from: string
  date_to: string
  gross_sales: number
  refunded_count: number
  refunded_amount: number
  net_sales: number
  paid_orders_count: number
  average_order_value: number
  total_delivery_fees: number
  total_packaging_fees: number
  total_discounts: number
  top_products: TopProductStat[]
  least_selling_products: LeastSellingProductStat[]
  peak_hours: PeakHourStat[]
  daily_trend: DailyTrendStat[]
}

// ---------------------------------------------------------------------------
// Finance — daily expenses
// ---------------------------------------------------------------------------
export type ExpenseCategory =
  | 'INGREDIENTS'
  | 'SALARIES'
  | 'DELIVERY'
  | 'RENT_UTILITIES'
  | 'OTHER'

export interface ExpenseAdmin {
  id: number
  title: string
  category: ExpenseCategory
  amount: number
  expense_date: string
  notes: string
  recorded_by_phone: string | null
  recorded_by_name: string | null
  created_at: string
  updated_at: string
}

export interface ExpenseWritePayload {
  title: string
  category?: ExpenseCategory
  amount: number
  expense_date?: string
  notes?: string
}

export interface ExpenseListParams {
  category?: ExpenseCategory | ''
  date_from?: string
  date_to?: string
  search?: string
  limit?: number
  offset?: number
}

export interface ExpenseListResponse extends PaginatedResponse<ExpenseAdmin> {
  total_filtered_amount: number
}

// ---------------------------------------------------------------------------
// Finance — reconciliation, profit & loss
// ---------------------------------------------------------------------------
export interface PaymentMethodTotal {
  count: number
  amount: number
}

export type PaymentMethodBreakdown = Record<PaymentMethod, PaymentMethodTotal>

export interface ReconciliationOrderRow {
  id: number
  daily_number: number | null
  customer_phone: string
  total_amount: number
  status: OrderStatus
  payment_status: PaymentStatus
  refund_card_number: string
  refund_tracking_code: string
  refunded_by_phone: string | null
  refunded_at: string | null
  canceled_at: string | null
}

export interface CollectedBreakdown {
  subtotal: number
  delivery_fee: number
  packaging_fee: number
  promo_discount: number
  reward_discount: number
}

export interface DailyReconciliationResponse {
  date: string
  collected_today_count: number
  collected_today_amount: number
  collected_breakdown: CollectedBreakdown
  by_payment_method: PaymentMethodBreakdown
  refunded_today_count: number
  refunded_today_amount: number
  refunded_orders: ReconciliationOrderRow[]
  net_today_amount: number
  expenses_today_count: number
  expenses_today_amount: number
  net_operating_balance: number
  awaiting_refund_count: number
  awaiting_refund_total_amount: number
  awaiting_refund_orders: ReconciliationOrderRow[]
  unpaid_canceled_today_count: number
}

export interface RevenueBreakdown {
  subtotal: number
  delivery_fees: number
  packaging_fees: number
  promo_discounts: number
  reward_discounts: number
}

export interface ExpenseCategoryTotal {
  count: number
  amount: number
}

export type ExpensesByCategory = Record<ExpenseCategory, ExpenseCategoryTotal>

export interface ProfitLossResponse {
  period: AnalyticsPeriod
  date_from: string
  date_to: string
  gross_revenue: number
  revenue_by_payment_method: PaymentMethodBreakdown
  refunded_count: number
  refunded_amount: number
  net_revenue: number
  breakdown: RevenueBreakdown
  total_expenses: number
  expenses_by_category: ExpensesByCategory
  net_profit: number
}

export type ProfitLossSeriesGranularity = 'monthly' | 'daily'
export type ProfitLossSeriesPeriod = '7d' | '30d' | 'custom'

export interface ProfitLossSeriesParams {
  granularity?: ProfitLossSeriesGranularity
  months?: number
  period?: ProfitLossSeriesPeriod
  date_from?: string
  date_to?: string
}

export interface ProfitLossSeriesPoint {
  label: string
  date_from: string
  date_to: string
  gross_revenue: number
  refunded_amount: number
  net_revenue: number
  total_expenses: number
  net_profit: number
  orders_count: number
}

export interface ProfitLossSeriesSummary {
  gross_revenue: number
  refunded_amount: number
  net_revenue: number
  total_expenses: number
  net_profit: number
  orders_count: number
}

export interface ProfitLossSeriesResponse {
  granularity: ProfitLossSeriesGranularity
  date_from: string
  date_to: string
  summary: ProfitLossSeriesSummary
  series: ProfitLossSeriesPoint[]
}

// ---------------------------------------------------------------------------
// Cash drawer shifts
// ---------------------------------------------------------------------------
export type CashShiftStatus = 'OPEN' | 'CLOSED'

export interface CashShiftAdmin {
  id: number
  status: CashShiftStatus
  opened_by_phone: string
  opened_by_name: string
  closed_by_phone: string | null
  closed_by_name: string | null
  opened_at: string
  closed_at: string | null
  opening_float: number
  expected_cash: number
  expected_card_pos: number
  online_sales_total: number
  actual_cash_counted: number | null
  actual_card_pos_counted: number | null
  cash_discrepancy: number | null
  card_pos_discrepancy: number | null
  closing_notes: string
  created_at: string
  updated_at: string
}

export interface ActiveCashShift {
  id: number
  status: CashShiftStatus
  opened_by_phone: string
  opened_by_name: string
  opened_at: string
  opening_float: number
  running_cash_sales: number
  running_expected_cash: number
  running_card_pos_sales: number
  running_online_sales: number
  paid_orders_count: number
}

export interface CurrentCashShiftResponse {
  active_shift: ActiveCashShift | null
}

export interface CashShiftListParams {
  status?: CashShiftStatus | ''
  date_from?: string
  date_to?: string
  limit?: number
  offset?: number
}

export interface ShiftOpenPayload {
  opening_float?: number
}

export interface ShiftClosePayload {
  actual_cash_counted: number
  actual_card_pos_counted: number
  closing_notes?: string
}

export interface CsvExportFile {
  filename: string
  content: string
}

export interface OrderStreamEvent {
  event_type: string
  order_id: number
  daily_number?: number | null
  status?: OrderStatus
  payment_status?: PaymentStatus
  expected_ready_at?: string | null
  cancellation_requested?: boolean
  notification_id?: number
  kind?: CustomerNotificationKind
  title?: string
  message?: string
  is_read?: boolean
  created_at?: string
  timestamp: string
}

export type RewardType =
  | 'FREE_DELIVERY'
  | 'PERCENTAGE_DISCOUNT'
  | 'FIXED_DISCOUNT'
  | 'PRODUCT_DISCOUNT'
  | 'FREE_PRODUCT'

export type RewardDiscountType = 'PERCENTAGE' | 'FIXED'

export type RewardState =
  | 'AVAILABLE'
  | 'NOT_STARTED'
  | 'EXPIRED'
  | 'USED'
  | 'INACTIVE'

export interface RewardTemplateAdmin {
  id: number
  title: string
  description: string
  reward_type: RewardType
  discount_type: RewardDiscountType
  discount_value: number
  max_discount_amount: number | null
  target_product: number | null
  target_product_name: string | null
  free_quantity: number
  min_order_amount: number
  default_duration_days: number
  default_max_uses: number | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface RewardTemplateWritePayload {
  title: string
  description?: string
  reward_type: RewardType
  discount_type?: RewardDiscountType
  discount_value?: number
  max_discount_amount?: number | null
  target_product?: number | null
  free_quantity?: number
  min_order_amount?: number
  default_duration_days?: number
  default_max_uses?: number | null
  is_active?: boolean
}

export interface CustomerRewardBackoffice {
  id: number
  customer_id: number
  template_id: number
  template_title: string
  description: string
  reward_type: RewardType
  discount_value: number
  target_product_id: number | null
  target_product_name: string | null
  free_quantity: number
  min_order_amount: number
  valid_from: string
  valid_until: string
  max_uses: number | null
  uses_count: number
  is_active: boolean
  state: RewardState
  is_usable: boolean
  assigned_by_phone: string | null
  created_at: string
}

export interface CustomerRewardStorefront {
  id: number
  template_id: number
  template_title: string
  description: string
  reward_type: RewardType
  discount_type: RewardDiscountType
  discount_value: number
  max_discount_amount: number | null
  target_product_id: number | null
  target_product_name: string | null
  free_quantity: number
  min_order_amount: number
  valid_from: string
  valid_until: string
  max_uses: number | null
  uses_count: number
  is_active: boolean
  state: RewardState
  created_at: string
}

export interface RewardAssignPayload {
  template_id: number
  customer_ids?: number[]
  filters?: Omit<CustomerListParams, 'limit' | 'offset'>
  duration_days?: number
  max_uses?: number | null
  send_sms?: boolean
}

export interface RewardAssignResponse {
  created_count: number
  valid_until: string
}

export interface PreviewRewardPayload {
  customer_reward_id: number
  delivery_type: DeliveryType
  address_id?: number | null
  promo_code?: string | null
  items: OrderCreateItemPayload[]
}

export interface PreviewRewardFreeItem {
  product_id: number
  name: string
  quantity: number
  unit_price: number
  line_total: number
}

export interface PreviewRewardResponse {
  customer_reward_id: number
  title: string
  reward_type: RewardType
  subtotal: number
  promo_discount: number
  reward_discount: number
  delivery_discount_amount: number
  delivery_fee: number
  delivery_fee_estimated: boolean
  packaging_fee: number
  total_amount: number
  free_item: PreviewRewardFreeItem | null
}

export interface OrderBackofficeListParams {
  status?: OrderStatus | ''
  payment_status?: PaymentStatus | ''
  delivery_type?: DeliveryType | ''
  payment_method?: PaymentMethod | ''
  search?: string
  date_from?: string
  date_to?: string
  customer_id?: number
  cancellation_requested?: boolean
  is_printed?: boolean
  limit?: number
  offset?: number
}

export interface RecordRefundPayload {
  card_number: string
  tracking_code: string
}

export type PaymentGatewayStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED'

export interface PaymentStartResponse {
  payment_url: string
  authority: string
  amount: number
}

export interface PaymentPublic {
  id: number
  order_id: number
  amount: number
  status: PaymentGatewayStatus
  ref_id: string
  verified_at: string | null
  created_at: string
}

export interface PaymentBackoffice {
  id: number
  order_id: number
  customer_phone: string
  amount: number
  status: PaymentGatewayStatus
  authority: string
  ref_id: string
  gateway_response_code: string
  gateway_response_message: string
  verified_at: string | null
  failed_at: string | null
  created_at: string
}

export interface CartItemAddOn {
  addon_id: number
  name: string
  price: number
  quantity: number
  min_quantity: number
  max_quantity: number
}

export interface CartProductSnapshot {
  id: number
  slug: string
  name: string
  price: number
  compare_at_price: number | null
  prep_time_minutes: number
  image_url: string | null
  status: ProductStatus
  category_id: number
}

export interface CartItem {
  id: string
  productId: number
  product: CartProductSnapshot
  quantity: number
  selectedAddons: CartItemAddOn[]
  unitPrice: number
  addonsTotal: number
  totalPrice: number
}
