import type {
  AddOnAdmin,
  AddOnWritePayload,
  AddonLinkInput,
  AnalyticsPeriod,
  AuditLogEntry,
  AuditLogListParams,
  CancellationStatusInfo,
  CancellationStatusState,
  CashShiftAdmin,
  CashShiftListParams,
  CategoryAdmin,
  CategoryPublic,
  CategoryWritePayload,
  ChangePasswordPayload,
  CollectedBreakdown,
  CurrentCashShiftResponse,
  Customer360Detail,
  CustomerAddress,
  CustomerAddressPayload,
  CustomerListParams,
  CustomerListRow,
  CustomerNote,
  CustomerNoteSnapshot,
  CustomerNotification,
  CustomerNotificationKind,
  CustomerProfile,
  CustomerProfileUpdatePayload,
  CustomerRewardBackoffice,
  CustomerRewardStorefront,
  CustomerUpdatePayload,
  CustomerReceiptItem,
  CsvExportFile,
  DailyReconciliationResponse,
  DailyTrendStat,
  DeliveryType,
  ExpenseAdmin,
  ExpenseCategory,
  ExpenseCategoryTotal,
  ExpenseListParams,
  ExpenseListResponse,
  ExpenseWritePayload,
  ExpensesByCategory,
  FavoriteProductResponse,
  KitchenTicketItem,
  LeastSellingProductStat,
  LiveOrderBackoffice,
  LuckyWheelProduct,
  LuckyWheelResponse,
  MediaAssetAdmin,
  MediaAssetKind,
  MediaAssetPublic,
  MenuCategoryPublic,
  MenuProductPublic,
  NotificationReadAllResponse,
  NotificationUnreadCountResponse,
  OTPRequestPayload,
  OTPRequestResponse,
  OTPVerifyPayload,
  OTPVerifyResponse,
  OrderBackofficeListParams,
  OrderCreateItemPayload,
  OrderCreatePayload,
  OrderCustomerSnapshot,
  OrderDetailBackoffice,
  OrderItemAddOnSnapshot,
  OrderItemSnapshot,
  OrderListBackoffice,
  OrderRead,
  OrderReceipt,
  OrderStreamEvent,
  PaginatedResponse,
  PaymentBackoffice,
  PaymentMethod,
  PaymentMethodBreakdown,
  PaymentMethodTotal,
  PaymentPublic,
  PaymentStartResponse,
  PeakHourStat,
  PreviewRewardFreeItem,
  PreviewRewardPayload,
  PreviewRewardResponse,
  ProductAdmin,
  ProductDetailAdmin,
  ProductDetailPublic,
  ProductListResponse,
  ProductSearchParams,
  ProductSuggestionPublic,
  ProductSuggestionsResponse,
  ProductSummaryPublic,
  ProductWritePayload,
  PosOrderCreatePayload,
  ProfitLossResponse,
  ProfitLossSeriesParams,
  ProfitLossSeriesPoint,
  ProfitLossSeriesResponse,
  ProfitLossSeriesSummary,
  PromoCodeAdmin,
  PromoCodeWritePayload,
  ReconciliationOrderRow,
  RecordRefundPayload,
  ReorderAddOn,
  ReorderItem,
  ReorderResponse,
  RestaurantSettings,
  RestaurantStatus,
  RevenueBreakdown,
  RewardAssignPayload,
  RewardAssignResponse,
  RewardState,
  RewardTemplateAdmin,
  RewardTemplateWritePayload,
  SalesAnalyticsParams,
  SalesAnalyticsResponse,
  ShiftClosePayload,
  ShiftOpenPayload,
  SiteSectionKey,
  SiteSectionsMap,
  StaffCreatePayload,
  StaffListParams,
  StaffListRow,
  StaffLoginPayload,
  StaffLoginResponse,
  StaffPasswordResetPayload,
  StaffProfile,
  StaffRole,
  StaffUpdatePayload,
  StorefrontMenuResponse,
  TokenRefreshResponse,
  TopProductStat,
  UpsellProductPublic,
  UpsellResponse,
  ValidatePromoPayload,
  ValidatePromoResponse,
} from '~/types'
import {
  MockApiError,
  computeIsRestaurantOpen,
  delayMock,
  normalizeIranPhone,
  readMockAuthSession,
  readMockDb,
  writeMockAuthSession,
  writeMockDb,
} from './mockDatabase'
import {
  resolveProductAddons,
  type MockCashShiftRow,
  type MockCustomerRecord,
  type MockCustomerRewardRow,
  type MockDatabaseState,
  type MockExpenseRow,
  type MockNotificationRow,
  type MockOrderRecord,
  type MockRewardTemplateRow,
} from './mockSeed'
import {
  computeRelevanceScore,
  findDidYouMeanName,
  iterIndexTokens,
  matchesAutocompleteTerm,
  matchesSearchTerm,
  normalizeSearchQuery,
  suggestCorrectedTerm,
} from './searchEngine'
import {
  DELIVERY_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '~/utils/orderLabels'
import { EXPENSE_CATEGORY_LABELS } from '~/utils/financeLabels'

const ORDER_STREAM_CHANNEL = 'pizza_pablo_order_events'
const orderStreamListeners = new Set<(event: OrderStreamEvent) => void>()

function publishStreamPayload(payload: OrderStreamEvent): void {
  for (const listener of orderStreamListeners) {
    listener(payload)
  }
  if (import.meta.client && typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(ORDER_STREAM_CHANNEL)
      channel.postMessage(payload)
      channel.close()
    } catch {
      return
    }
  }
}

function publishMockOrderEvent(order: MockOrderRecord, eventType: string): void {
  publishStreamPayload({
    event_type: eventType,
    order_id: order.id,
    daily_number: order.daily_number,
    status: order.status,
    payment_status: order.payment_status,
    expected_ready_at: order.expected_ready_at,
    cancellation_requested: order.cancellation_requested,
    timestamp: new Date().toISOString(),
  })
}

function publishMockNotificationEvent(notification: MockNotificationRow): void {
  if (notification.order_id === null) return
  publishStreamPayload({
    event_type: 'notification.created',
    order_id: notification.order_id,
    notification_id: notification.id,
    kind: notification.kind,
    title: notification.title,
    message: notification.message,
    is_read: notification.is_read,
    created_at: notification.created_at,
    timestamp: new Date().toISOString(),
  })
}

function createCustomerNotification(
  db: MockDatabaseState,
  params: {
    customerId: number
    kind: CustomerNotificationKind
    title: string
    message: string
    orderId?: number | null
  }
): MockNotificationRow {
  const row: MockNotificationRow = {
    id: db.nextIds.notification++,
    customer_id: params.customerId,
    kind: params.kind,
    title: params.title,
    message: params.message,
    order_id: params.orderId ?? null,
    is_read: false,
    read_at: null,
    created_at: new Date().toISOString(),
  }
  db.notifications.unshift(row)
  return row
}

function recordMockAuditLog(
  db: MockDatabaseState,
  params: {
    actor: MockCustomerRecord | null
    action: string
    targetType: string
    targetId: string | number
    summary: string
    changes?: Record<string, unknown>
  }
): AuditLogEntry {
  const row: AuditLogEntry = {
    id: db.nextIds.auditLog++,
    actor_id: params.actor?.id ?? null,
    actor_phone_snapshot: params.actor?.phone ?? '',
    action: params.action,
    target_type: params.targetType,
    target_id: String(params.targetId),
    summary: params.summary,
    changes: params.changes ?? {},
    ip_address: null,
    created_at: new Date().toISOString(),
  }
  db.auditLogs.unshift(row)
  return row
}

function toCustomerNotification(row: MockNotificationRow): CustomerNotification {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    message: row.message,
    order_id: row.order_id,
    is_read: row.is_read,
    read_at: row.read_at,
    created_at: row.created_at,
  }
}

function effectiveStaffRole(customer: MockCustomerRecord): StaffRole {
  if (customer.is_superuser) return 'MANAGER'
  return customer.staff_role || 'MANAGER'
}

function toStaffListRow(customer: MockCustomerRecord): StaffListRow {
  return {
    id: customer.id,
    phone: customer.phone,
    full_name: customer.full_name,
    staff_role: effectiveStaffRole(customer),
    is_active: customer.is_active,
    is_blocked: customer.is_blocked,
    is_superuser: customer.is_superuser,
    last_login: null,
    date_joined: customer.date_joined,
  }
}

function toCustomerProfile(customer: MockCustomerRecord): CustomerProfile {
  return {
    id: customer.id,
    phone: customer.phone,
    full_name: customer.full_name,
    birth_date: customer.birth_date ?? null,
    subscription_code: customer.subscription_code ?? null,
    subscription_issued_at: customer.subscription_issued_at ?? null,
    is_blocked: customer.is_blocked,
    is_staff: customer.is_staff,
    is_superuser: customer.is_superuser,
    date_joined: customer.date_joined,
    created_at: customer.created_at,
  }
}

function computeCancellationStatusInfo(order: MockOrderRecord): CancellationStatusInfo {
  const canRequest =
    order.payment_status === 'PAID' &&
    (order.status === 'PROCESSING' || order.status === 'READY') &&
    !order.cancellation_requested &&
    !order.cancellation_rejected

  let state: CancellationStatusState
  let message: string

  if (order.payment_status === 'REFUNDED') {
    state = 'APPROVED_REFUNDED'
    message = 'مبلغ سفارش به حساب شما بازگردانده شد.'
  } else if (order.payment_status === 'AWAITING_REFUND') {
    state = 'APPROVED_AWAITING_REFUND'
    message = 'سفارش لغو شده و مبلغ آن در صف بازپرداخت کارت‌به‌کارت قرار دارد.'
  } else if (order.status === 'COMPLETED') {
    state = 'REJECTED_OR_COMPLETED'
    message = 'سفارش تکمیل شده است و درخواست لغو آن قابل اعمال نیست.'
  } else if (order.cancellation_requested) {
    if (order.status === 'PROCESSING' || order.status === 'READY') {
      state = 'REQUESTED_PENDING_REVIEW'
      message = 'درخواست لغو شما ثبت شده و در انتظار بررسی مدیر رستوران است.'
    } else {
      state = 'REJECTED_OR_COMPLETED'
      message = 'سفارش تکمیل شده است و درخواست لغو آن قابل اعمال نیست.'
    }
  } else if (order.cancellation_rejected) {
    state = 'REJECTED'
    message = 'درخواست لغو سفارش شما تأیید نشد، زیرا آماده‌سازی سفارش آغاز شده است.'
    if (order.cancellation_rejection_reason) {
      message = `${message} دلیل: ${order.cancellation_rejection_reason}`
    }
  } else {
    state = 'NONE'
    message = canRequest
      ? 'در صورت نیاز می‌توانید درخواست لغو سفارش را ثبت کنید.'
      : 'در وضعیت فعلی امکان درخواست لغو وجود ندارد.'
  }

  return {
    can_request_cancellation: canRequest,
    state,
    message,
  }
}

export function subscribeOrderStream(
  listener: (event: OrderStreamEvent) => void
): () => void {
  orderStreamListeners.add(listener)
  let bc: BroadcastChannel | null = null
  const onMessage = (msg: MessageEvent<OrderStreamEvent>) => {
    if (msg.data) {
      listener(msg.data)
    }
  }
  if (import.meta.client && typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(ORDER_STREAM_CHANNEL)
      bc.addEventListener('message', onMessage)
    } catch {
      bc = null
    }
  }
  return () => {
    orderStreamListeners.delete(listener)
    if (bc) {
      bc.removeEventListener('message', onMessage)
      bc.close()
    }
  }
}

function toCategoryPublic(cat: CategoryAdmin): CategoryPublic {
  return {
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    description: cat.description,
    image_url: cat.webp_image_url || cat.image_url,
  }
}

function toMenuProductPublic(p: ProductAdmin): MenuProductPublic {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    price: p.price,
    compare_at_price: p.compare_at_price,
    discount_percent: p.discount_percent,
    is_discounted: p.compare_at_price !== null && p.compare_at_price > p.price,
    status: p.status,
    is_main_dish: p.is_main_dish,
    prep_time_minutes: p.prep_time_minutes,
    image_url: p.webp_image_url || p.image_url,
  }
}

function toProductSummaryPublic(p: ProductAdmin): ProductSummaryPublic {
  return {
    ...toMenuProductPublic(p),
    category: toCategoryPublic(p.category),
  }
}

function orderCustomerName(order: MockOrderRecord): string {
  if (order.customer_id !== null) {
    return order.customer?.full_name || order.guest_name
  }
  return order.guest_name
}

function orderCustomerPhone(order: MockOrderRecord): string {
  if (order.customer_id !== null) {
    return order.customer?.phone || order.guest_phone
  }
  return order.guest_phone
}

function orderStaffPhone(db: MockDatabaseState, staffId: number | null): string | null {
  if (staffId === null) return null
  return db.customers.find(c => c.id === staffId)?.phone ?? null
}

function toOrderListBackoffice(db: MockDatabaseState, order: MockOrderRecord): OrderListBackoffice {
  return {
    id: order.id,
    daily_number: order.daily_number,
    status: order.status,
    payment_status: order.payment_status,
    delivery_type: order.delivery_type,
    payment_method: order.payment_method,
    customer_phone: orderCustomerPhone(order),
    customer_full_name: order.customer_id !== null ? order.customer?.full_name ?? '' : '',
    customer_name: orderCustomerName(order),
    guest_name: order.guest_name,
    guest_phone: order.guest_phone,
    created_by_staff_phone: orderStaffPhone(db, order.created_by_staff_id),
    total_amount: order.total_amount,
    prep_time_minutes: order.prep_time_minutes,
    expected_ready_at: order.expected_ready_at,
    is_printed: order.is_printed,
    created_at: order.created_at,
    paid_at: order.paid_at,
    cancellation_requested: order.cancellation_requested ?? false,
  }
}

function toOrderDetailBackoffice(
  db: MockDatabaseState,
  order: MockOrderRecord
): OrderDetailBackoffice {
  return {
    ...structuredClone(order),
    customer: order.customer_id !== null ? order.customer : null,
    customer_phone: orderCustomerPhone(order),
    customer_name: orderCustomerName(order),
    created_by_staff_phone: orderStaffPhone(db, order.created_by_staff_id),
    customer_notes: buildCustomerNotesSnapshot(db, order.customer_id),
  }
}

function toLiveOrderBackoffice(db: MockDatabaseState, order: MockOrderRecord): LiveOrderBackoffice {
  return {
    id: order.id,
    daily_number: order.daily_number,
    status: order.status,
    delivery_type: order.delivery_type,
    payment_method: order.payment_method,
    customer_phone: orderCustomerPhone(order),
    customer_name: orderCustomerName(order),
    guest_name: order.guest_name,
    guest_phone: order.guest_phone,
    created_by_staff_phone: orderStaffPhone(db, order.created_by_staff_id),
    delivery_address_snapshot: order.delivery_address_snapshot,
    reward_title_snapshot: order.reward_title_snapshot ?? '',
    reward_discount_amount: order.reward_discount_amount ?? 0,
    total_amount: order.total_amount,
    prep_time_minutes: order.prep_time_minutes,
    expected_ready_at: order.expected_ready_at,
    paid_at: order.paid_at,
    is_printed: order.is_printed,
    printed_at: order.printed_at,
    notes_to_kitchen: order.notes_to_kitchen,
    cancellation_requested: order.cancellation_requested ?? false,
    cancellation_request_reason: order.cancellation_request_reason ?? '',
    cancellation_requested_at: order.cancellation_requested_at ?? null,
    created_at: order.created_at,
    items: order.items.map(i => ({ ...i, is_reward_item: Boolean(i.is_reward_item) })),
    customer_notes: buildCustomerNotesSnapshot(db, order.customer_id),
  }
}

function buildOrderReceipt(db: MockDatabaseState, order: MockOrderRecord): OrderReceipt {
  const kitchenItems: KitchenTicketItem[] = order.items.map(item => ({
    name: item.product_name_snapshot,
    quantity: item.quantity,
    is_reward_item: item.is_reward_item,
    addons: item.addons.map(addon => ({
      addon_name: addon.addon_name_snapshot,
      quantity: addon.quantity,
    })),
  }))
  const customerItems: CustomerReceiptItem[] = order.items.map(item => ({
    name: item.product_name_snapshot,
    quantity: item.quantity,
    unit_price: item.unit_price_snapshot,
    addons_total: item.addons_total,
    line_total: item.line_total,
    is_reward_item: item.is_reward_item,
    addons: item.addons.map(addon => ({
      addon_name: addon.addon_name_snapshot,
      quantity: addon.quantity,
      unit_price: addon.unit_price_snapshot,
      line_total: addon.line_total,
    })),
  }))
  const subscriptionCode =
    order.customer_id !== null
      ? db.customers.find(c => c.id === order.customer_id)?.subscription_code ?? null
      : null

  return {
    order_id: order.id,
    daily_number: order.daily_number,
    delivery_type: order.delivery_type,
    payment_method: order.payment_method,
    customer_phone: orderCustomerPhone(order),
    customer_name: orderCustomerName(order),
    customer_subscription_code: subscriptionCode,
    paid_at: order.paid_at,
    kitchen_ticket: {
      daily_number: order.daily_number,
      order_id: order.id,
      delivery_type: order.delivery_type,
      paid_at: order.paid_at,
      notes_to_kitchen: order.notes_to_kitchen,
      items: kitchenItems,
    },
    customer_receipt: {
      daily_number: order.daily_number,
      order_id: order.id,
      delivery_type: order.delivery_type,
      payment_method: order.payment_method,
      customer_phone: orderCustomerPhone(order),
      customer_subscription_code: subscriptionCode,
      delivery_address_snapshot: order.delivery_address_snapshot,
      items: customerItems,
      subtotal: order.subtotal,
      delivery_fee: order.delivery_fee,
      packaging_fee: order.packaging_fee,
      promo_code_snapshot: order.promo_code_snapshot,
      discount_amount: order.discount_amount,
      reward_title_snapshot: order.reward_title_snapshot,
      reward_discount_amount: order.reward_discount_amount,
      total_amount: order.total_amount,
      paid_at: order.paid_at,
    },
  }
}

function toOrderRead(order: MockOrderRecord): OrderRead {
  return {
    id: order.id,
    daily_number: order.daily_number,
    status: order.status,
    payment_status: order.payment_status,
    delivery_type: order.delivery_type,
    delivery_address_snapshot: order.delivery_address_snapshot,
    delivery_recipient_name: order.delivery_recipient_name,
    delivery_recipient_phone: order.delivery_recipient_phone,
    subtotal: order.subtotal,
    delivery_fee: order.delivery_fee,
    packaging_fee: order.packaging_fee ?? 0,
    promo_code_snapshot: order.promo_code_snapshot ?? '',
    discount_amount: order.discount_amount ?? 0,
    reward_title_snapshot: order.reward_title_snapshot ?? '',
    reward_discount_amount: order.reward_discount_amount ?? 0,
    total_amount: order.total_amount,
    prep_time_minutes: order.prep_time_minutes,
    expected_ready_at: order.expected_ready_at,
    paid_at: order.paid_at,
    notes_to_kitchen: order.notes_to_kitchen,
    expires_at: order.expires_at,
    canceled_at: order.canceled_at,
    cancellation_reason: order.cancellation_reason,
    cancellation_requested: order.cancellation_requested ?? false,
    cancellation_request_reason: order.cancellation_request_reason ?? '',
    cancellation_requested_at: order.cancellation_requested_at ?? null,
    cancellation_status_info: computeCancellationStatusInfo(order),
    refund_card_number: order.refund_card_number,
    refund_tracking_code: order.refund_tracking_code,
    refunded_at: order.refunded_at,
    created_at: order.created_at,
    items: order.items.map(i => ({ ...i, is_reward_item: Boolean(i.is_reward_item) })),
  }
}

function buildCustomerNotesSnapshot(
  db: MockDatabaseState,
  customerId: number | null
): CustomerNoteSnapshot[] {
  if (customerId === null) return []
  const staffByPhone = new Map(
    db.customers.map(c => [c.phone, c.full_name || null])
  )
  return db.customerNotes
    .filter(n => n.customer_id === customerId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(n => ({
      text: n.text,
      author_phone: n.author_phone,
      author_name: n.author_phone ? (staffByPhone.get(n.author_phone) ?? null) : null,
      created_at: n.created_at,
    }))
}

function releasePromoUsage(db: MockDatabaseState, orderId: number): void {
  const nowIso = new Date().toISOString()
  for (const usage of db.promoUsages) {
    if (usage.order_id === orderId && usage.deleted_at === null) {
      usage.deleted_at = nowIso
    }
  }
}

function releaseRewardUsage(db: MockDatabaseState, orderId: number): void {
  const nowIso = new Date().toISOString()
  for (const usage of db.customerRewardUsages) {
    if (usage.order_id === orderId && usage.deleted_at === null) {
      usage.deleted_at = nowIso
      const reward = db.customerRewards.find(r => r.id === usage.customer_reward_id)
      if (reward && reward.uses_count > 0) {
        reward.uses_count -= 1
        reward.updated_at = nowIso
      }
    }
  }
}

function getRewardState(
  reward: MockCustomerRewardRow,
  template: MockRewardTemplateRow | undefined,
  nowMs = Date.now()
): RewardState {
  if (!reward.is_active || !template || !template.is_active || template.deleted_at) {
    return 'INACTIVE'
  }
  if (nowMs < new Date(reward.valid_from).getTime()) {
    return 'NOT_STARTED'
  }
  if (nowMs > new Date(reward.valid_until).getTime()) {
    return 'EXPIRED'
  }
  if (reward.max_uses !== null && reward.uses_count >= reward.max_uses) {
    return 'USED'
  }
  return 'AVAILABLE'
}

function isRewardUsable(
  reward: MockCustomerRewardRow,
  template: MockRewardTemplateRow | undefined,
  nowMs = Date.now()
): boolean {
  return getRewardState(reward, template, nowMs) === 'AVAILABLE'
}

function nextSubscriptionNumber(db: MockDatabaseState): number {
  let highest = 1000
  for (const c of db.customers) {
    if (c.subscription_code && c.subscription_code.startsWith('VIP-')) {
      const parsed = Number.parseInt(c.subscription_code.slice(4), 10)
      if (Number.isFinite(parsed)) {
        highest = Math.max(highest, parsed)
      }
    }
  }
  return highest + 1
}

function assignSubscriptionCodeToCustomer(
  db: MockDatabaseState,
  customer: MockCustomerRecord
): MockNotificationRow | null {
  if (customer.subscription_code) return null
  const code = `VIP-${nextSubscriptionNumber(db)}`
  customer.subscription_code = code
  customer.subscription_issued_at = new Date().toISOString()
  return createCustomerNotification(db, {
    customerId: customer.id,
    kind: 'SYSTEM',
    title: 'دریافت کد اشتراک ویژه',
    message: `تبریک! کد اشتراک شما ${code} صادر شد و از این پس می‌توانید از تشویقی‌های ویژه بهره‌مند شوید.`,
  })
}

function maybeIssueSubscriptionCode(
  db: MockDatabaseState,
  customer: MockCustomerRecord
): MockNotificationRow | null {
  const minimum = db.restaurantSettings.subscription_min_orders ?? 0
  if (minimum <= 0 || customer.subscription_code) return null
  const paidCount = db.orders.filter(
    o =>
      o.customer_id === customer.id &&
      (o.payment_status === 'PAID' || o.payment_status === 'AWAITING_REFUND')
  ).length
  if (paidCount < minimum) return null
  return assignSubscriptionCodeToCustomer(db, customer)
}

const SECONDS_PER_MONTH = 2_629_746

function computeCustomerKpis(db: MockDatabaseState, customer: MockCustomerRecord) {
  const custOrders = db.orders.filter(o => o.customer_id === customer.id)
  const paidOrders = custOrders.filter(
    o => o.payment_status === 'PAID' || o.payment_status === 'AWAITING_REFUND'
  )
  const paidOrdersCount = paidOrders.length
  const totalSpent = paidOrders.reduce((sum, o) => sum + o.total_amount, 0)
  const paidDates = paidOrders
    .map(o => o.paid_at || o.created_at)
    .filter(Boolean)
    .sort()
  const firstPaidAt = paidDates[0] ?? customer.date_joined
  const lastPaidAt = paidDates.length > 0 ? paidDates[paidDates.length - 1]! : null
  const elapsedSeconds = Math.max((Date.now() - new Date(firstPaidAt).getTime()) / 1000, 0)
  const monthsActive = Math.max(elapsedSeconds / SECONDS_PER_MONTH, 1.0)
  const avgOrdersPerMonth = Math.round((paidOrdersCount / monthsActive) * 100) / 100
  const averageOrderValue = paidOrdersCount > 0 ? totalSpent / paidOrdersCount : 0

  const templateById = new Map(db.rewardTemplates.map(t => [t.id, t]))
  const nowMs = Date.now()
  const activeRewardsCount = db.customerRewards.filter(
    r => r.customer_id === customer.id && isRewardUsable(r, templateById.get(r.template_id), nowMs)
  ).length

  return {
    ordersCount: custOrders.length,
    completedOrdersCount: custOrders.filter(o => o.status === 'COMPLETED').length,
    paidOrdersCount,
    totalSpent,
    avgOrdersPerMonth,
    averageOrderValue,
    lastPaidAt,
    lastOrderAt:
      custOrders.length > 0
        ? custOrders.map(o => o.created_at).sort().reverse()[0] ?? null
        : null,
    activeRewardsCount,
  }
}

function filterCustomersForCrm(
  db: MockDatabaseState,
  params: Omit<CustomerListParams, 'limit' | 'offset'>
): MockCustomerRecord[] {
  let rows = db.customers.filter(c => !c.is_staff)
  if (params.is_blocked !== undefined) {
    rows = rows.filter(c => c.is_blocked === params.is_blocked)
  }
  if (params.search?.trim()) {
    const q = params.search.trim().toLowerCase()
    rows = rows.filter(
      c =>
        c.phone.includes(q) ||
        c.full_name.toLowerCase().includes(q) ||
        (c.subscription_code || '').toLowerCase().includes(q)
    )
  }
  if (params.has_subscription !== undefined) {
    rows = rows.filter(c =>
      params.has_subscription ? Boolean(c.subscription_code) : !c.subscription_code
    )
  }

  const nowMs = Date.now()
  rows = rows.filter(c => {
    const kpi = computeCustomerKpis(db, c)
    if (params.min_orders !== undefined && kpi.paidOrdersCount < params.min_orders) return false
    if (params.max_orders !== undefined && kpi.paidOrdersCount > params.max_orders) return false
    if (
      params.min_total_spent !== undefined &&
      (kpi.paidOrdersCount === 0 || kpi.totalSpent < params.min_total_spent)
    ) {
      return false
    }
    if (
      params.min_aov !== undefined &&
      (kpi.paidOrdersCount === 0 || kpi.averageOrderValue < params.min_aov)
    ) {
      return false
    }
    if (
      params.min_avg_orders_per_month !== undefined &&
      (kpi.paidOrdersCount === 0 || kpi.avgOrdersPerMonth < params.min_avg_orders_per_month)
    ) {
      return false
    }
    if (params.product_id !== undefined) {
      const targetProduct = db.products.find(p => p.id === params.product_id)
      const threshold = params.min_product_purchases ?? 1
      const matchingOrdersCount = db.orders.filter(
        o =>
          o.customer_id === c.id &&
          (o.payment_status === 'PAID' || o.payment_status === 'AWAITING_REFUND') &&
          o.items.some(
            item =>
              !item.is_reward_item &&
              targetProduct &&
              item.product_name_snapshot === targetProduct.name
          )
      ).length
      if (matchingOrdersCount < threshold) return false
    }
    if (params.inactive_days !== undefined) {
      if (!kpi.lastPaidAt) return false
      const cutoffMs = nowMs - params.inactive_days * 86_400_000
      if (new Date(kpi.lastPaidAt).getTime() >= cutoffMs) return false
    }
    return true
  })

  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at))
}

function toRewardTemplateAdmin(
  db: MockDatabaseState,
  t: MockRewardTemplateRow
): RewardTemplateAdmin {
  const product = t.target_product_id
    ? db.products.find(p => p.id === t.target_product_id) ?? null
    : null
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    reward_type: t.reward_type,
    discount_type: t.discount_type,
    discount_value: t.discount_value,
    max_discount_amount: t.max_discount_amount,
    target_product: t.target_product_id,
    target_product_name: product ? product.name : null,
    free_quantity: t.free_quantity,
    min_order_amount: t.min_order_amount,
    default_duration_days: t.default_duration_days,
    default_max_uses: t.default_max_uses,
    is_active: t.is_active,
    created_at: t.created_at,
    updated_at: t.updated_at,
  }
}

function toCustomerRewardStorefront(
  db: MockDatabaseState,
  r: MockCustomerRewardRow
): CustomerRewardStorefront {
  const t = db.rewardTemplates.find(row => row.id === r.template_id)!
  const product = t?.target_product_id
    ? db.products.find(p => p.id === t.target_product_id) ?? null
    : null
  return {
    id: r.id,
    template_id: r.template_id,
    template_title: t?.title ?? '',
    description: t?.description ?? '',
    reward_type: t?.reward_type ?? 'FIXED_DISCOUNT',
    discount_type: t?.discount_type ?? 'FIXED',
    discount_value: t?.discount_value ?? 0,
    max_discount_amount: t?.max_discount_amount ?? null,
    target_product_id: t?.target_product_id ?? null,
    target_product_name: product ? product.name : null,
    free_quantity: t?.free_quantity ?? 1,
    min_order_amount: t?.min_order_amount ?? 0,
    valid_from: r.valid_from,
    valid_until: r.valid_until,
    max_uses: r.max_uses,
    uses_count: r.uses_count,
    is_active: r.is_active,
    state: getRewardState(r, t),
    created_at: r.created_at,
  }
}

function toCustomerRewardBackoffice(
  db: MockDatabaseState,
  r: MockCustomerRewardRow
): CustomerRewardBackoffice {
  const t = db.rewardTemplates.find(row => row.id === r.template_id)!
  const product = t?.target_product_id
    ? db.products.find(p => p.id === t.target_product_id) ?? null
    : null
  return {
    id: r.id,
    customer_id: r.customer_id,
    template_id: r.template_id,
    template_title: t?.title ?? '',
    description: t?.description ?? '',
    reward_type: t?.reward_type ?? 'FIXED_DISCOUNT',
    discount_value: t?.discount_value ?? 0,
    target_product_id: t?.target_product_id ?? null,
    target_product_name: product ? product.name : null,
    free_quantity: t?.free_quantity ?? 1,
    min_order_amount: t?.min_order_amount ?? 0,
    valid_from: r.valid_from,
    valid_until: r.valid_until,
    max_uses: r.max_uses,
    uses_count: r.uses_count,
    is_active: r.is_active,
    state: getRewardState(r, t),
    is_usable: isRewardUsable(r, t),
    assigned_by_phone: r.assigned_by_phone,
    created_at: r.created_at,
  }
}

function validateAndPriceItems(
  db: MockDatabaseState,
  rawItems: OrderCreateItemPayload[]
): {
  subtotal: number
  productTotals: Map<number, number>
  maxPrep: number
  builtItems: OrderItemSnapshot[]
} {
  let maxPrep = 0
  let subtotal = 0
  const productTotals = new Map<number, number>()
  const builtItems: OrderItemSnapshot[] = []

  for (const rawItem of rawItems) {
    const product = db.products.find(p => p.id === rawItem.product_id)
    if (!product || product.status === 'HIDDEN') {
      throw new MockApiError(422, 'VALIDATION_ERROR', 'محصول انتخاب‌شده در دسترس نیست.', {
        product_id: rawItem.product_id,
      })
    }
    if (product.status !== 'AVAILABLE') {
      throw new MockApiError(
        422,
        'VALIDATION_ERROR',
        `محصول «${product.name}» در حال حاضر موجود نیست.`,
        { product_id: product.id, status: product.status }
      )
    }
    if (!product.category.is_active) {
      throw new MockApiError(
        422,
        'VALIDATION_ERROR',
        `دسته‌بندی محصول «${product.name}» غیرفعال است.`,
        { product_id: product.id }
      )
    }
    if (rawItem.quantity <= 0) {
      throw new MockApiError(422, 'VALIDATION_ERROR', 'تعداد محصول باید بزرگ‌تر از صفر باشد.')
    }

    maxPrep = Math.max(maxPrep, product.prep_time_minutes)
    const productLinks = resolveProductAddons(product.id, db.productAddons, db.addons, true)
    const linkMap = new Map(productLinks.map(l => [l.addon_id, l]))

    let addonsTotal = 0
    const builtAddons: OrderItemAddOnSnapshot[] = []

    for (const rawAddon of rawItem.addons ?? []) {
      const link = linkMap.get(rawAddon.addon_id)
      if (!link) {
        throw new MockApiError(
          422,
          'VALIDATION_ERROR',
          `افزودنی برای محصول «${product.name}» تعریف نشده است.`
        )
      }
      if (!link.is_available) {
        throw new MockApiError(
          422,
          'VALIDATION_ERROR',
          `افزودنی «${link.name}» در حال حاضر موجود نیست.`
        )
      }
      if (rawAddon.quantity < 0 || rawAddon.quantity > link.max_quantity) {
        throw new MockApiError(
          422,
          'VALIDATION_ERROR',
          `تعداد افزودنی «${link.name}» نامعتبر است.`
        )
      }
      if (rawAddon.quantity === 0) continue

      const addonLine = rawAddon.quantity * link.price
      addonsTotal += addonLine
      builtAddons.push({
        addon_id: link.addon_id,
        addon_name_snapshot: link.name,
        unit_price_snapshot: link.price,
        quantity: rawAddon.quantity,
        line_total: addonLine,
      })
    }

    const lineTotal = product.price * rawItem.quantity + addonsTotal
    subtotal += lineTotal
    productTotals.set(product.id, (productTotals.get(product.id) ?? 0) + lineTotal)
    builtItems.push({
      id: db.nextIds.orderItem++,
      product_name_snapshot: product.name,
      unit_price_snapshot: product.price,
      quantity: rawItem.quantity,
      addons_total: addonsTotal,
      line_total: lineTotal,
      is_reward_item: false,
      addons: builtAddons,
    })
  }

  return { subtotal, productTotals, maxPrep, builtItems }
}

function resolveRewardFreeProduct(
  db: MockDatabaseState,
  template: MockRewardTemplateRow
): ProductAdmin {
  const product = template.target_product_id
    ? db.products.find(p => p.id === template.target_product_id) ?? null
    : null
  if (!product || product.status === 'HIDDEN') {
    throw new MockApiError(
      422,
      'REWARD_PRODUCT_UNAVAILABLE',
      'محصول جایزه در حال حاضر در دسترس نیست.'
    )
  }
  if (product.status !== 'AVAILABLE') {
    throw new MockApiError(
      422,
      'REWARD_PRODUCT_UNAVAILABLE',
      `محصول جایزه «${product.name}» در حال حاضر موجود نیست.`,
      { product_id: product.id, status: product.status }
    )
  }
  if (!product.category.is_active) {
    throw new MockApiError(
      422,
      'REWARD_PRODUCT_UNAVAILABLE',
      `دسته‌بندی محصول جایزه «${product.name}» غیرفعال است.`,
      { product_id: product.id }
    )
  }
  return product
}

function validateAndComputeReward(
  db: MockDatabaseState,
  params: {
    customerId: number
    rewardId: number
    subtotal: number
    promoDiscount: number
    deliveryType: DeliveryType
    deliveryFee: number
    productTotals: Map<number, number>
  }
): {
  reward: MockCustomerRewardRow
  template: MockRewardTemplateRow
  rewardDiscount: number
  deliveryDiscount: number
  freeProduct: ProductAdmin | null
} {
  const reward = db.customerRewards.find(
    r => r.id === params.rewardId && r.customer_id === params.customerId
  )
  if (!reward) {
    throw new MockApiError(404, 'REWARD_NOT_FOUND', 'جایزه یافت نشد.')
  }
  const template = db.rewardTemplates.find(t => t.id === reward.template_id)
  if (!reward.is_active || !template || !template.is_active || template.deleted_at) {
    throw new MockApiError(422, 'REWARD_INACTIVE', 'این جایزه در حال حاضر فعال نیست.', {
      customer_reward_id: reward.id,
    })
  }
  const nowMs = Date.now()
  if (nowMs < new Date(reward.valid_from).getTime()) {
    throw new MockApiError(422, 'REWARD_NOT_STARTED', 'زمان استفاده از این جایزه هنوز شروع نشده است.', {
      customer_reward_id: reward.id,
    })
  }
  if (nowMs > new Date(reward.valid_until).getTime()) {
    throw new MockApiError(422, 'REWARD_EXPIRED', 'این جایزه منقضی شده است.', {
      customer_reward_id: reward.id,
    })
  }
  if (reward.max_uses !== null && reward.uses_count >= reward.max_uses) {
    throw new MockApiError(422, 'REWARD_USES_EXHAUSTED', 'سهمیه استفاده از این جایزه تکمیل شده است.', {
      customer_reward_id: reward.id,
    })
  }
  if (params.subtotal < template.min_order_amount) {
    throw new MockApiError(
      422,
      'REWARD_MIN_ORDER',
      `حداقل مبلغ سفارش برای استفاده از این جایزه ${template.min_order_amount.toLocaleString('en-US')} تومان است.`,
      { min_order_amount: template.min_order_amount, subtotal: params.subtotal }
    )
  }
  if (template.reward_type === 'FREE_DELIVERY' && params.deliveryType !== 'DELIVERY') {
    throw new MockApiError(
      422,
      'REWARD_DELIVERY_ONLY',
      'این جایزه فقط برای سفارش‌های ارسال (Delivery) قابل استفاده است.',
      { delivery_type: params.deliveryType }
    )
  }
  if (
    template.reward_type === 'PRODUCT_DISCOUNT' &&
    (!template.target_product_id || !params.productTotals.has(template.target_product_id))
  ) {
    throw new MockApiError(
      422,
      'REWARD_PRODUCT_NOT_IN_CART',
      'محصول هدف این جایزه در سبد خرید شما وجود ندارد.',
      { product_id: template.target_product_id }
    )
  }

  let freeProduct: ProductAdmin | null = null
  if (template.reward_type === 'FREE_PRODUCT') {
    freeProduct = resolveRewardFreeProduct(db, template)
  }

  const deliveryDiscount = template.reward_type === 'FREE_DELIVERY' ? params.deliveryFee : 0
  const eligible = Math.max(0, params.subtotal - params.promoDiscount)
  let rewardDiscount = 0

  if (template.reward_type === 'PERCENTAGE_DISCOUNT') {
    rewardDiscount = Math.floor((eligible * template.discount_value) / 100)
    if (template.max_discount_amount !== null) {
      rewardDiscount = Math.min(rewardDiscount, template.max_discount_amount)
    }
  } else if (template.reward_type === 'FIXED_DISCOUNT') {
    rewardDiscount = template.discount_value
  } else if (template.reward_type === 'PRODUCT_DISCOUNT') {
    const lineTotal = params.productTotals.get(template.target_product_id ?? 0) ?? 0
    rewardDiscount =
      template.discount_type === 'PERCENTAGE'
        ? Math.floor((lineTotal * template.discount_value) / 100)
        : template.discount_value
    if (template.max_discount_amount !== null) {
      rewardDiscount = Math.min(rewardDiscount, template.max_discount_amount)
    }
    rewardDiscount = Math.min(rewardDiscount, lineTotal)
  }

  rewardDiscount = Math.max(0, Math.min(rewardDiscount, eligible))

  return {
    reward,
    template,
    rewardDiscount,
    deliveryDiscount,
    freeProduct,
  }
}

function normalizePromoCode(raw: string): string {
  return (raw || '').trim().toUpperCase()
}

function expireStalePendingOrders(): void {
  const db = readMockDb()
  const now = Date.now()
  let changed = false
  for (const order of db.orders) {
    if (
      order.status === 'PENDING_PAYMENT' &&
      order.expires_at &&
      new Date(order.expires_at).getTime() < now
    ) {
      order.status = 'CANCELED'
      order.canceled_at = new Date().toISOString()
      order.cancellation_reason = 'auto: payment timeout'
      releasePromoUsage(db, order.id)
      releaseRewardUsage(db, order.id)
      publishMockOrderEvent(order, 'order.status_changed')
      changed = true
    }
  }
  if (changed) {
    writeMockDb(db)
  }
}

function requireAuthenticatedCustomer() {
  const auth = readMockAuthSession()
  if (!auth.customerId || !auth.accessToken) {
    throw new MockApiError(401, 'NOT_AUTHENTICATED', 'لطفاً ابتدا وارد حساب کاربری خود شوید.')
  }
  const db = readMockDb()
  const customer = db.customers.find(c => c.id === auth.customerId)
  if (!customer) {
    throw new MockApiError(401, 'NOT_AUTHENTICATED', 'حساب کاربری یافت نشد.')
  }
  if (customer.is_blocked) {
    throw new MockApiError(403, 'ACCOUNT_BLOCKED', 'حساب کاربری شما مسدود شده است.')
  }
  if (!customer.is_active) {
    throw new MockApiError(403, 'ACCOUNT_INACTIVE', 'حساب کاربری شما غیرفعال است.')
  }
  return { db, customer, auth }
}

const STAFF_ROLE_RANK: Record<StaffRole, number> = {
  KITCHEN: 1,
  CASHIER: 2,
  MANAGER: 3,
}

function requireStaffSession(minimumRole: StaffRole = 'KITCHEN') {
  const auth = readMockAuthSession()
  if (!auth.staffId || !auth.csrfToken) {
    throw new MockApiError(403, 'PERMISSION_DENIED', 'نشست مدیر معتبر نیست. لطفاً وارد شوید.')
  }
  const db = readMockDb()
  const staff = db.customers.find(c => c.id === auth.staffId)
  if (!staff || !staff.is_staff || !staff.is_active || staff.is_blocked) {
    throw new MockApiError(403, 'PERMISSION_DENIED', 'شما مجوز دسترسی به پنل مدیریت را ندارید.')
  }
  if (STAFF_ROLE_RANK[effectiveStaffRole(staff)] < STAFF_ROLE_RANK[minimumRole]) {
    throw new MockApiError(
      403,
      'PERMISSION_DENIED',
      'شما دسترسی لازم برای این عملیات را ندارید.'
    )
  }
  return { db, staff, auth }
}

function buildPublicProductList(params: ProductSearchParams = {}): ProductAdmin[] {
  const db = readMockDb()
  const activeCategoryIds = new Set(db.categories.filter(c => c.is_active).map(c => c.id))

  let items = db.products.filter(
    p => p.status !== 'HIDDEN' && activeCategoryIds.has(p.category.id)
  )

  if (params.category || params.category_id) {
    const targetCat = db.categories.find(
      c =>
        c.is_active &&
        (params.category ? c.slug === params.category : true) &&
        (params.category_id !== undefined ? c.id === params.category_id : true)
    )
    if (!targetCat) {
      throw new MockApiError(404, 'CATEGORY_NOT_FOUND', 'دسته‌بندی مورد نظر یافت نشد.')
    }
    items = items.filter(p => p.category.id === targetCat.id)
  }

  if (params.min_price !== undefined && params.max_price !== undefined && params.min_price > params.max_price) {
    throw new MockApiError(400, 'VALIDATION_ERROR', 'بازه قیمت نامعتبر است.', {
      max_price: 'بیشترین قیمت نباید کمتر از کمترین قیمت باشد.',
    })
  }

  if (params.min_price !== undefined) {
    items = items.filter(p => p.price >= params.min_price!)
  }
  if (params.max_price !== undefined) {
    items = items.filter(p => p.price <= params.max_price!)
  }
  if (params.available !== undefined) {
    items = items.filter(p =>
      params.available ? p.status === 'AVAILABLE' : p.status === 'OUT_OF_STOCK'
    )
  }
  if (params.discount !== undefined) {
    items = items.filter(p => {
      const discounted = p.compare_at_price !== null && p.compare_at_price > p.price
      return params.discount ? discounted : !discounted
    })
  }
  if (params.is_main_dish !== undefined) {
    items = items.filter(p => p.is_main_dish === params.is_main_dish)
  }

  const normalizedQ = normalizeSearchQuery(params.q)
  if (normalizedQ) {
    items = items.filter(p =>
      matchesSearchTerm(
        {
          name: p.name,
          slug: p.slug,
          description: p.description,
          categoryName: p.category.name,
        },
        normalizedQ
      )
    )
  }

  const salesByProductName = new Map<string, number>()
  for (const order of db.orders) {
    if (
      order.payment_status === 'PAID' &&
      (order.status === 'PROCESSING' || order.status === 'READY' || order.status === 'COMPLETED')
    ) {
      for (const line of order.items) {
        salesByProductName.set(
          line.product_name_snapshot,
          (salesByProductName.get(line.product_name_snapshot) ?? 0) + line.quantity
        )
      }
    }
  }

  const effectiveSort =
    params.sort ?? (normalizedQ ? 'relevance' : 'default')

  items = [...items].sort((a, b) => {
    if (effectiveSort === 'relevance' && normalizedQ) {
      const scoreA = computeRelevanceScore(
        { name: a.name, slug: a.slug, description: a.description, categoryName: a.category.name },
        normalizedQ
      )
      const scoreB = computeRelevanceScore(
        { name: b.name, slug: b.slug, description: b.description, categoryName: b.category.name },
        normalizedQ
      )
      if (scoreB !== scoreA) return scoreB - scoreA
    } else if (effectiveSort === 'popularity') {
      const salesA = salesByProductName.get(a.name) ?? 0
      const salesB = salesByProductName.get(b.name) ?? 0
      if (salesB !== salesA) return salesB - salesA
    } else if (effectiveSort === 'price_asc') {
      if (a.price !== b.price) return a.price - b.price
    } else if (effectiveSort === 'price_desc') {
      if (b.price !== a.price) return b.price - a.price
    } else if (effectiveSort === 'newest') {
      return b.created_at.localeCompare(a.created_at) || b.id - a.id
    } else if (effectiveSort === 'oldest') {
      return a.created_at.localeCompare(b.created_at) || a.id - b.id
    }

    if (a.display_order !== b.display_order) return a.display_order - b.display_order
    const nameCmp = a.name.localeCompare(b.name, 'fa')
    if (nameCmp !== 0) return nameCmp
    return a.id - b.id
  })

  return items
}

function paginateSlice<T>(items: T[], limit = 20, offset = 0): PaginatedResponse<T> {
  const safeLimit = Math.max(1, limit)
  const safeOffset = Math.max(0, offset)
  const results = items.slice(safeOffset, safeOffset + safeLimit)
  const nextOffset = safeOffset + safeLimit < items.length ? safeOffset + safeLimit : null
  const prevOffset = safeOffset > 0 ? Math.max(0, safeOffset - safeLimit) : null
  return {
    count: items.length,
    next: nextOffset !== null ? `?limit=${safeLimit}&offset=${nextOffset}` : null,
    previous: prevOffset !== null ? `?limit=${safeLimit}&offset=${prevOffset}` : null,
    results,
  }
}

function assignDailyNumber(db: ReturnType<typeof readMockDb>, order: MockOrderRecord): void {
  const today = new Date().toISOString().slice(0, 10)
  const nextNumber = (db.dailyCounter[today] ?? 0) + 1
  db.dailyCounter[today] = nextNumber
  order.daily_number = nextNumber
  order.daily_number_date = today
}

function syncProductDerivedFields(product: ProductAdmin): ProductAdmin {
  const isDiscounted = product.compare_at_price !== null && product.compare_at_price > product.price
  product.discount_percent = isDiscounted
    ? Math.round(((product.compare_at_price! - product.price) * 100) / product.compare_at_price!)
    : 0
  return product
}

function evaluatePromoCode(
  db: MockDatabaseState,
  customerId: number,
  rawCode: string,
  subtotal: number
): { promo: PromoCodeAdmin; discountAmount: number } {
  const normalized = normalizePromoCode(rawCode)
  const promo = db.promoCodes.find(p => normalizePromoCode(p.code) === normalized)
  if (!promo) {
    throw new MockApiError(422, 'PROMO_CODE_NOT_FOUND', 'کد تخفیف یافت نشد.', {
      code: normalized,
    })
  }
  if (!promo.is_active) {
    throw new MockApiError(422, 'PROMO_CODE_INACTIVE', 'این کد تخفیف فعال نیست.', {
      code: promo.code,
    })
  }
  const nowMs = Date.now()
  if (promo.valid_from && nowMs < new Date(promo.valid_from).getTime()) {
    throw new MockApiError(
      422,
      'PROMO_CODE_NOT_STARTED',
      'زمان استفاده از این کد تخفیف هنوز شروع نشده است.',
      { code: promo.code }
    )
  }
  if (promo.valid_until && nowMs > new Date(promo.valid_until).getTime()) {
    throw new MockApiError(422, 'PROMO_CODE_EXPIRED', 'این کد تخفیف منقضی شده است.', {
      code: promo.code,
    })
  }
  if (subtotal < promo.min_order_amount) {
    throw new MockApiError(
      422,
      'PROMO_CODE_MIN_ORDER',
      `حداقل مبلغ سفارش برای استفاده از این کد تخفیف ${promo.min_order_amount.toLocaleString('en-US')} تومان است.`,
      { min_order_amount: promo.min_order_amount, subtotal }
    )
  }
  const aliveUsages = db.promoUsages.filter(
    u => u.promo_code_id === promo.id && u.deleted_at === null
  )
  if (promo.max_total_uses !== null && aliveUsages.length >= promo.max_total_uses) {
    throw new MockApiError(
      422,
      'PROMO_CODE_TOTAL_LIMIT',
      'ظرفیت استفاده از این کد تخفیف تکمیل شده است.',
      { code: promo.code }
    )
  }
  const customerUses = aliveUsages.filter(u => u.customer_id === customerId).length
  if (customerUses >= promo.max_uses_per_customer) {
    throw new MockApiError(
      422,
      'PROMO_CODE_CUSTOMER_LIMIT',
      'شما به سقف استفاده از این کد تخفیف رسیده‌اید.',
      { code: promo.code }
    )
  }
  if (promo.first_order_only) {
    const hasPaidOrder = db.orders.some(
      o => o.customer_id === customerId && o.paid_at !== null
    )
    if (hasPaidOrder) {
      throw new MockApiError(
        422,
        'PROMO_CODE_FIRST_ORDER_ONLY',
        'این کد تخفیف فقط برای اولین سفارش قابل استفاده است.',
        { code: promo.code }
      )
    }
  }
  let discount =
    promo.discount_type === 'PERCENTAGE'
      ? Math.floor((subtotal * promo.discount_value) / 100)
      : promo.discount_value
  if (promo.discount_type === 'PERCENTAGE' && promo.max_discount_amount !== null) {
    discount = Math.min(discount, promo.max_discount_amount)
  }
  const discountAmount = Math.max(0, Math.min(discount, subtotal))
  return { promo, discountAmount }
}

const PAYMENT_METHODS: PaymentMethod[] = ['ONLINE', 'CASH', 'CARD_POS']

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'INGREDIENTS',
  'SALARIES',
  'DELIVERY',
  'RENT_UTILITIES',
  'OTHER',
]

const REPORTING_PAYMENT_STATUSES: PaymentStatus[] = ['PAID', 'AWAITING_REFUND', 'REFUNDED']

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + deltaDays)
  return dt.toISOString().slice(0, 10)
}

function monthStartOf(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`
}

function shiftMonthStart(monthStart: string, deltaMonths: number): string {
  const index =
    Number(monthStart.slice(0, 4)) * 12 + Number(monthStart.slice(5, 7)) - 1 + deltaMonths
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  return `${year}-${String(month).padStart(2, '0')}-01`
}

function monthEndOf(monthStart: string): string {
  return shiftIsoDate(shiftMonthStart(monthStart, 1), -1)
}

function resolveReportRange(
  period: AnalyticsPeriod,
  rawFrom?: string,
  rawTo?: string
): { dateFrom: string; dateTo: string } {
  const today = todayIsoDate()
  if (period === 'custom' || rawFrom || rawTo) {
    if (!rawFrom || !rawTo) {
      throw new MockApiError(
        422,
        'INVALID_DATE_RANGE',
        'برای بازه دلخواه، تاریخ شروع و پایان الزامی است.'
      )
    }
    if (rawFrom > rawTo) {
      throw new MockApiError(
        422,
        'INVALID_DATE_RANGE',
        'تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.'
      )
    }
    return { dateFrom: rawFrom, dateTo: rawTo }
  }
  if (period === '7d') {
    return { dateFrom: shiftIsoDate(today, -6), dateTo: today }
  }
  if (period === '30d') {
    return { dateFrom: shiftIsoDate(today, -29), dateTo: today }
  }
  return { dateFrom: today, dateTo: today }
}

function emptyPaymentMethodBreakdown(): PaymentMethodBreakdown {
  const breakdown = {} as PaymentMethodBreakdown
  for (const method of PAYMENT_METHODS) {
    breakdown[method] = { count: 0, amount: 0 }
  }
  return breakdown
}

function emptyExpensesByCategory(): ExpensesByCategory {
  const breakdown = {} as ExpensesByCategory
  for (const category of EXPENSE_CATEGORIES) {
    breakdown[category] = { count: 0, amount: 0 }
  }
  return breakdown
}

function emptyRevenueBreakdown(): RevenueBreakdown {
  return {
    subtotal: 0,
    delivery_fees: 0,
    packaging_fees: 0,
    promo_discounts: 0,
    reward_discounts: 0,
  }
}

function paymentMethodBreakdownOf(orders: MockOrderRecord[]): PaymentMethodBreakdown {
  const breakdown = emptyPaymentMethodBreakdown()
  for (const order of orders) {
    const bucket: PaymentMethodTotal | undefined = breakdown[order.payment_method]
    if (!bucket) continue
    bucket.count += 1
    bucket.amount += order.total_amount
  }
  return breakdown
}

function liveExpenses(db: MockDatabaseState): MockExpenseRow[] {
  return db.expenses.filter(row => row.deleted_at === null)
}

function toExpenseAdmin(db: MockDatabaseState, row: MockExpenseRow): ExpenseAdmin {
  const recorder =
    row.recorded_by_id === null
      ? null
      : db.customers.find(c => c.id === row.recorded_by_id) ?? null
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    amount: row.amount,
    expense_date: row.expense_date,
    notes: row.notes,
    recorded_by_phone: recorder?.phone ?? null,
    recorded_by_name: recorder?.full_name ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function toReconciliationRow(order: MockOrderRecord): ReconciliationOrderRow {
  return {
    id: order.id,
    daily_number: order.daily_number,
    customer_phone: orderCustomerPhone(order),
    total_amount: order.total_amount,
    status: order.status,
    payment_status: order.payment_status,
    refund_card_number: order.refund_card_number,
    refund_tracking_code: order.refund_tracking_code,
    refunded_by_phone: order.refunded_by_phone,
    refunded_at: order.refunded_at,
    canceled_at: order.canceled_at,
  }
}

function toCashShiftAdmin(db: MockDatabaseState, row: MockCashShiftRow): CashShiftAdmin {
  const opener = db.customers.find(c => c.id === row.opened_by_id)
  const closer =
    row.closed_by_id === null
      ? null
      : db.customers.find(c => c.id === row.closed_by_id) ?? null
  return {
    id: row.id,
    status: row.status,
    opened_by_phone: opener?.phone ?? '',
    opened_by_name: opener?.full_name ?? '',
    closed_by_phone: closer?.phone ?? null,
    closed_by_name: closer?.full_name ?? null,
    opened_at: row.opened_at,
    closed_at: row.closed_at,
    opening_float: row.opening_float,
    expected_cash: row.expected_cash,
    expected_card_pos: row.expected_card_pos,
    online_sales_total: row.online_sales_total,
    actual_cash_counted: row.actual_cash_counted,
    actual_card_pos_counted: row.actual_card_pos_counted,
    cash_discrepancy: row.cash_discrepancy,
    card_pos_discrepancy: row.card_pos_discrepancy,
    closing_notes: row.closing_notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function shiftSalesTotals(
  db: MockDatabaseState,
  openedAt: string,
  closedAt: string
): { cash: number; card_pos: number; online: number; paid_orders_count: number } {
  const windowOrders = db.orders.filter(
    order =>
      order.paid_at !== null &&
      order.paid_at >= openedAt &&
      order.paid_at <= closedAt &&
      REPORTING_PAYMENT_STATUSES.includes(order.payment_status)
  )
  let cash = 0
  let cardPos = 0
  let online = 0
  for (const order of windowOrders) {
    if (order.payment_method === 'CASH') cash += order.total_amount
    else if (order.payment_method === 'CARD_POS') cardPos += order.total_amount
    else online += order.total_amount
  }
  return {
    cash,
    card_pos: cardPos,
    online,
    paid_orders_count: windowOrders.length,
  }
}

function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value)
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`
  }
  return raw
}

function renderCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [headers.map(csvCell).join(',')]
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

function csvTimestamp(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

interface RangeRevenueTotals {
  gross: number
  ordersCount: number
  breakdown: RevenueBreakdown
  byMethod: PaymentMethodBreakdown
}

function computeRangeRevenue(
  db: MockDatabaseState,
  dateFrom: string,
  dateTo: string
): RangeRevenueTotals {
  const orders = db.orders.filter(order => {
    if (!order.paid_at) return false
    const day = order.paid_at.slice(0, 10)
    return day >= dateFrom && day <= dateTo
  })
  const breakdown = emptyRevenueBreakdown()
  let gross = 0
  for (const order of orders) {
    gross += order.total_amount
    breakdown.subtotal += order.subtotal
    breakdown.delivery_fees += order.delivery_fee
    breakdown.packaging_fees += order.packaging_fee ?? 0
    breakdown.promo_discounts += order.discount_amount ?? 0
    breakdown.reward_discounts += order.reward_discount_amount ?? 0
  }
  return {
    gross,
    ordersCount: orders.length,
    breakdown,
    byMethod: paymentMethodBreakdownOf(orders),
  }
}

function computeRangeRefunds(
  db: MockDatabaseState,
  dateFrom: string,
  dateTo: string
): { count: number; amount: number } {
  const refunded = db.orders.filter(order => {
    if (!order.refunded_at) return false
    const day = order.refunded_at.slice(0, 10)
    return day >= dateFrom && day <= dateTo
  })
  return {
    count: refunded.length,
    amount: refunded.reduce((sum, order) => sum + order.total_amount, 0),
  }
}

interface RangeExpenseTotals {
  total: number
  count: number
  byCategory: ExpensesByCategory
}

function computeRangeExpenses(
  db: MockDatabaseState,
  dateFrom: string,
  dateTo: string
): RangeExpenseTotals {
  const rows = liveExpenses(db).filter(
    row => row.expense_date >= dateFrom && row.expense_date <= dateTo
  )
  const byCategory = emptyExpensesByCategory()
  let total = 0
  for (const row of rows) {
    total += row.amount
    const bucket: ExpenseCategoryTotal | undefined = byCategory[row.category]
    if (!bucket) continue
    bucket.count += 1
    bucket.amount += row.amount
  }
  return { total, count: rows.length, byCategory }
}

function summarizeSeriesBuckets(
  points: ProfitLossSeriesPoint[]
): ProfitLossSeriesSummary {
  return points.reduce<ProfitLossSeriesSummary>(
    (summary, point) => ({
      gross_revenue: summary.gross_revenue + point.gross_revenue,
      refunded_amount: summary.refunded_amount + point.refunded_amount,
      net_revenue: summary.net_revenue + point.net_revenue,
      total_expenses: summary.total_expenses + point.total_expenses,
      net_profit: summary.net_profit + point.net_profit,
      orders_count: summary.orders_count + point.orders_count,
    }),
    {
      gross_revenue: 0,
      refunded_amount: 0,
      net_revenue: 0,
      total_expenses: 0,
      net_profit: 0,
      orders_count: 0,
    }
  )
}

export const storefrontApi = {
  auth: {
    async requestOtp(payload: OTPRequestPayload): Promise<OTPRequestResponse> {
      await delayMock(120)
      const normalized = normalizeIranPhone(payload.phone)
      const code = String(Math.floor(100000 + Math.random() * 900000))
      const auth = readMockAuthSession()
      auth.pendingOtps[normalized] = {
        code,
        expiresAt: Date.now() + 120_000,
      }
      writeMockAuthSession(auth)
      return {
        message: 'کد تایید ارسال شد.',
        expires_in: 120,
        dev_code: code,
      }
    },

    async verifyOtp(payload: OTPVerifyPayload): Promise<OTPVerifyResponse> {
      await delayMock(140)
      const normalized = normalizeIranPhone(payload.phone)
      const auth = readMockAuthSession()
      const record = auth.pendingOtps[normalized]
      if (!record || record.expiresAt < Date.now()) {
        throw new MockApiError(400, 'OTP_EXPIRED', 'کد تایید منقضی شده یا وجود ندارد.')
      }
      if (record.code !== (payload.code || '').trim()) {
        throw new MockApiError(400, 'OTP_INVALID', 'کد تایید وارد شده نادرست است.')
      }
      delete auth.pendingOtps[normalized]

      const db = readMockDb()
      let customer = db.customers.find(c => c.phone === normalized)
      if (!customer) {
        const nowIso = new Date().toISOString()
        customer = {
          id: db.nextIds.customer++,
          phone: normalized,
          full_name: '',
          birth_date: null,
          subscription_code: null,
          subscription_issued_at: null,
          is_blocked: false,
          is_active: true,
          is_staff: false,
          is_superuser: false,
          date_joined: nowIso,
          created_at: nowIso,
        }
        db.customers.push(customer)
        writeMockDb(db)
      }

      if (customer.is_blocked) {
        throw new MockApiError(403, 'ACCOUNT_BLOCKED', 'حساب کاربری شما مسدود شده است.')
      }
      if (!customer.is_active) {
        throw new MockApiError(403, 'ACCOUNT_INACTIVE', 'حساب کاربری شما غیرفعال است.')
      }

      const access = `mock.jwt.access.${customer.id}.${Date.now()}`
      const refresh = `mock.jwt.refresh.${customer.id}.${Date.now()}`
      auth.customerId = customer.id
      auth.accessToken = access
      auth.refreshToken = refresh
      writeMockAuthSession(auth)

      return {
        user: toCustomerProfile(customer),
        access,
        refresh,
      }
    },

    async refreshToken(refresh: string): Promise<TokenRefreshResponse> {
      await delayMock(80)
      const auth = readMockAuthSession()
      if (
        !refresh ||
        auth.blacklistedRefreshTokens.includes(refresh) ||
        auth.refreshToken !== refresh ||
        !auth.customerId
      ) {
        throw new MockApiError(401, 'TOKEN_INVALID', 'توکن نشست نامعتبر یا منقضی شده است.')
      }
      auth.blacklistedRefreshTokens.push(refresh)
      const nextAccess = `mock.jwt.access.${auth.customerId}.${Date.now()}`
      const nextRefresh = `mock.jwt.refresh.${auth.customerId}.${Date.now()}`
      auth.accessToken = nextAccess
      auth.refreshToken = nextRefresh
      writeMockAuthSession(auth)
      return { access: nextAccess, refresh: nextRefresh }
    },

    async logout(): Promise<void> {
      await delayMock(60)
      const auth = readMockAuthSession()
      if (auth.refreshToken) {
        auth.blacklistedRefreshTokens.push(auth.refreshToken)
      }
      auth.customerId = null
      auth.accessToken = null
      auth.refreshToken = null
      writeMockAuthSession(auth)
    },

    async me(): Promise<CustomerProfile> {
      await delayMock(60)
      const { customer } = requireAuthenticatedCustomer()
      return toCustomerProfile(customer)
    },

    async updateMe(payload: CustomerProfileUpdatePayload): Promise<CustomerProfile> {
      await delayMock(80)
      const { db, customer } = requireAuthenticatedCustomer()
      if (payload.full_name !== undefined) {
        const trimmedName = payload.full_name.trim()
        if (!trimmedName) {
          throw new MockApiError(422, 'VALIDATION_ERROR', 'نام و نام خانوادگی نمی‌تواند خالی باشد.', {
            full_name: 'نام و نام خانوادگی نمی‌تواند خالی باشد.',
          })
        }
        customer.full_name = trimmedName
      }
      if (payload.birth_date !== undefined) {
        if (payload.birth_date === null || payload.birth_date === '') {
          customer.birth_date = null
        } else {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.birth_date)) {
            throw new MockApiError(422, 'VALIDATION_ERROR', 'فرمت تاریخ تولد نامعتبر است.', {
              birth_date: 'فرمت تاریخ باید YYYY-MM-DD باشد.',
            })
          }
          const today = new Date().toISOString().slice(0, 10)
          if (payload.birth_date > today) {
            throw new MockApiError(422, 'VALIDATION_ERROR', 'تاریخ تولد نمی‌تواند در آینده باشد.', {
              birth_date: 'تاریخ تولد نمی‌تواند در آینده باشد.',
            })
          }
          customer.birth_date = payload.birth_date
        }
      }
      writeMockDb(db)
      return toCustomerProfile(customer)
    },

    async listAddresses(): Promise<CustomerAddress[]> {
      await delayMock(70)
      const { db, customer } = requireAuthenticatedCustomer()
      return db.addresses
        .filter(a => a.customer_id === customer.id)
        .sort((a, b) => Number(b.is_default) - Number(a.is_default) || b.id - a.id)
        .map(({ customer_id: _cid, ...rest }) => rest)
    },

    async createAddress(payload: CustomerAddressPayload): Promise<CustomerAddress> {
      await delayMock(90)
      const { db, customer } = requireAuthenticatedCustomer()
      const cleaned = (payload.address_text || '').trim()
      if (!cleaned) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'آدرس نمی‌تواند خالی باشد.', {
          address_text: 'آدرس نمی‌تواند خالی باشد.',
        })
      }
      const nowIso = new Date().toISOString()

      if (payload.replace_address_id !== undefined) {
        const target = db.addresses.find(
          a => a.id === payload.replace_address_id && a.customer_id === customer.id
        )
        if (!target) {
          throw new MockApiError(404, 'ADDRESS_NOT_FOUND', 'آدرس یافت نشد.')
        }
        for (const row of db.addresses) {
          if (row.customer_id === customer.id && row.id !== target.id && row.is_default) {
            row.is_default = false
            row.updated_at = nowIso
          }
        }
        target.title = (payload.title || '').trim()
        target.address_text = cleaned
        target.recipient_name = (payload.recipient_name || customer.full_name || '').trim()
        target.recipient_phone = (payload.recipient_phone || customer.phone || '').trim()
        target.is_out_of_zone = Boolean(payload.is_out_of_zone)
        target.is_default = true
        target.updated_at = nowIso
        writeMockDb(db)
        const { customer_id: _cid, ...address } = target
        return address
      }

      const existingCount = db.addresses.filter(a => a.customer_id === customer.id).length
      if (existingCount >= 4) {
        const limitMessage =
          'شما حداکثر می‌توانید ۴ آدرس ثبت کنید. برای افزودن آدرس جدید، ابتدا یکی از آدرس‌های قبلی را ویرایش یا حذف کنید.'
        throw new MockApiError(422, 'ADDRESS_LIMIT_REACHED', limitMessage, {
          addresses: limitMessage,
        })
      }

      for (const row of db.addresses) {
        if (row.customer_id === customer.id && row.is_default) {
          row.is_default = false
          row.updated_at = nowIso
        }
      }
      const created: CustomerAddress & { customer_id: number } = {
        id: db.nextIds.address++,
        customer_id: customer.id,
        title: (payload.title || '').trim(),
        address_text: cleaned,
        recipient_name: (payload.recipient_name || customer.full_name || '').trim(),
        recipient_phone: (payload.recipient_phone || customer.phone || '').trim(),
        is_out_of_zone: Boolean(payload.is_out_of_zone),
        is_default: true,
        created_at: nowIso,
        updated_at: nowIso,
      }
      db.addresses.push(created)
      writeMockDb(db)
      const { customer_id: _cid, ...address } = created
      return address
    },

    async setDefaultAddress(id: number): Promise<CustomerAddress> {
      await delayMock(70)
      const { db, customer } = requireAuthenticatedCustomer()
      const row = db.addresses.find(a => a.id === id && a.customer_id === customer.id)
      if (!row) {
        throw new MockApiError(404, 'ADDRESS_NOT_FOUND', 'آدرس یافت نشد.')
      }
      const nowIso = new Date().toISOString()
      for (const other of db.addresses) {
        if (other.customer_id === customer.id && other.id !== row.id && other.is_default) {
          other.is_default = false
          other.updated_at = nowIso
        }
      }
      if (!row.is_default) {
        row.is_default = true
        row.updated_at = nowIso
      }
      writeMockDb(db)
      const { customer_id: _cid, ...address } = row
      return address
    },

    async updateAddress(id: number, payload: Partial<CustomerAddressPayload>): Promise<CustomerAddress> {
      await delayMock(90)
      const { db, customer } = requireAuthenticatedCustomer()
      const row = db.addresses.find(a => a.id === id && a.customer_id === customer.id)
      if (!row) {
        throw new MockApiError(404, 'ADDRESS_NOT_FOUND', 'آدرس یافت نشد.')
      }
      const nowIso = new Date().toISOString()
      if (payload.address_text !== undefined) {
        const cleaned = payload.address_text.trim()
        if (!cleaned) {
          throw new MockApiError(422, 'VALIDATION_ERROR', 'آدرس نمی‌تواند خالی باشد.', {
            address_text: 'آدرس نمی‌تواند خالی باشد.',
          })
        }
        row.address_text = cleaned
      }
      if (payload.title !== undefined) row.title = payload.title.trim()
      if (payload.recipient_name !== undefined) row.recipient_name = payload.recipient_name.trim()
      if (payload.recipient_phone !== undefined) row.recipient_phone = payload.recipient_phone.trim()
      if (payload.is_out_of_zone !== undefined) row.is_out_of_zone = payload.is_out_of_zone
      if (payload.is_default === true) {
        for (const other of db.addresses) {
          if (other.customer_id === customer.id && other.id !== row.id) {
            other.is_default = false
            other.updated_at = nowIso
          }
        }
        row.is_default = true
      } else if (payload.is_default === false) {
        row.is_default = false
      }
      row.updated_at = nowIso
      writeMockDb(db)
      const { customer_id: _cid, ...address } = row
      return address
    },

    async deleteAddress(id: number): Promise<void> {
      await delayMock(70)
      const { db, customer } = requireAuthenticatedCustomer()
      const idx = db.addresses.findIndex(a => a.id === id && a.customer_id === customer.id)
      if (idx === -1) {
        throw new MockApiError(404, 'ADDRESS_NOT_FOUND', 'آدرس یافت نشد.')
      }
      db.addresses.splice(idx, 1)
      writeMockDb(db)
    },
  },

  catalog: {
    async getMenu(): Promise<StorefrontMenuResponse> {
      await delayMock(70)
      const db = readMockDb()
      const activeCats = [...db.categories]
        .filter(c => c.is_active)
        .sort((a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name, 'fa'))

      const categories: MenuCategoryPublic[] = activeCats.map(cat => {
        const catProducts = db.products
          .filter(p => p.category.id === cat.id && p.status !== 'HIDDEN')
          .sort((a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name, 'fa'))
          .map(toMenuProductPublic)
        return {
          ...toCategoryPublic(cat),
          products: catProducts,
        }
      })
      return { categories }
    },

    async getProducts(params: ProductSearchParams = {}): Promise<ProductListResponse> {
      await delayMock(80)
      const items = buildPublicProductList(params).map(toProductSummaryPublic)
      const limit = Math.min(params.limit ?? 20, 100)
      const page = paginateSlice(items, limit, params.offset ?? 0)
      const normalizedQ = normalizeSearchQuery(params.q)
      if (normalizedQ && page.count === 0) {
        const db = readMockDb()
        const activeCatIds = new Set(db.categories.filter(c => c.is_active).map(c => c.id))
        const productNames = db.products
          .filter(p => p.status !== 'HIDDEN' && activeCatIds.has(p.category.id))
          .map(p => p.name)
        const categoryNames = db.categories.filter(c => c.is_active).map(c => c.name)
        const didYouMean = findDidYouMeanName(normalizedQ, productNames, categoryNames)
        if (didYouMean) {
          return { ...page, did_you_mean: didYouMean }
        }
      }
      return page
    },

    async getSuggestions(q = '', limit = 5): Promise<ProductSuggestionsResponse> {
      await delayMock(70)
      const normalized = normalizeSearchQuery(q)
      if (!normalized) {
        return { results: [], did_you_mean: null }
      }
      const clampedLimit = Math.min(Math.max(1, limit), 10)
      const db = readMockDb()
      const activeCatIds = new Set(db.categories.filter(c => c.is_active).map(c => c.id))
      const publicProducts = db.products.filter(
        p => p.status !== 'HIDDEN' && activeCatIds.has(p.category.id)
      )

      const salesByName = new Map<string, number>()
      for (const order of db.orders) {
        if (
          order.payment_status === 'PAID' &&
          (order.status === 'PROCESSING' || order.status === 'READY' || order.status === 'COMPLETED')
        ) {
          for (const line of order.items) {
            salesByName.set(
              line.product_name_snapshot,
              (salesByName.get(line.product_name_snapshot) ?? 0) + line.quantity
            )
          }
        }
      }

      const matches = publicProducts
        .filter(p => matchesAutocompleteTerm({ name: p.name }, normalized))
        .sort((a, b) => {
          const scoreA = computeRelevanceScore(
            { name: a.name, slug: a.slug, description: a.description, categoryName: a.category.name },
            normalized
          )
          const scoreB = computeRelevanceScore(
            { name: b.name, slug: b.slug, description: b.description, categoryName: b.category.name },
            normalized
          )
          if (scoreB !== scoreA) return scoreB - scoreA
          const salesDiff = (salesByName.get(b.name) ?? 0) - (salesByName.get(a.name) ?? 0)
          if (salesDiff !== 0) return salesDiff
          if (a.display_order !== b.display_order) return a.display_order - b.display_order
          return a.name.localeCompare(b.name, 'fa') || a.id - b.id
        })

      let didYouMean: string | null = null
      if (matches.length === 0) {
        const productNames = publicProducts.map(p => p.name)
        const categoryNames = db.categories.filter(c => c.is_active).map(c => c.name)
        didYouMean = findDidYouMeanName(normalized, productNames, categoryNames)
        if (!didYouMean) {
          const vocab = Array.from(
            new Set(
              publicProducts
                .flatMap(p => iterIndexTokens(p.name))
                .filter(word => word.length >= 3 && !/^\d+$/.test(word))
            )
          )
          didYouMean = suggestCorrectedTerm(normalized, vocab)
        }
      }

      const results: ProductSuggestionPublic[] = matches.slice(0, clampedLimit).map(p => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        compare_at_price: p.compare_at_price,
        discount_percent: p.discount_percent,
        status: p.status,
        image_url: p.webp_image_url || p.image_url,
      }))

      return { results, did_you_mean: didYouMean }
    },

    async getUpsell(): Promise<UpsellResponse> {
      await delayMock(60)
      const db = readMockDb()
      const activeCatIds = new Set(db.categories.filter(c => c.is_active).map(c => c.id))
      const salesByProductName = new Map<string, number>()
      for (const order of db.orders) {
        if (
          order.payment_status === 'PAID' &&
          (order.status === 'PROCESSING' || order.status === 'READY' || order.status === 'COMPLETED')
        ) {
          for (const line of order.items) {
            salesByProductName.set(
              line.product_name_snapshot,
              (salesByProductName.get(line.product_name_snapshot) ?? 0) + line.quantity
            )
          }
        }
      }

      const products: UpsellProductPublic[] = db.products
        .filter(
          p =>
            p.status === 'AVAILABLE' &&
            !p.is_main_dish &&
            activeCatIds.has(p.category.id)
        )
        .sort((a, b) => {
          const salesDiff = (salesByProductName.get(b.name) ?? 0) - (salesByProductName.get(a.name) ?? 0)
          if (salesDiff !== 0) return salesDiff
          if (a.display_order !== b.display_order) return a.display_order - b.display_order
          return a.name.localeCompare(b.name, 'fa') || a.id - b.id
        })
        .slice(0, 8)
        .map(p => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          price: p.price,
          compare_at_price: p.compare_at_price,
          discount_percent: p.discount_percent,
          status: p.status,
          image_url: p.webp_image_url || p.image_url,
          category_id: p.category.id,
        }))

      return { products }
    },

    async getProductBySlug(slug: string): Promise<ProductDetailPublic> {
      await delayMock(70)
      const db = readMockDb()
      const product = db.products.find(
        p => p.slug === slug && p.status !== 'HIDDEN' && p.category.is_active
      )
      if (!product) {
        throw new MockApiError(404, 'PRODUCT_NOT_FOUND', 'محصول مورد نظر یافت نشد.')
      }
      const addons = resolveProductAddons(product.id, db.productAddons, db.addons, false).map(
        ({ addon_id, name, price, min_quantity, max_quantity }) => ({
          addon_id,
          name,
          price,
          min_quantity,
          max_quantity,
        })
      )
      return {
        ...toProductSummaryPublic(product),
        addons,
      }
    },

    async getLuckyWheel(categorySlug?: string): Promise<LuckyWheelResponse> {
      await delayMock(70)
      const db = readMockDb()
      if (categorySlug) {
        const cat = db.categories.find(c => c.slug === categorySlug && c.is_active)
        if (!cat) {
          throw new MockApiError(404, 'CATEGORY_NOT_FOUND', 'دسته‌بندی مورد نظر یافت نشد.')
        }
      }
      const excludedSlugs = new Set(['drinks', 'cakes', 'puddings', 'desserts'])
      const products: LuckyWheelProduct[] = db.products
        .filter(
          p =>
            p.status === 'AVAILABLE' &&
            p.is_main_dish &&
            p.category.is_active &&
            !excludedSlugs.has(p.category.slug) &&
            (!categorySlug || p.category.slug === categorySlug)
        )
        .map(p => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          price: p.price,
          category_id: p.category.id,
          image_url: p.webp_image_url || p.image_url,
        }))
      return { products }
    },

    async listFavorites(): Promise<ProductSummaryPublic[]> {
      await delayMock(60)
      const { db, customer } = requireAuthenticatedCustomer()
      const activeCategoryIds = new Set(db.categories.filter(c => c.is_active).map(c => c.id))
      return db.favorites
        .filter(f => f.customer_id === customer.id && !f.deleted_at)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(f => {
          const p = db.products.find(
            prod =>
              prod.id === f.product_id &&
              prod.status !== 'HIDDEN' &&
              activeCategoryIds.has(prod.category.id)
          )
          return p ? toProductSummaryPublic(p) : null
        })
        .filter((row): row is ProductSummaryPublic => row !== null)
    },

    async addFavorite(productId: number): Promise<FavoriteProductResponse> {
      await delayMock(60)
      const { db, customer } = requireAuthenticatedCustomer()
      const product = db.products.find(
        p => p.id === productId && p.status !== 'HIDDEN' && p.category.is_active
      )
      if (!product) {
        throw new MockApiError(404, 'PRODUCT_NOT_FOUND', 'محصول مورد نظر یافت نشد.')
      }
      const existing = db.favorites.find(
        f => f.customer_id === customer.id && f.product_id === product.id
      )
      if (!existing) {
        db.favorites.unshift({
          id: db.nextIds.favorite++,
          customer_id: customer.id,
          product_id: product.id,
          deleted_at: null,
          created_at: new Date().toISOString(),
        })
        writeMockDb(db)
      } else if (existing.deleted_at) {
        existing.deleted_at = null
        existing.created_at = new Date().toISOString()
        writeMockDb(db)
      }
      return {
        product_id: product.id,
        is_favorite: true,
      }
    },

    async removeFavorite(productId: number): Promise<void> {
      await delayMock(50)
      const { db, customer } = requireAuthenticatedCustomer()
      const existing = db.favorites.find(
        f => f.customer_id === customer.id && f.product_id === productId && !f.deleted_at
      )
      if (existing) {
        existing.deleted_at = new Date().toISOString()
        writeMockDb(db)
      }
    },
  },

  notifications: {
    async list(
      params: { is_read?: boolean; limit?: number; offset?: number } = {}
    ): Promise<PaginatedResponse<CustomerNotification>> {
      await delayMock(60)
      const { db, customer } = requireAuthenticatedCustomer()
      let rows = db.notifications.filter(n => n.customer_id === customer.id)
      if (params.is_read !== undefined) {
        rows = rows.filter(n => n.is_read === params.is_read)
      }
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
      return paginateSlice(rows.map(toCustomerNotification), params.limit ?? 20, params.offset ?? 0)
    },

    async unreadCount(): Promise<NotificationUnreadCountResponse> {
      await delayMock(40)
      const { db, customer } = requireAuthenticatedCustomer()
      const unread_count = db.notifications.filter(
        n => n.customer_id === customer.id && !n.is_read
      ).length
      return { unread_count }
    },

    async markRead(notificationId: number): Promise<CustomerNotification> {
      await delayMock(50)
      const { db, customer } = requireAuthenticatedCustomer()
      const row = db.notifications.find(
        n => n.id === notificationId && n.customer_id === customer.id
      )
      if (!row) {
        throw new MockApiError(404, 'NOTIFICATION_NOT_FOUND', 'اعلان مورد نظر یافت نشد.')
      }
      if (!row.is_read) {
        row.is_read = true
        row.read_at = new Date().toISOString()
        writeMockDb(db)
      }
      return toCustomerNotification(row)
    },

    async markAllRead(): Promise<NotificationReadAllResponse> {
      await delayMock(50)
      const { db, customer } = requireAuthenticatedCustomer()
      const nowIso = new Date().toISOString()
      let updated_count = 0
      for (const n of db.notifications) {
        if (n.customer_id === customer.id && !n.is_read) {
          n.is_read = true
          n.read_at = nowIso
          updated_count += 1
        }
      }
      if (updated_count > 0) {
        writeMockDb(db)
      }
      return { updated_count }
    },
  },

  rewards: {
    async list(status: 'available' | 'all' = 'available'): Promise<CustomerRewardStorefront[]> {
      await delayMock(60)
      const { db, customer } = requireAuthenticatedCustomer()
      const templateById = new Map(db.rewardTemplates.map(t => [t.id, t]))
      const rows = db.customerRewards
        .filter(r => r.customer_id === customer.id)
        .filter(r => (status === 'all' ? true : isRewardUsable(r, templateById.get(r.template_id))))
        .sort((a, b) => a.valid_until.localeCompare(b.valid_until) || b.id - a.id)
      return rows.map(r => toCustomerRewardStorefront(db, r))
    },
  },

  cms: {
    async getRestaurantStatus(): Promise<RestaurantStatus> {
      await delayMock(50)
      const db = readMockDb()
      const s = db.restaurantSettings
      return {
        is_open: computeIsRestaurantOpen(s.open_time, s.close_time, s.is_temporarily_closed),
        is_temporarily_closed: s.is_temporarily_closed,
        open_time: s.open_time,
        close_time: s.close_time,
        support_phone: s.support_phone || '',
        in_zone_delivery_fee: s.in_zone_delivery_fee,
        out_zone_delivery_fee: s.out_zone_delivery_fee,
        min_delivery_order_amount: s.min_delivery_order_amount ?? 0,
        packaging_fee: s.packaging_fee ?? 0,
        prep_time_buffer_minutes: s.prep_time_buffer_minutes,
        subscription_min_orders: s.subscription_min_orders ?? 5,
      }
    },

    async getSiteSections(): Promise<SiteSectionsMap> {
      await delayMock(50)
      const db = readMockDb()
      return structuredClone(db.siteSections)
    },

    async getSiteSection<K extends SiteSectionKey>(
      key: K
    ): Promise<{ key: K; content: SiteSectionsMap[K] }> {
      await delayMock(50)
      const db = readMockDb()
      return {
        key,
        content: structuredClone(db.siteSections[key]),
      }
    },

    async getMediaAssets(kind?: MediaAssetKind): Promise<MediaAssetPublic[]> {
      await delayMock(50)
      const db = readMockDb()
      return db.mediaAssets
        .filter(m => !kind || m.kind === kind)
        .map(m => ({
          kind: m.kind,
          title: m.title,
          alt_text: m.alt_text,
          url: m.webp_file || m.file || null,
        }))
    },
  },

  orders: {
    async listOrders(limit = 20, offset = 0): Promise<PaginatedResponse<OrderRead>> {
      expireStalePendingOrders()
      await delayMock(90)
      const { db, customer } = requireAuthenticatedCustomer()
      const rows = db.orders
        .filter(o => o.customer_id === customer.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(toOrderRead)
      return paginateSlice(rows, limit, offset)
    },

    async getOrder(orderId: number): Promise<OrderRead> {
      expireStalePendingOrders()
      await delayMock(70)
      const { db, customer } = requireAuthenticatedCustomer()
      const order = db.orders.find(o => o.id === orderId && o.customer_id === customer.id)
      if (!order) {
        throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش مورد نظر یافت نشد.')
      }
      return toOrderRead(order)
    },

    async validatePromo(payload: ValidatePromoPayload): Promise<ValidatePromoResponse> {
      await delayMock(70)
      const { db, customer } = requireAuthenticatedCustomer()
      const { promo, discountAmount } = evaluatePromoCode(
        db,
        customer.id,
        payload.code,
        Math.max(0, Math.round(payload.subtotal))
      )
      const subtotal = Math.max(0, Math.round(payload.subtotal))
      return {
        code: promo.code,
        discount_type: promo.discount_type,
        discount_value: promo.discount_value,
        discount_amount: discountAmount,
        subtotal,
        discounted_subtotal: subtotal - discountAmount,
      }
    },

    async requestCancellation(orderId: number, reason = ''): Promise<OrderRead> {
      expireStalePendingOrders()
      await delayMock(90)
      const { db, customer } = requireAuthenticatedCustomer()
      const order = db.orders.find(o => o.id === orderId && o.customer_id === customer.id)
      if (!order) {
        throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش مورد نظر یافت نشد.')
      }
      if (order.payment_status !== 'PAID') {
        throw new MockApiError(
          409,
          'INVALID_ORDER_STATE',
          'فقط سفارش‌های پرداخت‌شده قابل درخواست لغو هستند.'
        )
      }
      if (order.status !== 'PROCESSING' && order.status !== 'READY') {
        throw new MockApiError(
          409,
          'INVALID_ORDER_STATE',
          'در وضعیت فعلی سفارش امکان درخواست لغو وجود ندارد.'
        )
      }
      if (order.cancellation_requested) {
        throw new MockApiError(
          409,
          'INVALID_ORDER_STATE',
          'درخواست لغو این سفارش قبلاً ثبت شده است.'
        )
      }
      if (order.cancellation_rejected) {
        throw new MockApiError(
          409,
          'INVALID_ORDER_STATE',
          'درخواست لغو این سفارش قبلاً رد شده است.'
        )
      }
      order.cancellation_requested = true
      order.cancellation_request_reason = reason.trim()
      order.cancellation_requested_at = new Date().toISOString()
      writeMockDb(db)
      publishMockOrderEvent(order, 'order.cancellation_requested')
      return toOrderRead(order)
    },

    async reorder(orderId: number): Promise<ReorderResponse> {
      await delayMock(90)
      const { db, customer } = requireAuthenticatedCustomer()
      const order = db.orders.find(o => o.id === orderId && o.customer_id === customer.id)
      if (!order) {
        throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش مورد نظر یافت نشد.')
      }

      const items: ReorderItem[] = []
      const warnings: string[] = []
      const pushWarning = (msg: string) => {
        if (!warnings.includes(msg)) warnings.push(msg)
      }

      for (const orderItem of order.items) {
        if (orderItem.is_reward_item) continue
        const product = db.products.find(p => p.name === orderItem.product_name_snapshot)
        if (!product || product.status !== 'AVAILABLE') {
          pushWarning(
            `محصول «${orderItem.product_name_snapshot}» در حال حاضر موجود نیست و از سبد حذف شد.`
          )
          continue
        }
        if (!product.category.is_active) {
          pushWarning(
            `دسته‌بندی محصول «${orderItem.product_name_snapshot}» غیرفعال است و محصول از سبد حذف شد.`
          )
          continue
        }
        if (product.price !== orderItem.unit_price_snapshot) {
          pushWarning(`قیمت محصول «${product.name}» تغییر کرده است.`)
        }

        const links = resolveProductAddons(product.id, db.productAddons, db.addons, true)
        const linkByAddonId = new Map(links.map(l => [l.addon_id, l]))
        const addonLines: ReorderAddOn[] = []
        let addonsTotal = 0

        for (const orderAddon of orderItem.addons) {
          const link = linkByAddonId.get(orderAddon.addon_id)
          if (!link || !link.is_available) {
            pushWarning(
              `افزودنی «${orderAddon.addon_name_snapshot}» برای محصول «${product.name}» در دسترس نیست و حذف شد.`
            )
            continue
          }
          let qty = orderAddon.quantity
          if (qty > link.max_quantity) {
            qty = link.max_quantity
            pushWarning(
              `تعداد افزودنی «${link.name}» به حداکثر مجاز (${link.max_quantity}) کاهش یافت.`
            )
          }
          if (qty <= 0) continue
          if (link.price !== orderAddon.unit_price_snapshot) {
            pushWarning(`قیمت افزودنی «${link.name}» تغییر کرده است.`)
          }
          const lineTotal = qty * link.price
          addonsTotal += lineTotal
          addonLines.push({
            addon_id: link.addon_id,
            name: link.name,
            quantity: qty,
            unit_price: link.price,
            line_total: lineTotal,
          })
        }

        const lineTotal = product.price * orderItem.quantity + addonsTotal
        items.push({
          product_id: product.id,
          name: product.name,
          quantity: orderItem.quantity,
          unit_price: product.price,
          addons: addonLines,
          line_total: lineTotal,
        })
      }

      return { items, warnings }
    },

    async previewReward(payload: PreviewRewardPayload): Promise<PreviewRewardResponse> {
      await delayMock(70)
      const { db, customer } = requireAuthenticatedCustomer()
      const settings = db.restaurantSettings
      if (payload.delivery_type !== 'PICKUP' && payload.delivery_type !== 'DELIVERY') {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'نوع تحویل نامعتبر است.', {
          delivery_type: 'نوع تحویل نامعتبر است.',
        })
      }
      if (!payload.items || payload.items.length === 0) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'سبد خرید خالی است.', {
          items: 'حداقل یک آیتم لازم است.',
        })
      }

      let deliveryFee = 0
      let deliveryFeeEstimated = false
      if (payload.delivery_type === 'DELIVERY') {
        if (payload.address_id) {
          const resolvedAddress = db.addresses.find(
            a => a.id === payload.address_id && a.customer_id === customer.id
          )
          if (!resolvedAddress) {
            throw new MockApiError(404, 'ADDRESS_NOT_FOUND', 'آدرس یافت نشد.')
          }
          deliveryFee = resolvedAddress.is_out_of_zone
            ? settings.out_zone_delivery_fee
            : settings.in_zone_delivery_fee
        } else {
          deliveryFee = settings.in_zone_delivery_fee
          deliveryFeeEstimated = true
        }
      }

      const { subtotal, productTotals } = validateAndPriceItems(db, payload.items)
      let promoDiscount = 0
      if (payload.promo_code && payload.promo_code.trim()) {
        promoDiscount = evaluatePromoCode(db, customer.id, payload.promo_code, subtotal).discountAmount
      }

      const computed = validateAndComputeReward(db, {
        customerId: customer.id,
        rewardId: payload.customer_reward_id,
        subtotal,
        promoDiscount,
        deliveryType: payload.delivery_type,
        deliveryFee,
        productTotals,
      })

      const packagingFee = settings.packaging_fee ?? 0
      const effectiveDeliveryFee = Math.max(0, deliveryFee - computed.deliveryDiscount)
      const totalAmount =
        Math.max(0, subtotal - promoDiscount - computed.rewardDiscount) +
        effectiveDeliveryFee +
        packagingFee

      return {
        customer_reward_id: computed.reward.id,
        title: computed.template.title,
        reward_type: computed.template.reward_type,
        subtotal,
        promo_discount: promoDiscount,
        reward_discount: computed.rewardDiscount,
        delivery_discount_amount: computed.deliveryDiscount,
        delivery_fee: effectiveDeliveryFee,
        delivery_fee_estimated: deliveryFeeEstimated,
        packaging_fee: packagingFee,
        total_amount: totalAmount,
        free_item: computed.freeProduct
          ? {
              product_id: computed.freeProduct.id,
              name: `${computed.freeProduct.name} (جایزه اشتراک)`,
              quantity: computed.template.free_quantity,
              unit_price: 0,
              line_total: 0,
            }
          : null,
      }
    },

    async createOrder(payload: OrderCreatePayload): Promise<OrderRead> {
      expireStalePendingOrders()
      await delayMock(140)
      const { db, customer } = requireAuthenticatedCustomer()
      const settings = db.restaurantSettings
      const isOpen = computeIsRestaurantOpen(
        settings.open_time,
        settings.close_time,
        settings.is_temporarily_closed
      )
      if (!isOpen) {
        throw new MockApiError(409, 'RESTAURANT_CLOSED', 'رستوران در حال حاضر خارج از ساعت کاری یا موقتاً بسته است.')
      }

      if (payload.delivery_type !== 'PICKUP' && payload.delivery_type !== 'DELIVERY') {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'نوع تحویل نامعتبر است.', {
          delivery_type: 'نوع تحویل نامعتبر است.',
        })
      }

      if (!payload.items || payload.items.length === 0) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'سبد خرید خالی است.', {
          items: 'حداقل یک آیتم لازم است.',
        })
      }

      let resolvedAddress: (CustomerAddress & { customer_id: number }) | null = null
      if (payload.delivery_type === 'DELIVERY') {
        if (!payload.address_id) {
          throw new MockApiError(422, 'VALIDATION_ERROR', 'برای ارسال، انتخاب آدرس الزامی است.', {
            address_id: 'این فیلد برای سفارش ارسالی الزامی است.',
          })
        }
        resolvedAddress =
          db.addresses.find(a => a.id === payload.address_id && a.customer_id === customer.id) ?? null
        if (!resolvedAddress) {
          throw new MockApiError(404, 'ADDRESS_NOT_FOUND', 'آدرس یافت نشد.')
        }
      }

      const baseDeliveryFee =
        payload.delivery_type === 'DELIVERY' && resolvedAddress
          ? resolvedAddress.is_out_of_zone
            ? settings.out_zone_delivery_fee
            : settings.in_zone_delivery_fee
          : 0

      if (payload.delivery_type === 'DELIVERY' && resolvedAddress) {
        const nowAddrIso = new Date().toISOString()
        for (const addr of db.addresses) {
          if (addr.customer_id === customer.id) {
            addr.is_default = addr.id === resolvedAddress.id
            addr.updated_at = nowAddrIso
          }
        }
      }

      const packagingFee = settings.packaging_fee ?? 0
      const { subtotal, productTotals, maxPrep: baseMaxPrep, builtItems } = validateAndPriceItems(
        db,
        payload.items
      )
      let maxPrep = baseMaxPrep

      const minDeliveryAmount = settings.min_delivery_order_amount ?? 0
      if (payload.delivery_type === 'DELIVERY' && subtotal < minDeliveryAmount) {
        throw new MockApiError(
          422,
          'MIN_DELIVERY_ORDER_AMOUNT',
          `حداقل مبلغ سفارش برای ارسال ${minDeliveryAmount} تومان است.`,
          { min_delivery_order_amount: minDeliveryAmount, subtotal }
        )
      }

      let promoSnapshot = ''
      let discountAmount = 0
      let appliedPromoId: number | null = null
      if (payload.promo_code && payload.promo_code.trim()) {
        const promoResult = evaluatePromoCode(db, customer.id, payload.promo_code, subtotal)
        promoSnapshot = promoResult.promo.code
        discountAmount = promoResult.discountAmount
        appliedPromoId = promoResult.promo.id
      }

      let rewardTitleSnapshot = ''
      let rewardDiscountAmount = 0
      let rewardFreeItemSnapshot = ''
      let deliveryFee = baseDeliveryFee
      let appliedReward: MockCustomerRewardRow | null = null
      if (payload.customer_reward_id !== undefined && payload.customer_reward_id !== null) {
        const computed = validateAndComputeReward(db, {
          customerId: customer.id,
          rewardId: payload.customer_reward_id,
          subtotal,
          promoDiscount: discountAmount,
          deliveryType: payload.delivery_type,
          deliveryFee: baseDeliveryFee,
          productTotals,
        })
        appliedReward = computed.reward
        rewardTitleSnapshot = computed.template.title
        rewardDiscountAmount = computed.rewardDiscount
        deliveryFee = Math.max(0, baseDeliveryFee - computed.deliveryDiscount)
        if (computed.freeProduct) {
          rewardFreeItemSnapshot = `${computed.template.free_quantity}x ${computed.freeProduct.name}`
          maxPrep = Math.max(maxPrep, computed.freeProduct.prep_time_minutes)
          builtItems.push({
            id: db.nextIds.orderItem++,
            product_name_snapshot: `${computed.freeProduct.name} (جایزه اشتراک)`,
            unit_price_snapshot: 0,
            quantity: computed.template.free_quantity,
            addons_total: 0,
            line_total: 0,
            is_reward_item: true,
            addons: [],
          })
        }
      }

      const now = new Date()
      const nowIso = now.toISOString()
      const expiresAt = new Date(now.getTime() + 15 * 60_000).toISOString()
      const prepTimeMinutes = maxPrep + settings.prep_time_buffer_minutes
      const orderId = db.nextIds.order++

      if (appliedPromoId !== null) {
        db.promoUsages.push({
          id: db.nextIds.promoUsage++,
          promo_code_id: appliedPromoId,
          customer_id: customer.id,
          order_id: orderId,
          discount_amount: discountAmount,
          deleted_at: null,
        })
      }

      if (appliedReward !== null) {
        appliedReward.uses_count += 1
        appliedReward.updated_at = nowIso
        db.customerRewardUsages.push({
          id: db.nextIds.customerRewardUsage++,
          customer_reward_id: appliedReward.id,
          order_id: orderId,
          discount_amount: rewardDiscountAmount,
          delivery_discount_amount: baseDeliveryFee - deliveryFee,
          free_item_snapshot: rewardFreeItemSnapshot,
          deleted_at: null,
          created_at: nowIso,
        })
      }

      const createdOrder: MockOrderRecord = {
        id: orderId,
        customer_id: customer.id,
        guest_name: '',
        guest_phone: '',
        created_by_staff_id: null,
        daily_number: null,
        daily_number_date: null,
        status: 'PENDING_PAYMENT',
        payment_status: 'UNPAID',
        payment_method: 'ONLINE',
        delivery_type: payload.delivery_type,
        delivery_address_snapshot: resolvedAddress ? resolvedAddress.address_text : '',
        delivery_recipient_name: resolvedAddress
          ? resolvedAddress.recipient_name || customer.full_name
          : customer.full_name,
        delivery_recipient_phone: resolvedAddress
          ? resolvedAddress.recipient_phone || customer.phone
          : customer.phone,
        customer: {
          id: customer.id,
          phone: customer.phone,
          full_name: customer.full_name,
        },
        subtotal,
        delivery_fee: deliveryFee,
        packaging_fee: packagingFee,
        promo_code_snapshot: promoSnapshot,
        discount_amount: discountAmount,
        reward_title_snapshot: rewardTitleSnapshot,
        reward_discount_amount: rewardDiscountAmount,
        total_amount:
          Math.max(0, subtotal - discountAmount - rewardDiscountAmount) +
          deliveryFee +
          packagingFee,
        prep_time_minutes: prepTimeMinutes,
        expected_ready_at: null,
        paid_at: null,
        is_printed: false,
        printed_at: null,
        notes_to_kitchen: (payload.notes_to_kitchen || '').trim(),
        expires_at: expiresAt,
        canceled_at: null,
        canceled_by_id: null,
        cancellation_reason: '',
        cancellation_requested: false,
        cancellation_request_reason: '',
        cancellation_requested_at: null,
        cancellation_rejected: false,
        cancellation_rejection_reason: '',
        refund_card_number: '',
        refund_tracking_code: '',
        refunded_at: null,
        refunded_by_phone: null,
        created_at: nowIso,
        items: builtItems,
        customer_notes: buildCustomerNotesSnapshot(db, customer.id),
      }

      db.orders.unshift(createdOrder)
      writeMockDb(db)
      return toOrderRead(createdOrder)
    },
  },

  payments: {
    async requestPayment(orderId: number): Promise<PaymentStartResponse> {
      expireStalePendingOrders()
      await delayMock(120)
      const { db, customer } = requireAuthenticatedCustomer()
      const order = db.orders.find(o => o.id === orderId && o.customer_id === customer.id)
      if (!order) {
        throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      }
      if (order.status !== 'PENDING_PAYMENT' || order.payment_status !== 'UNPAID') {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'این سفارش در وضعیت قابل پرداخت نیست.')
      }
      if (order.expires_at && new Date(order.expires_at).getTime() < Date.now()) {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'مهلت ۱۵ دقیقه‌ای پرداخت این سفارش به پایان رسیده است.')
      }

      const isOpen = computeIsRestaurantOpen(
        db.restaurantSettings.open_time,
        db.restaurantSettings.close_time,
        db.restaurantSettings.is_temporarily_closed
      )
      if (!isOpen) {
        throw new MockApiError(409, 'RESTAURANT_CLOSED', 'رستوران در حال حاضر بسته است.')
      }

      const authority = `MOCK-ZP-${order.id}-${Date.now().toString(36).toUpperCase()}`
      db.payments.push({
        id: db.nextIds.payment++,
        order_id: order.id,
        customer_phone: customer.phone,
        amount: order.total_amount,
        status: 'PENDING',
        authority,
        ref_id: '',
        gateway_response_code: '',
        verified_at: null,
        failed_at: null,
        created_at: new Date().toISOString(),
      })
      writeMockDb(db)

      return {
        payment_url: `/payment/gateway?authority=${encodeURIComponent(authority)}&order_id=${order.id}`,
        authority,
        amount: order.total_amount,
      }
    },

    async retryPayment(orderId: number): Promise<PaymentStartResponse> {
      return storefrontApi.payments.requestPayment(orderId)
    },

    async verifyMockCallback(authority: string, status: 'OK' | 'NOK'): Promise<{
      status: 'success' | 'failed'
      authority: string
      orderId: number
    }> {
      expireStalePendingOrders()
      await delayMock(180)
      const db = readMockDb()
      const payment = db.payments.find(p => p.authority === authority)
      if (!payment) {
        throw new MockApiError(404, 'PAYMENT_NOT_FOUND', 'تراکنش یافت نشد.')
      }
      if (payment.status === 'SUCCEEDED') {
        return { status: 'success', authority: payment.authority, orderId: payment.order_id }
      }
      if (payment.status === 'FAILED' || payment.status === 'CANCELED') {
        return { status: 'failed', authority: payment.authority, orderId: payment.order_id }
      }

      const order = db.orders.find(o => o.id === payment.order_id)
      if (!order || order.status !== 'PENDING_PAYMENT') {
        payment.status = 'FAILED'
        payment.failed_at = new Date().toISOString()
        payment.gateway_response_code = '409'
        writeMockDb(db)
        return { status: 'failed', authority: payment.authority, orderId: payment.order_id }
      }

      if (status !== 'OK') {
        payment.status = 'FAILED'
        payment.failed_at = new Date().toISOString()
        payment.gateway_response_code = '-11'
        writeMockDb(db)
        return { status: 'failed', authority: payment.authority, orderId: payment.order_id }
      }

      const now = new Date()
      payment.status = 'SUCCEEDED'
      payment.ref_id = String(Math.floor(700000000 + Math.random() * 299999999))
      payment.gateway_response_code = '100'
      payment.verified_at = now.toISOString()

      order.paid_at = now.toISOString()
      order.status = 'PROCESSING'
      order.payment_status = 'PAID'
      order.expected_ready_at = new Date(
        now.getTime() + order.prep_time_minutes * 60_000
      ).toISOString()
      order.is_printed = false
      assignDailyNumber(db, order)

      const paidNotification =
        order.customer_id !== null
          ? createCustomerNotification(db, {
              customerId: order.customer_id,
              kind: 'ORDER_PAID',
              title: `پرداخت سفارش #${order.daily_number ?? order.id} تایید شد`,
              message: 'سفارش شما ثبت و برای آماده‌سازی به آشپزخانه ارسال شد.',
              orderId: order.id,
            })
          : null
      const orderCustomer =
        order.customer_id !== null
          ? db.customers.find(c => c.id === order.customer_id) ?? null
          : null
      const subNotification = orderCustomer ? maybeIssueSubscriptionCode(db, orderCustomer) : null

      writeMockDb(db)
      publishMockOrderEvent(order, 'order.payment_verified')
      if (paidNotification) {
        publishMockNotificationEvent(paidNotification)
      }
      if (subNotification) {
        publishMockNotificationEvent(subNotification)
      }
      return { status: 'success', authority: payment.authority, orderId: payment.order_id }
    },

    async getPaymentStatus(authority: string): Promise<{ payment: PaymentPublic; order_id: number }> {
      await delayMock(70)
      const { db, customer } = requireAuthenticatedCustomer()
      const payment = db.payments.find(p => p.authority === authority)
      if (!payment) {
        throw new MockApiError(404, 'PAYMENT_NOT_FOUND', 'تراکنش مورد نظر یافت نشد.')
      }
      const order = db.orders.find(o => o.id === payment.order_id)
      if (!order || order.customer_id !== customer.id) {
        throw new MockApiError(403, 'PERMISSION_DENIED', 'این تراکنش متعلق به شما نیست.')
      }
      return {
        order_id: order.id,
        payment: {
          id: payment.id,
          amount: payment.amount,
          status: payment.status,
          ref_id: payment.ref_id,
          verified_at: payment.verified_at,
          created_at: payment.created_at,
        },
      }
    },
  },
}

export const backofficeApi = {
  auth: {
    async login(payload: StaffLoginPayload): Promise<StaffLoginResponse> {
      await delayMock(140)
      let normalized: string
      try {
        normalized = normalizeIranPhone(payload.phone)
      } catch {
        throw new MockApiError(401, 'INVALID_CREDENTIALS', 'شماره موبایل یا رمز عبور نادرست است.')
      }
      const db = readMockDb()
      const user = db.customers.find(c => c.phone === normalized)
      if (!user) {
        throw new MockApiError(401, 'INVALID_CREDENTIALS', 'شماره موبایل یا رمز عبور نادرست است.')
      }
      if (user.is_blocked) {
        throw new MockApiError(403, 'ACCOUNT_BLOCKED', 'حساب کاربری مسدود شده است.')
      }
      if (!user.is_active) {
        throw new MockApiError(403, 'ACCOUNT_INACTIVE', 'حساب کاربری غیرفعال است.')
      }
      if (!user.is_staff) {
        throw new MockApiError(403, 'NOT_STAFF', 'این حساب دسترسی پنل مدیریت ندارد.')
      }
      if (user.password !== payload.password) {
        throw new MockApiError(401, 'INVALID_CREDENTIALS', 'شماره موبایل یا رمز عبور نادرست است.')
      }

      const csrfToken = `mock-csrf-${Date.now()}`
      const auth = readMockAuthSession()
      auth.staffId = user.id
      auth.csrfToken = csrfToken
      writeMockAuthSession(auth)

      return {
        user: {
          id: user.id,
          phone: user.phone,
          full_name: user.full_name,
          is_staff: user.is_staff,
          is_superuser: user.is_superuser,
          staff_role: effectiveStaffRole(user),
          date_joined: user.date_joined,
        },
        csrf_token: csrfToken,
      }
    },

    async logout(): Promise<void> {
      await delayMock(60)
      const auth = readMockAuthSession()
      auth.staffId = null
      auth.csrfToken = null
      writeMockAuthSession(auth)
    },

    async me(): Promise<StaffProfile> {
      await delayMock(50)
      const { staff } = requireStaffSession()
      return {
        id: staff.id,
        phone: staff.phone,
        full_name: staff.full_name,
        is_staff: staff.is_staff,
        is_superuser: staff.is_superuser,
        staff_role: effectiveStaffRole(staff),
        date_joined: staff.date_joined,
      }
    },

    async changePassword(payload: ChangePasswordPayload): Promise<void> {
      await delayMock(90)
      const { db, staff } = requireStaffSession()
      if (staff.password !== payload.current_password) {
        throw new MockApiError(400, 'INVALID_PASSWORD', 'رمز عبور فعلی نادرست است.')
      }
      if (!payload.new_password || payload.new_password.length < 8) {
        throw new MockApiError(400, 'WEAK_PASSWORD', 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.')
      }
      if (payload.new_password === payload.current_password) {
        throw new MockApiError(400, 'PASSWORD_UNCHANGED', 'رمز عبور جدید باید با رمز فعلی متفاوت باشد.')
      }
      const target = db.customers.find(c => c.id === staff.id)
      if (target) {
        target.password = payload.new_password
      }
      recordMockAuditLog(db, {
        actor: staff,
        action: 'STAFF_PASSWORD_CHANGED',
        targetType: 'Staff',
        targetId: staff.id,
        summary: 'تغییر رمز عبور توسط خود کاربر',
      })
      writeMockDb(db)
    },
  },

  orders: {
    async getLiveOrders(): Promise<LiveOrderBackoffice[]> {
      expireStalePendingOrders()
      await delayMock(80)
      const { db } = requireStaffSession()
      return db.orders
        .filter(o => o.status === 'PROCESSING' || o.status === 'READY')
        .sort((a, b) =>
          (a.expected_ready_at || a.created_at).localeCompare(b.expected_ready_at || b.created_at)
        )
        .map(o => toLiveOrderBackoffice(db, o))
    },

    async listOrders(params: OrderBackofficeListParams = {}): Promise<PaginatedResponse<OrderListBackoffice>> {
      expireStalePendingOrders()
      await delayMock(80)
      const { db } = requireStaffSession('CASHIER')
      let rows = [...db.orders]
      if (params.status) {
        rows = rows.filter(o => o.status === params.status)
      }
      if (params.payment_status) {
        rows = rows.filter(o => o.payment_status === params.payment_status)
      }
      if (params.delivery_type) {
        rows = rows.filter(o => o.delivery_type === params.delivery_type)
      }
      if (params.payment_method) {
        rows = rows.filter(o => o.payment_method === params.payment_method)
      }
      if (params.customer_id !== undefined) {
        rows = rows.filter(o => o.customer_id === params.customer_id)
      }
      if (params.cancellation_requested !== undefined) {
        rows = rows.filter(o => Boolean(o.cancellation_requested) === params.cancellation_requested)
      }
      if (params.is_printed !== undefined) {
        rows = rows.filter(o => Boolean(o.is_printed) === params.is_printed)
      }
      if (params.search?.trim()) {
        const q = params.search.trim().toLowerCase()
        const subMap = new Map(
          db.customers.map(c => [c.id, (c.subscription_code || '').toLowerCase()])
        )
        rows = rows.filter(
          o =>
            String(o.id).includes(q) ||
            String(o.daily_number ?? '').includes(q) ||
            o.customer?.phone.includes(q) ||
            Boolean(o.customer?.full_name.toLowerCase().includes(q)) ||
            (o.customer_id !== null && (subMap.get(o.customer_id) || '').includes(q)) ||
            o.guest_phone.includes(q) ||
            o.guest_name.toLowerCase().includes(q)
        )
      }
      if (params.date_from) {
        const fromDay = params.date_from.slice(0, 10)
        rows = rows.filter(o => o.created_at.slice(0, 10) >= fromDay)
      }
      if (params.date_to) {
        const toDay = params.date_to.slice(0, 10)
        rows = rows.filter(o => o.created_at.slice(0, 10) <= toDay)
      }
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at))

      const mapped: OrderListBackoffice[] = rows.map(o => toOrderListBackoffice(db, o))

      return paginateSlice(mapped, params.limit ?? 20, params.offset ?? 0)
    },

    async getOrder(orderId: number): Promise<OrderDetailBackoffice> {
      expireStalePendingOrders()
      await delayMock(70)
      const { db } = requireStaffSession()
      const order = db.orders.find(o => o.id === orderId)
      if (!order) {
        throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      }
      return toOrderDetailBackoffice(db, order)
    },

    async createPosOrder(payload: PosOrderCreatePayload): Promise<OrderDetailBackoffice> {
      await delayMock(160)
      const { db, staff } = requireStaffSession('CASHIER')

      if (payload.delivery_type !== 'DINE_IN' && payload.delivery_type !== 'PICKUP' && payload.delivery_type !== 'DELIVERY') {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'نوع تحویل نامعتبر است.', {
          delivery_type: 'نوع تحویل نامعتبر است.',
        })
      }
      if (payload.payment_method !== 'CASH' && payload.payment_method !== 'CARD_POS') {
        throw new MockApiError(
          422,
          'VALIDATION_ERROR',
          'برای سفارش حضوری فقط پرداخت نقدی یا کارتخوان مجاز است.',
          { payment_method: 'روش پرداخت نامعتبر است.' }
        )
      }
      if (!payload.items || payload.items.length === 0) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'حداقل یک آیتم لازم است.', {
          items: 'حداقل یک آیتم لازم است.',
        })
      }

      const rawPhone = (payload.customer_phone ?? '').trim()
      const rawPromoCode = (payload.promo_code ?? '').trim()
      const nowDate = new Date()
      const nowIso = nowDate.toISOString()

      let customer: MockCustomerRecord | null = null
      if (rawPhone) {
        const phone = normalizeIranPhone(rawPhone)
        customer = db.customers.find(c => c.phone === phone) ?? null
        if (!customer) {
          customer = {
            id: db.nextIds.customer++,
            phone,
            full_name: '',
            birth_date: null,
            subscription_code: null,
            subscription_issued_at: null,
            is_blocked: false,
            is_active: true,
            is_staff: false,
            is_superuser: false,
            date_joined: nowIso,
            created_at: nowIso,
          }
          db.customers.push(customer)
        }
        if (customer.is_blocked) {
          throw new MockApiError(422, 'ACCOUNT_BLOCKED', 'حساب کاربری این مشتری مسدود شده است.', {
            customer_phone: phone,
          })
        }
      } else if (
        rawPromoCode ||
        (payload.customer_reward_id !== undefined && payload.customer_reward_id !== null)
      ) {
        throw new MockApiError(
          422,
          'CUSTOMER_REQUIRED_FOR_BENEFIT',
          'استفاده از کد تخفیف یا جایزه برای سفارش بدون مشتری امکان‌پذیر نیست.',
          { customer_phone: 'برای استفاده از تخفیف الزامی است.' }
        )
      }

      const guestName = (payload.guest_name ?? '').trim().slice(0, 120)
      const rawGuestPhone = (payload.guest_phone ?? '').trim()
      const guestPhone = customer === null && rawGuestPhone ? normalizeIranPhone(rawGuestPhone) : ''

      const { subtotal, productTotals, maxPrep: baseMaxPrep, builtItems } =
        validateAndPriceItems(db, payload.items)
      let maxPrep = baseMaxPrep

      let address: (CustomerAddress & { customer_id: number }) | null = null
      let deliveryAddressSnapshot = ''
      let isOutOfZone = false
      if (payload.delivery_type === 'DELIVERY') {
        if (payload.address_id !== undefined && payload.address_id !== null) {
          if (customer === null) {
            throw new MockApiError(
              422,
              'VALIDATION_ERROR',
              'برای انتخاب آدرس، ابتدا شماره مشتری را وارد کنید.',
              { address_id: 'بدون مشتری قابل استفاده نیست.' }
            )
          }
          address =
            db.addresses.find(
              a => a.id === payload.address_id && a.customer_id === customer.id
            ) ?? null
          if (!address) {
            throw new MockApiError(404, 'ADDRESS_NOT_FOUND', 'آدرس یافت نشد.')
          }
          deliveryAddressSnapshot = address.address_text
          isOutOfZone = address.is_out_of_zone
        } else {
          deliveryAddressSnapshot = (payload.delivery_address_text ?? '').trim()
          if (!deliveryAddressSnapshot) {
            throw new MockApiError(
              422,
              'VALIDATION_ERROR',
              'برای سفارش ارسالی، آدرس یا متن آدرس الزامی است.',
              { delivery_address_text: 'این فیلد الزامی است.' }
            )
          }
          isOutOfZone = Boolean(payload.is_out_of_zone)
        }
      }

      const settings = db.restaurantSettings
      const packagingFee = payload.delivery_type === 'DINE_IN' ? 0 : settings.packaging_fee ?? 0
      const baseDeliveryFee =
        payload.delivery_type === 'DELIVERY'
          ? isOutOfZone
            ? settings.out_zone_delivery_fee
            : settings.in_zone_delivery_fee
          : 0

      let promoSnapshot = ''
      let discountAmount = 0
      let appliedPromoId: number | null = null
      if (customer !== null && rawPromoCode) {
        const promoResult = evaluatePromoCode(db, customer.id, rawPromoCode, subtotal)
        promoSnapshot = promoResult.promo.code
        discountAmount = promoResult.discountAmount
        appliedPromoId = promoResult.promo.id
      }

      let rewardTitleSnapshot = ''
      let rewardDiscountAmount = 0
      let rewardFreeItemSnapshot = ''
      let deliveryFee = baseDeliveryFee
      let appliedReward: MockCustomerRewardRow | null = null
      if (customer !== null && payload.customer_reward_id !== undefined && payload.customer_reward_id !== null) {
        const computed = validateAndComputeReward(db, {
          customerId: customer.id,
          rewardId: payload.customer_reward_id,
          subtotal,
          promoDiscount: discountAmount,
          deliveryType: payload.delivery_type,
          deliveryFee: baseDeliveryFee,
          productTotals,
        })
        appliedReward = computed.reward
        rewardTitleSnapshot = computed.template.title
        rewardDiscountAmount = computed.rewardDiscount
        deliveryFee = Math.max(0, baseDeliveryFee - computed.deliveryDiscount)
        if (computed.freeProduct) {
          rewardFreeItemSnapshot = `${computed.template.free_quantity}x ${computed.freeProduct.name}`
          maxPrep = Math.max(maxPrep, computed.freeProduct.prep_time_minutes)
          builtItems.push({
            id: db.nextIds.orderItem++,
            product_name_snapshot: `${computed.freeProduct.name} (جایزه اشتراک)`,
            unit_price_snapshot: 0,
            quantity: computed.template.free_quantity,
            addons_total: 0,
            line_total: 0,
            is_reward_item: true,
            addons: [],
          })
        }
      }

      const prepTimeMinutes = maxPrep + settings.prep_time_buffer_minutes
      const orderId = db.nextIds.order++

      if (appliedPromoId !== null && customer !== null) {
        db.promoUsages.push({
          id: db.nextIds.promoUsage++,
          promo_code_id: appliedPromoId,
          customer_id: customer.id,
          order_id: orderId,
          discount_amount: discountAmount,
          deleted_at: null,
        })
      }

      if (appliedReward !== null) {
        appliedReward.uses_count += 1
        appliedReward.updated_at = nowIso
        db.customerRewardUsages.push({
          id: db.nextIds.customerRewardUsage++,
          customer_reward_id: appliedReward.id,
          order_id: orderId,
          discount_amount: rewardDiscountAmount,
          delivery_discount_amount: baseDeliveryFee - deliveryFee,
          free_item_snapshot: rewardFreeItemSnapshot,
          deleted_at: null,
          created_at: nowIso,
        })
      }

      const order: MockOrderRecord = {
        id: orderId,
        customer_id: customer?.id ?? null,
        guest_name: guestName,
        guest_phone: guestPhone,
        created_by_staff_id: staff.id,
        daily_number: null,
        daily_number_date: null,
        status: 'PROCESSING',
        payment_status: 'PAID',
        payment_method: payload.payment_method,
        delivery_type: payload.delivery_type,
        delivery_address_snapshot: deliveryAddressSnapshot,
        delivery_recipient_name: '',
        delivery_recipient_phone: '',
        customer:
          customer !== null
            ? { id: customer.id, phone: customer.phone, full_name: customer.full_name }
            : null,
        subtotal,
        delivery_fee: deliveryFee,
        packaging_fee: packagingFee,
        promo_code_snapshot: promoSnapshot,
        discount_amount: discountAmount,
        reward_title_snapshot: rewardTitleSnapshot,
        reward_discount_amount: rewardDiscountAmount,
        total_amount:
          Math.max(0, subtotal - discountAmount - rewardDiscountAmount) +
          deliveryFee +
          packagingFee,
        prep_time_minutes: prepTimeMinutes,
        expected_ready_at: new Date(
          nowDate.getTime() + prepTimeMinutes * 60_000
        ).toISOString(),
        paid_at: nowIso,
        is_printed: false,
        printed_at: null,
        notes_to_kitchen: (payload.notes_to_kitchen ?? '').trim(),
        expires_at: null,
        canceled_at: null,
        canceled_by_id: null,
        cancellation_reason: '',
        cancellation_requested: false,
        cancellation_request_reason: '',
        cancellation_requested_at: null,
        cancellation_rejected: false,
        cancellation_rejection_reason: '',
        refund_card_number: '',
        refund_tracking_code: '',
        refunded_at: null,
        refunded_by_phone: null,
        created_at: nowIso,
        items: builtItems,
        customer_notes: [],
      }

      assignDailyNumber(db, order)
      db.orders.unshift(order)

      let paidNotification: MockNotificationRow | null = null
      let subscriptionNotification: MockNotificationRow | null = null
      if (customer !== null) {
        paidNotification = createCustomerNotification(db, {
          customerId: customer.id,
          kind: 'ORDER_PAID',
          title: 'پرداخت سفارش در محل ثبت شد',
          message: `سفارش شما با شماره روزانه ${order.daily_number ?? order.id} ثبت و به آشپزخانه ارسال شد.`,
          orderId: order.id,
        })
        subscriptionNotification = maybeIssueSubscriptionCode(db, customer)
      }

      recordMockAuditLog(db, {
        actor: staff,
        action: 'POS_ORDER_CREATED',
        targetType: 'Order',
        targetId: order.id,
        summary: `ثبت سفارش حضوری #${order.daily_number ?? order.id} (مبلغ ${order.total_amount} تومان، ${payload.payment_method})`,
        changes: {
          delivery_type: payload.delivery_type,
          payment_method: payload.payment_method,
          total_amount: order.total_amount,
          customer_phone: customer?.phone ?? guestPhone,
        },
      })

      writeMockDb(db)
      publishMockOrderEvent(order, 'order.created_or_paid')
      if (paidNotification) {
        publishMockNotificationEvent(paidNotification)
      }
      if (subscriptionNotification) {
        publishMockNotificationEvent(subscriptionNotification)
      }
      return toOrderDetailBackoffice(db, order)
    },

    async getReceipt(orderId: number): Promise<OrderReceipt> {
      await delayMock(90)
      const { db } = requireStaffSession('CASHIER')
      const order = db.orders.find(o => o.id === orderId)
      if (!order) {
        throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      }
      return buildOrderReceipt(db, order)
    },

    async markPrinted(orderId: number): Promise<OrderDetailBackoffice> {
      await delayMock(70)
      const { db } = requireStaffSession()
      const order = db.orders.find(o => o.id === orderId)
      if (!order) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      if (!order.is_printed) {
        order.is_printed = true
        order.printed_at = new Date().toISOString()
        writeMockDb(db)
      }
      return toOrderDetailBackoffice(db, order)
    },

    async markReady(orderId: number): Promise<OrderDetailBackoffice> {
      await delayMock(80)
      const { db } = requireStaffSession()
      const order = db.orders.find(o => o.id === orderId)
      if (!order) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      if (order.status !== 'PROCESSING') {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'فقط سفارش در حال آماده‌سازی می‌تواند آماده شود.')
      }
      order.status = 'READY'
      const notification =
        order.customer_id !== null
          ? createCustomerNotification(db, {
              customerId: order.customer_id,
              kind: 'ORDER_READY',
              title: `سفارش #${order.daily_number ?? order.id} آماده شد`,
              message:
                order.delivery_type === 'PICKUP'
                  ? 'سفارش شما آماده تحویل حضوری است.'
                  : 'سفارش شما آماده شده و در حال ارسال است.',
              orderId: order.id,
            })
          : null
      writeMockDb(db)
      publishMockOrderEvent(order, 'order.status_changed')
      if (notification) {
        publishMockNotificationEvent(notification)
      }
      return backofficeApi.orders.getOrder(order.id)
    },

    async markCompleted(orderId: number): Promise<OrderDetailBackoffice> {
      await delayMock(80)
      const { db } = requireStaffSession()
      const order = db.orders.find(o => o.id === orderId)
      if (!order) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      if (order.status !== 'READY') {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'فقط سفارش آماده تحویل می‌تواند تکمیل شود.')
      }
      order.status = 'COMPLETED'
      writeMockDb(db)
      publishMockOrderEvent(order, 'order.status_changed')
      return backofficeApi.orders.getOrder(order.id)
    },

    async updatePrepTime(orderId: number, prepTimeMinutes: number): Promise<OrderDetailBackoffice> {
      await delayMock(80)
      const { db } = requireStaffSession()
      const order = db.orders.find(o => o.id === orderId)
      if (!order) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      if ((order.status !== 'PROCESSING' && order.status !== 'READY') || !order.paid_at) {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'زمان آماده‌سازی فقط برای سفارش پرداخت‌شده فعال قابل تغییر است.')
      }
      if (prepTimeMinutes < 1) {
        throw new MockApiError(400, 'INVALID', 'زمان آماده‌سازی باید حداقل ۱ دقیقه باشد.')
      }
      order.prep_time_minutes = prepTimeMinutes
      const anchor = new Date(order.paid_at)
      order.expected_ready_at = new Date(anchor.getTime() + prepTimeMinutes * 60_000).toISOString()
      const notification =
        order.customer_id !== null
          ? createCustomerNotification(db, {
              customerId: order.customer_id,
              kind: 'ORDER_PREP_TIME_CHANGED',
              title: `تغییر زمان آماده‌سازی سفارش #${order.daily_number ?? order.id}`,
              message: `زمان تخمینی آماده‌سازی سفارش به ${prepTimeMinutes} دقیقه تغییر یافت.`,
              orderId: order.id,
            })
          : null
      writeMockDb(db)
      publishMockOrderEvent(order, 'order.prep_time_updated')
      if (notification) {
        publishMockNotificationEvent(notification)
      }
      return backofficeApi.orders.getOrder(order.id)
    },

    async cancelOrder(orderId: number, reason = ''): Promise<OrderDetailBackoffice> {
      await delayMock(90)
      const { db, staff } = requireStaffSession('CASHIER')
      const order = db.orders.find(o => o.id === orderId)
      if (!order) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      if (order.status === 'COMPLETED' || order.status === 'CANCELED') {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'سفارش تکمیل‌شده یا لغوشده قابل لغو مجدد نیست.')
      }
      const previousStatus = order.status
      const previousPaymentStatus = order.payment_status
      order.status = 'CANCELED'
      order.canceled_at = new Date().toISOString()
      order.canceled_by_id = staff.id
      order.cancellation_reason = reason.trim()
      let cancelNotification: MockNotificationRow | null = null
      if (order.payment_status === 'UNPAID') {
        releasePromoUsage(db, order.id)
        releaseRewardUsage(db, order.id)
      } else if (order.payment_status === 'PAID') {
        order.payment_status = 'AWAITING_REFUND'
        if (order.customer_id !== null) {
          cancelNotification = createCustomerNotification(db, {
            customerId: order.customer_id,
            kind: 'ORDER_CANCELED',
            title: `سفارش #${order.daily_number ?? order.id} لغو شد`,
            message: reason.trim()
              ? `سفارش شما لغو شد (${reason.trim()}) و مبلغ آن در صف بازپرداخت قرار گرفت.`
              : 'سفارش شما لغو شد و مبلغ آن در صف بازپرداخت قرار گرفت.',
            orderId: order.id,
          })
        }
      }
      recordMockAuditLog(db, {
        actor: staff,
        action: 'ORDER_CANCELED',
        targetType: 'Order',
        targetId: order.id,
        summary: `لغو سفارش #${order.daily_number ?? order.id}`,
        changes: {
          status: { old: previousStatus, new: 'CANCELED' },
          payment_status: { old: previousPaymentStatus, new: order.payment_status },
          reason: order.cancellation_reason,
        },
      })
      writeMockDb(db)
      publishMockOrderEvent(order, 'order.status_changed')
      if (cancelNotification) {
        publishMockNotificationEvent(cancelNotification)
      }
      return backofficeApi.orders.getOrder(order.id)
    },

    async rejectCancellation(orderId: number, reason = ''): Promise<OrderDetailBackoffice> {
      await delayMock(90)
      const { db, staff } = requireStaffSession('CASHIER')
      const order = db.orders.find(o => o.id === orderId)
      if (!order) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      if (!order.cancellation_requested) {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'این سفارش درخواست لغو فعالی ندارد.')
      }
      if (order.payment_status !== 'PAID') {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'فقط سفارش‌های پرداخت‌شده قابل بررسی هستند.')
      }
      if (order.status !== 'PROCESSING' && order.status !== 'READY') {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'در وضعیت فعلی سفارش امکان رد درخواست لغو وجود ندارد.')
      }

      const cleanedReason = reason.trim().slice(0, 255)
      order.cancellation_requested = false
      order.cancellation_rejected = true
      order.cancellation_rejection_reason = cleanedReason

      let message =
        'درخواست لغو سفارش شما تأیید نشد، زیرا آماده‌سازی سفارش آغاز شده است.'
      if (cleanedReason) {
        message = `${message} دلیل: ${cleanedReason}`
      }

      const rejectNotification =
        order.customer_id !== null
          ? createCustomerNotification(db, {
              customerId: order.customer_id,
              kind: 'SYSTEM',
              title: 'درخواست لغو سفارش تأیید نشد',
              message,
              orderId: order.id,
            })
          : null

      recordMockAuditLog(db, {
        actor: staff,
        action: 'ORDER_CANCELLATION_REJECTED',
        targetType: 'Order',
        targetId: order.id,
        summary: `رد درخواست لغو سفارش #${order.daily_number ?? order.id}`,
        changes: {
          cancellation_requested: { old: true, new: false },
          cancellation_rejected: { old: false, new: true },
          reason: cleanedReason,
        },
      })

      writeMockDb(db)
      publishMockOrderEvent(order, 'order.cancellation_rejected')
      if (rejectNotification) {
        publishMockNotificationEvent(rejectNotification)
      }
      return backofficeApi.orders.getOrder(order.id)
    },

    async recordRefund(orderId: number, payload: RecordRefundPayload): Promise<OrderDetailBackoffice> {
      await delayMock(100)
      const { db, staff } = requireStaffSession('MANAGER')
      const order = db.orders.find(o => o.id === orderId)
      if (!order) throw new MockApiError(404, 'ORDER_NOT_FOUND', 'سفارش یافت نشد.')
      if (order.payment_status !== 'AWAITING_REFUND') {
        throw new MockApiError(409, 'INVALID_ORDER_STATE', 'این سفارش در انتظار عودت وجه نیست.')
      }
      const cardNumber = payload.card_number.trim()
      const trackingCode = payload.tracking_code.trim()
      if (!cardNumber || !trackingCode || cardNumber.length > 32 || trackingCode.length > 64) {
        throw new MockApiError(400, 'INVALID', 'شماره کارت (حداکثر ۳۲ کاراکتر) و کد پیگیری (حداکثر ۶۴ کاراکتر) الزامی هستند.')
      }
      order.payment_status = 'REFUNDED'
      order.refund_card_number = cardNumber
      order.refund_tracking_code = trackingCode
      order.refunded_at = new Date().toISOString()
      order.refunded_by_phone = staff.phone
      const refundNotification =
        order.customer_id !== null
          ? createCustomerNotification(db, {
              customerId: order.customer_id,
              kind: 'ORDER_REFUNDED',
              title: `بازپرداخت سفارش #${order.daily_number ?? order.id} انجام شد`,
              message: `مبلغ سفارش با کد پیگیری ${order.refund_tracking_code} بازگردانده شد.`,
              orderId: order.id,
            })
          : null
      recordMockAuditLog(db, {
        actor: staff,
        action: 'ORDER_REFUNDED',
        targetType: 'Order',
        targetId: order.id,
        summary: `ثبت عودت وجه سفارش #${order.daily_number ?? order.id}`,
        changes: {
          payment_status: { old: 'AWAITING_REFUND', new: 'REFUNDED' },
          card_number: cardNumber,
          tracking_code: trackingCode,
        },
      })
      writeMockDb(db)
      publishMockOrderEvent(order, 'order.status_changed')
      if (refundNotification) {
        publishMockNotificationEvent(refundNotification)
      }
      return backofficeApi.orders.getOrder(order.id)
    },
  },

  payments: {
    async listOrderPayments(
      orderId: number,
      params: { limit?: number; offset?: number } = {}
    ): Promise<PaginatedResponse<PaymentBackoffice>> {
      await delayMock(60)
      const { db } = requireStaffSession()
      const rows = db.payments
        .filter(p => p.order_id === orderId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
      return paginateSlice(rows, params.limit ?? 20, params.offset ?? 0)
    },
  },

  crm: {
    async listCustomers(params: CustomerListParams = {}): Promise<PaginatedResponse<CustomerListRow>> {
      await delayMock(70)
      const { db } = requireStaffSession()
      const rows = filterCustomersForCrm(db, params)
      const mapped: CustomerListRow[] = rows.map(c => {
        const kpi = computeCustomerKpis(db, c)
        return {
          id: c.id,
          phone: c.phone,
          full_name: c.full_name,
          is_blocked: c.is_blocked,
          is_active: c.is_active,
          subscription_code: c.subscription_code ?? null,
          subscription_issued_at: c.subscription_issued_at ?? null,
          paid_orders_count: kpi.paidOrdersCount,
          total_spent: kpi.totalSpent,
          avg_orders_per_month: kpi.avgOrdersPerMonth,
          active_rewards_count: kpi.activeRewardsCount,
          date_joined: c.date_joined,
          created_at: c.created_at,
        }
      })
      return paginateSlice(mapped, params.limit ?? 20, params.offset ?? 0)
    },

    async getCustomer360(customerId: number): Promise<Customer360Detail> {
      await delayMock(80)
      const { db } = requireStaffSession()
      const c = db.customers.find(row => row.id === customerId)
      if (!c) throw new MockApiError(404, 'CUSTOMER_NOT_FOUND', 'مشتری یافت نشد.')
      const addresses = db.addresses
        .filter(a => a.customer_id === c.id)
        .map(({ customer_id: _cid, ...rest }) => rest)
      const notes = db.customerNotes
        .filter(n => n.customer_id === c.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(({ customer_id: _cid, ...rest }) => rest)
      const kpi = computeCustomerKpis(db, c)

      return {
        id: c.id,
        phone: c.phone,
        full_name: c.full_name,
        is_blocked: c.is_blocked,
        is_active: c.is_active,
        subscription_code: c.subscription_code ?? null,
        subscription_issued_at: c.subscription_issued_at ?? null,
        date_joined: c.date_joined,
        created_at: c.created_at,
        addresses,
        notes,
        orders_count: kpi.ordersCount,
        completed_orders_count: kpi.completedOrdersCount,
        lifetime_value: kpi.totalSpent,
        paid_orders_count: kpi.paidOrdersCount,
        total_spent: kpi.totalSpent,
        avg_orders_per_month: kpi.avgOrdersPerMonth,
        active_rewards_count: kpi.activeRewardsCount,
        last_order_at: kpi.lastOrderAt,
      }
    },

    async updateCustomer(customerId: number, payload: CustomerUpdatePayload): Promise<CustomerListRow> {
      await delayMock(80)
      const { db } = requireStaffSession()
      const c = db.customers.find(row => row.id === customerId)
      if (!c) throw new MockApiError(404, 'CUSTOMER_NOT_FOUND', 'مشتری یافت نشد.')
      if (payload.full_name !== undefined) c.full_name = payload.full_name.trim()
      if (payload.is_blocked !== undefined) c.is_blocked = payload.is_blocked
      if (payload.is_active !== undefined) c.is_active = payload.is_active
      writeMockDb(db)
      const kpi = computeCustomerKpis(db, c)
      return {
        id: c.id,
        phone: c.phone,
        full_name: c.full_name,
        is_blocked: c.is_blocked,
        is_active: c.is_active,
        subscription_code: c.subscription_code ?? null,
        subscription_issued_at: c.subscription_issued_at ?? null,
        paid_orders_count: kpi.paidOrdersCount,
        total_spent: kpi.totalSpent,
        avg_orders_per_month: kpi.avgOrdersPerMonth,
        active_rewards_count: kpi.activeRewardsCount,
        date_joined: c.date_joined,
        created_at: c.created_at,
      }
    },

    async issueSubscription(customerId: number): Promise<CustomerListRow> {
      await delayMock(80)
      const { db } = requireStaffSession()
      const c = db.customers.find(row => row.id === customerId && !row.is_staff)
      if (!c) throw new MockApiError(404, 'CUSTOMER_NOT_FOUND', 'مشتری یافت نشد.')
      if (c.subscription_code) {
        throw new MockApiError(
          422,
          'SUBSCRIPTION_ALREADY_ISSUED',
          'این مشتری هم‌اکنون دارای کد اشتراک VIP است.',
          { subscription_code: c.subscription_code }
        )
      }
      assignSubscriptionCodeToCustomer(db, c)
      writeMockDb(db)
      const kpi = computeCustomerKpis(db, c)
      return {
        id: c.id,
        phone: c.phone,
        full_name: c.full_name,
        is_blocked: c.is_blocked,
        is_active: c.is_active,
        subscription_code: c.subscription_code ?? null,
        subscription_issued_at: c.subscription_issued_at ?? null,
        paid_orders_count: kpi.paidOrdersCount,
        total_spent: kpi.totalSpent,
        avg_orders_per_month: kpi.avgOrdersPerMonth,
        active_rewards_count: kpi.activeRewardsCount,
        date_joined: c.date_joined,
        created_at: c.created_at,
      }
    },

    async listCustomerRewards(customerId: number): Promise<CustomerRewardBackoffice[]> {
      await delayMock(60)
      const { db } = requireStaffSession()
      const c = db.customers.find(row => row.id === customerId)
      if (!c) throw new MockApiError(404, 'CUSTOMER_NOT_FOUND', 'مشتری یافت نشد.')
      return db.customerRewards
        .filter(r => r.customer_id === c.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
        .map(r => toCustomerRewardBackoffice(db, r))
    },

    async createCustomerNote(customerId: number, text: string): Promise<CustomerNote> {
      await delayMock(70)
      const { db, staff } = requireStaffSession()
      const c = db.customers.find(row => row.id === customerId)
      if (!c) throw new MockApiError(404, 'CUSTOMER_NOT_FOUND', 'مشتری یافت نشد.')
      const cleaned = text.trim()
      if (!cleaned) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'متن یادداشت خالی است.')
      }
      const note = {
        id: db.nextIds.note++,
        customer_id: c.id,
        text: cleaned,
        author_phone: staff.phone,
        created_at: new Date().toISOString(),
      }
      db.customerNotes.unshift(note)
      writeMockDb(db)
      const { customer_id: _cid, ...publicNote } = note
      return publicNote
    },

    async deleteCustomerNote(customerId: number, noteId: number): Promise<void> {
      await delayMock(60)
      const { db } = requireStaffSession()
      const idx = db.customerNotes.findIndex(n => n.id === noteId && n.customer_id === customerId)
      if (idx === -1) throw new MockApiError(404, 'NOTE_NOT_FOUND', 'یادداشت یافت نشد.')
      db.customerNotes.splice(idx, 1)
      writeMockDb(db)
    },
  },

  catalog: {
    async listCategories(isActive?: boolean): Promise<PaginatedResponse<CategoryAdmin>> {
      await delayMock(60)
      const { db } = requireStaffSession()
      let rows = [...db.categories]
      if (isActive !== undefined) rows = rows.filter(c => c.is_active === isActive)
      rows.sort((a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name, 'fa'))
      return paginateSlice(rows, 100, 0)
    },

    async createCategory(payload: CategoryWritePayload): Promise<CategoryAdmin> {
      await delayMock(90)
      const { db, staff } = requireStaffSession()
      if (db.categories.some(c => c.slug === payload.slug)) {
        throw new MockApiError(422, 'SLUG_ALREADY_EXISTS', 'این نامک (slug) قبلاً ثبت شده است.')
      }
      const nowIso = new Date().toISOString()
      const created: CategoryAdmin = {
        id: db.nextIds.category++,
        name: payload.name.trim(),
        slug: payload.slug.trim(),
        description: (payload.description || '').trim(),
        image_url: '/svg/food.svg',
        webp_image_url: null,
        display_order: payload.display_order ?? 0,
        is_active: payload.is_active ?? true,
        created_at: nowIso,
        updated_at: nowIso,
      }
      db.categories.push(created)
      recordMockAuditLog(db, {
        actor: staff,
        action: 'CATEGORY_CREATED',
        targetType: 'Category',
        targetId: created.id,
        summary: `ایجاد دسته‌بندی «${created.name}»`,
        changes: {
          name: created.name,
          slug: created.slug,
          is_active: created.is_active,
        },
      })
      writeMockDb(db)
      return structuredClone(created)
    },

    async updateCategory(id: number, payload: Partial<CategoryWritePayload>): Promise<CategoryAdmin> {
      await delayMock(90)
      const { db, staff } = requireStaffSession()
      const cat = db.categories.find(c => c.id === id)
      if (!cat) throw new MockApiError(404, 'CATEGORY_NOT_FOUND', 'دسته‌بندی یافت نشد.')
      const before = {
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        display_order: cat.display_order,
        is_active: cat.is_active,
      }
      if (payload.name !== undefined) cat.name = payload.name.trim()
      if (payload.slug !== undefined) {
        if (db.categories.some(c => c.slug === payload.slug && c.id !== id)) {
          throw new MockApiError(422, 'SLUG_ALREADY_EXISTS', 'این نامک (slug) تکراری است.')
        }
        cat.slug = payload.slug.trim()
      }
      if (payload.description !== undefined) cat.description = payload.description.trim()
      if (payload.display_order !== undefined) cat.display_order = payload.display_order
      if (payload.is_active !== undefined) cat.is_active = payload.is_active
      cat.updated_at = new Date().toISOString()

      for (const p of db.products) {
        if (p.category.id === cat.id) {
          p.category = structuredClone(cat)
        }
      }

      const changes: Record<string, { old: unknown; new: unknown }> = {}
      if (before.name !== cat.name) changes.name = { old: before.name, new: cat.name }
      if (before.slug !== cat.slug) changes.slug = { old: before.slug, new: cat.slug }
      if (before.description !== cat.description) {
        changes.description = { old: before.description, new: cat.description }
      }
      if (before.display_order !== cat.display_order) {
        changes.display_order = { old: before.display_order, new: cat.display_order }
      }
      if (before.is_active !== cat.is_active) {
        changes.is_active = { old: before.is_active, new: cat.is_active }
      }
      if (Object.keys(changes).length > 0) {
        recordMockAuditLog(db, {
          actor: staff,
          action: 'CATEGORY_UPDATED',
          targetType: 'Category',
          targetId: cat.id,
          summary: `ویرایش دسته‌بندی «${cat.name}»`,
          changes,
        })
      }
      writeMockDb(db)
      return structuredClone(cat)
    },

    async deleteCategory(id: number): Promise<void> {
      await delayMock(70)
      const { db, staff } = requireStaffSession()
      if (db.products.some(p => p.category.id === id)) {
        throw new MockApiError(422, 'CATEGORY_HAS_PRODUCTS', 'این دسته‌بندی دارای محصول فعال است و قابل حذف نیست.')
      }
      const idx = db.categories.findIndex(c => c.id === id)
      if (idx === -1) throw new MockApiError(404, 'CATEGORY_NOT_FOUND', 'دسته‌بندی یافت نشد.')
      const removed = db.categories[idx]
      db.categories.splice(idx, 1)
      if (removed) {
        recordMockAuditLog(db, {
          actor: staff,
          action: 'CATEGORY_DELETED',
          targetType: 'Category',
          targetId: removed.id,
          summary: `حذف دسته‌بندی «${removed.name}»`,
          changes: { deleted: { old: false, new: true } },
        })
      }
      writeMockDb(db)
    },

    async listAddOns(isAvailable?: boolean): Promise<PaginatedResponse<AddOnAdmin>> {
      await delayMock(60)
      const { db } = requireStaffSession()
      let rows = [...db.addons]
      if (isAvailable !== undefined) rows = rows.filter(a => a.is_available === isAvailable)
      rows.sort((a, b) => a.name.localeCompare(b.name, 'fa'))
      return paginateSlice(rows, 100, 0)
    },

    async createAddOn(payload: AddOnWritePayload): Promise<AddOnAdmin> {
      await delayMock(80)
      const { db, staff } = requireStaffSession()
      const nowIso = new Date().toISOString()
      const created: AddOnAdmin = {
        id: db.nextIds.addon++,
        name: payload.name.trim(),
        price: Math.max(0, Math.round(payload.price)),
        is_available: payload.is_available ?? true,
        created_at: nowIso,
        updated_at: nowIso,
      }
      db.addons.push(created)
      recordMockAuditLog(db, {
        actor: staff,
        action: 'ADDON_CREATED',
        targetType: 'AddOn',
        targetId: created.id,
        summary: `ایجاد افزودنی «${created.name}»`,
        changes: {
          name: created.name,
          price: created.price,
          is_available: created.is_available,
        },
      })
      writeMockDb(db)
      return structuredClone(created)
    },

    async updateAddOn(id: number, payload: Partial<AddOnWritePayload>): Promise<AddOnAdmin> {
      await delayMock(80)
      const { db, staff } = requireStaffSession()
      const addon = db.addons.find(a => a.id === id)
      if (!addon) throw new MockApiError(404, 'ADDON_NOT_FOUND', 'افزودنی یافت نشد.')
      const before = {
        name: addon.name,
        price: addon.price,
        is_available: addon.is_available,
      }
      if (payload.name !== undefined) addon.name = payload.name.trim()
      if (payload.price !== undefined) addon.price = Math.max(0, Math.round(payload.price))
      if (payload.is_available !== undefined) addon.is_available = payload.is_available
      addon.updated_at = new Date().toISOString()

      const changes: Record<string, { old: unknown; new: unknown }> = {}
      if (before.name !== addon.name) changes.name = { old: before.name, new: addon.name }
      if (before.price !== addon.price) changes.price = { old: before.price, new: addon.price }
      if (before.is_available !== addon.is_available) {
        changes.is_available = { old: before.is_available, new: addon.is_available }
      }
      if (Object.keys(changes).length > 0) {
        recordMockAuditLog(db, {
          actor: staff,
          action: 'ADDON_UPDATED',
          targetType: 'AddOn',
          targetId: addon.id,
          summary: `ویرایش افزودنی «${addon.name}»`,
          changes,
        })
      }
      writeMockDb(db)
      return structuredClone(addon)
    },

    async deleteAddOn(id: number): Promise<void> {
      await delayMock(70)
      const { db, staff } = requireStaffSession()
      const idx = db.addons.findIndex(a => a.id === id)
      if (idx === -1) throw new MockApiError(404, 'ADDON_NOT_FOUND', 'افزودنی یافت نشد.')
      const removed = db.addons[idx]
      db.addons.splice(idx, 1)
      db.productAddons = db.productAddons.filter(link => link.addon_id !== id)
      if (removed) {
        recordMockAuditLog(db, {
          actor: staff,
          action: 'ADDON_DELETED',
          targetType: 'AddOn',
          targetId: removed.id,
          summary: `حذف افزودنی «${removed.name}»`,
          changes: { deleted: { old: false, new: true } },
        })
      }
      writeMockDb(db)
    },

    async listProducts(params: {
      category_id?: number
      status?: string
      is_main_dish?: boolean
      search?: string
      limit?: number
      offset?: number
    } = {}): Promise<PaginatedResponse<ProductAdmin>> {
      await delayMock(80)
      const { db } = requireStaffSession()
      let rows = [...db.products]
      if (params.category_id) rows = rows.filter(p => p.category.id === params.category_id)
      if (params.status) rows = rows.filter(p => p.status === params.status)
      if (params.is_main_dish !== undefined) rows = rows.filter(p => p.is_main_dish === params.is_main_dish)
      if (params.search?.trim()) {
        const q = params.search.trim().toLowerCase()
        rows = rows.filter(
          p => p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q)
        )
      }
      rows.sort((a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name, 'fa'))
      return paginateSlice(rows, params.limit ?? 50, params.offset ?? 0)
    },

    async getProduct(id: number): Promise<ProductDetailAdmin> {
      await delayMock(60)
      const { db } = requireStaffSession()
      const product = db.products.find(p => p.id === id)
      if (!product) throw new MockApiError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد.')
      return {
        ...structuredClone(product),
        addons: resolveProductAddons(product.id, db.productAddons, db.addons, true),
      }
    },

    async createProduct(payload: ProductWritePayload, imageDataUrl?: string): Promise<ProductDetailAdmin> {
      await delayMock(100)
      const { db } = requireStaffSession()
      const category = db.categories.find(c => c.id === payload.category_id)
      if (!category) throw new MockApiError(404, 'CATEGORY_NOT_FOUND', 'دسته‌بندی یافت نشد.')
      if (db.products.some(p => p.slug === payload.slug)) {
        throw new MockApiError(422, 'SLUG_ALREADY_EXISTS', 'این نامک محصول قبلاً ثبت شده است.')
      }
      if (
        payload.compare_at_price !== undefined &&
        payload.compare_at_price !== null &&
        payload.compare_at_price <= payload.price
      ) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'قیمت قبل از تخفیف باید بیشتر از قیمت فروش باشد.')
      }

      const nowIso = new Date().toISOString()
      const created: ProductAdmin = syncProductDerivedFields({
        id: db.nextIds.product++,
        category: structuredClone(category),
        name: payload.name.trim(),
        slug: payload.slug.trim(),
        description: (payload.description || '').trim(),
        image_url: imageDataUrl || '/img/placeholder.webp',
        webp_image_url: imageDataUrl || '/img/placeholder.webp',
        price: Math.max(0, Math.round(payload.price)),
        compare_at_price: payload.compare_at_price ?? null,
        discount_percent: 0,
        status: payload.status ?? 'AVAILABLE',
        is_main_dish: payload.is_main_dish ?? true,
        prep_time_minutes: payload.prep_time_minutes ?? 0,
        display_order: payload.display_order ?? 0,
        created_at: nowIso,
        updated_at: nowIso,
      })

      db.products.push(created)

      if (payload.addons) {
        for (const link of payload.addons) {
          if (link.min_quantity > link.max_quantity) {
            throw new MockApiError(422, 'VALIDATION_ERROR', 'بیشینه افزودنی نباید کمتر از کمینه باشد.')
          }
          db.productAddons.push({
            id: db.nextIds.productAddon++,
            product_id: created.id,
            addon_id: link.addon_id,
            min_quantity: link.min_quantity,
            max_quantity: link.max_quantity,
          })
        }
      }

      writeMockDb(db)
      return backofficeApi.catalog.getProduct(created.id)
    },

    async updateProduct(
      id: number,
      payload: Partial<ProductWritePayload>,
      imageDataUrl?: string
    ): Promise<ProductDetailAdmin> {
      await delayMock(100)
      const { db } = requireStaffSession()
      const product = db.products.find(p => p.id === id)
      if (!product) throw new MockApiError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد.')

      const nextPrice = payload.price ?? product.price
      const nextCompare =
        payload.compare_at_price !== undefined ? payload.compare_at_price : product.compare_at_price
      if (nextCompare !== null && nextCompare !== undefined && nextCompare <= nextPrice) {
        throw new MockApiError(422, 'INVALID_PRICE', 'قیمت قبل از تخفیف باید بیشتر از قیمت فروش باشد.')
      }

      if (payload.category_id !== undefined) {
        const category = db.categories.find(c => c.id === payload.category_id)
        if (!category) throw new MockApiError(404, 'CATEGORY_NOT_FOUND', 'دسته‌بندی یافت نشد.')
        product.category = structuredClone(category)
      }
      if (payload.name !== undefined) product.name = payload.name.trim()
      if (payload.slug !== undefined) {
        if (db.products.some(p => p.slug === payload.slug && p.id !== id)) {
          throw new MockApiError(422, 'SLUG_ALREADY_EXISTS', 'این نامک محصول قبلاً ثبت شده است.')
        }
        product.slug = payload.slug.trim()
      }
      if (payload.description !== undefined) product.description = payload.description.trim()
      if (payload.price !== undefined) product.price = Math.max(0, Math.round(payload.price))
      if (payload.compare_at_price !== undefined) product.compare_at_price = payload.compare_at_price
      if (payload.status !== undefined) product.status = payload.status
      if (payload.is_main_dish !== undefined) product.is_main_dish = payload.is_main_dish
      if (payload.prep_time_minutes !== undefined) product.prep_time_minutes = payload.prep_time_minutes
      if (payload.display_order !== undefined) product.display_order = payload.display_order
      if (imageDataUrl) {
        product.image_url = imageDataUrl
        product.webp_image_url = imageDataUrl
      }

      syncProductDerivedFields(product)
      product.updated_at = new Date().toISOString()

      if (payload.addons !== undefined) {
        db.productAddons = db.productAddons.filter(l => l.product_id !== id)
        for (const link of payload.addons) {
          if (link.min_quantity > link.max_quantity) {
            throw new MockApiError(422, 'VALIDATION_ERROR', 'بیشینه افزودنی نباید کمتر از کمینه باشد.')
          }
          db.productAddons.push({
            id: db.nextIds.productAddon++,
            product_id: id,
            addon_id: link.addon_id,
            min_quantity: link.min_quantity,
            max_quantity: link.max_quantity,
          })
        }
      }

      writeMockDb(db)
      return backofficeApi.catalog.getProduct(id)
    },

    async setProductAddons(id: number, addons: AddonLinkInput[]): Promise<ProductDetailAdmin> {
      return backofficeApi.catalog.updateProduct(id, { addons })
    },

    async deleteProduct(id: number): Promise<void> {
      await delayMock(70)
      const { db } = requireStaffSession()
      const idx = db.products.findIndex(p => p.id === id)
      if (idx === -1) throw new MockApiError(404, 'PRODUCT_NOT_FOUND', 'محصول یافت نشد.')
      db.products.splice(idx, 1)
      db.productAddons = db.productAddons.filter(l => l.product_id !== id)
      writeMockDb(db)
    },
  },

  cms: {
    async getRestaurantSettings(): Promise<RestaurantSettings> {
      await delayMock(60)
      const { db } = requireStaffSession()
      return structuredClone(db.restaurantSettings)
    },

    async updateRestaurantSettings(payload: Partial<RestaurantSettings>): Promise<RestaurantSettings> {
      await delayMock(90)
      const { db } = requireStaffSession()
      const nextOpen = payload.open_time ?? db.restaurantSettings.open_time
      const nextClose = payload.close_time ?? db.restaurantSettings.close_time
      if (nextOpen === nextClose) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'زمان باز و بسته شدن نمی‌تواند یکسان باشد.')
      }
      db.restaurantSettings = {
        ...db.restaurantSettings,
        ...payload,
        updated_at: new Date().toISOString(),
      }
      writeMockDb(db)
      return structuredClone(db.restaurantSettings)
    },

    async getAllSiteSections(): Promise<SiteSectionsMap> {
      await delayMock(60)
      const { db } = requireStaffSession()
      return structuredClone(db.siteSections)
    },

    async updateSiteSection<K extends SiteSectionKey>(
      key: K,
      content: SiteSectionsMap[K]
    ): Promise<{ key: K; content: SiteSectionsMap[K] }> {
      await delayMock(90)
      const { db } = requireStaffSession()
      db.siteSections[key] = structuredClone(content)
      writeMockDb(db)
      return { key, content: structuredClone(content) }
    },

    async listMediaAssets(kind?: MediaAssetKind): Promise<MediaAssetAdmin[]> {
      await delayMock(60)
      const { db } = requireStaffSession()
      return db.mediaAssets
        .filter(m => !kind || m.kind === kind)
        .map(m => structuredClone(m))
    },

    async createMediaAsset(payload: {
      kind: MediaAssetKind
      fileUrl: string
      title?: string
      alt_text?: string
    }): Promise<MediaAssetAdmin> {
      await delayMock(100)
      const { db, staff } = requireStaffSession()
      const created: MediaAssetAdmin = {
        id: db.nextIds.media++,
        kind: payload.kind,
        title: (payload.title || '').trim(),
        alt_text: (payload.alt_text || '').trim(),
        file: payload.fileUrl,
        webp_file: payload.fileUrl,
        created_at: new Date().toISOString(),
      }
      db.mediaAssets.unshift(created)
      recordMockAuditLog(db, {
        actor: staff,
        action: 'MEDIA_ASSET_CREATED',
        targetType: 'MediaAsset',
        targetId: created.id,
        summary: `بارگذاری رسانه «${created.title || created.kind}»`,
        changes: { kind: created.kind, title: created.title, alt_text: created.alt_text },
      })
      writeMockDb(db)
      return structuredClone(created)
    },

    async updateMediaAsset(
      id: number,
      payload: { title?: string; alt_text?: string }
    ): Promise<MediaAssetAdmin> {
      await delayMock(70)
      const { db, staff } = requireStaffSession()
      const asset = db.mediaAssets.find(m => m.id === id)
      if (!asset) throw new MockApiError(404, 'MEDIA_NOT_FOUND', 'فایل رسانه‌ای یافت نشد.')
      const before = { title: asset.title, alt_text: asset.alt_text }
      if (payload.title !== undefined) asset.title = payload.title.trim()
      if (payload.alt_text !== undefined) asset.alt_text = payload.alt_text.trim()

      const changes: Record<string, { old: unknown; new: unknown }> = {}
      if (before.title !== asset.title) changes.title = { old: before.title, new: asset.title }
      if (before.alt_text !== asset.alt_text) {
        changes.alt_text = { old: before.alt_text, new: asset.alt_text }
      }
      if (Object.keys(changes).length > 0) {
        recordMockAuditLog(db, {
          actor: staff,
          action: 'MEDIA_ASSET_UPDATED',
          targetType: 'MediaAsset',
          targetId: asset.id,
          summary: `ویرایش رسانه «${asset.title || asset.kind}»`,
          changes,
        })
      }
      writeMockDb(db)
      return structuredClone(asset)
    },

    async deleteMediaAsset(id: number): Promise<void> {
      await delayMock(60)
      const { db, staff } = requireStaffSession()
      const idx = db.mediaAssets.findIndex(m => m.id === id)
      if (idx === -1) return
      const removed = db.mediaAssets[idx]
      db.mediaAssets.splice(idx, 1)
      if (removed) {
        recordMockAuditLog(db, {
          actor: staff,
          action: 'MEDIA_ASSET_DELETED',
          targetType: 'MediaAsset',
          targetId: removed.id,
          summary: `حذف رسانه «${removed.title || removed.kind}»`,
          changes: { deleted: { old: false, new: true } },
        })
      }
      writeMockDb(db)
    },
  },

  promoCodes: {
    async listPromoCodes(params: {
      search?: string
      is_active?: boolean
      limit?: number
      offset?: number
    } = {}): Promise<PaginatedResponse<PromoCodeAdmin>> {
      await delayMock(60)
      const { db } = requireStaffSession('MANAGER')
      let rows = db.promoCodes.map(promo => ({
        ...promo,
        usage_count: db.promoUsages.filter(
          u => u.promo_code_id === promo.id && u.deleted_at === null
        ).length,
      }))
      if (params.search?.trim()) {
        const q = params.search.trim().toLowerCase()
        rows = rows.filter(p => p.code.toLowerCase().includes(q))
      }
      if (params.is_active !== undefined) {
        rows = rows.filter(p => p.is_active === params.is_active)
      }
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at))
      return paginateSlice(rows, params.limit ?? 20, params.offset ?? 0)
    },

    async getPromoCode(id: number): Promise<PromoCodeAdmin> {
      await delayMock(50)
      const { db } = requireStaffSession('MANAGER')
      const promo = db.promoCodes.find(p => p.id === id)
      if (!promo) throw new MockApiError(404, 'PROMO_CODE_NOT_FOUND', 'کد تخفیف یافت نشد.')
      return {
        ...structuredClone(promo),
        usage_count: db.promoUsages.filter(
          u => u.promo_code_id === promo.id && u.deleted_at === null
        ).length,
      }
    },

    async createPromoCode(payload: PromoCodeWritePayload): Promise<PromoCodeAdmin> {
      await delayMock(80)
      const { db } = requireStaffSession('MANAGER')
      const code = normalizePromoCode(payload.code)
      if (!code) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'وارد کردن کد تخفیف الزامی است.', {
          code: 'این فیلد الزامی است.',
        })
      }
      if (db.promoCodes.some(p => normalizePromoCode(p.code) === code)) {
        throw new MockApiError(422, 'PROMO_CODE_DUPLICATE', 'کد تخفیف تکراری است.', { code })
      }
      if (
        payload.discount_type === 'PERCENTAGE' &&
        (payload.discount_value < 1 || payload.discount_value > 100)
      ) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.')
      }
      if (payload.discount_type === 'FIXED' && payload.discount_value <= 0) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'مبلغ تخفیف باید بزرگ‌تر از صفر باشد.')
      }
      if (
        payload.valid_from &&
        payload.valid_until &&
        new Date(payload.valid_until) <= new Date(payload.valid_from)
      ) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'زمان پایان اعتبار باید بعد از زمان شروع باشد.')
      }
      const nowIso = new Date().toISOString()
      const created: PromoCodeAdmin = {
        id: db.nextIds.promoCode++,
        code,
        discount_type: payload.discount_type,
        discount_value: Math.round(payload.discount_value),
        max_discount_amount: payload.max_discount_amount ?? null,
        min_order_amount: Math.max(0, Math.round(payload.min_order_amount ?? 0)),
        valid_from: payload.valid_from ?? null,
        valid_until: payload.valid_until ?? null,
        max_total_uses: payload.max_total_uses ?? null,
        max_uses_per_customer: Math.max(1, Math.round(payload.max_uses_per_customer ?? 1)),
        first_order_only: Boolean(payload.first_order_only),
        is_active: payload.is_active ?? true,
        usage_count: 0,
        created_at: nowIso,
        updated_at: nowIso,
      }
      db.promoCodes.unshift(created)
      writeMockDb(db)
      return structuredClone(created)
    },

    async updatePromoCode(
      id: number,
      payload: Partial<PromoCodeWritePayload>
    ): Promise<PromoCodeAdmin> {
      await delayMock(80)
      const { db } = requireStaffSession('MANAGER')
      const promo = db.promoCodes.find(p => p.id === id)
      if (!promo) throw new MockApiError(404, 'PROMO_CODE_NOT_FOUND', 'کد تخفیف یافت نشد.')

      const nextCode = payload.code !== undefined ? normalizePromoCode(payload.code) : promo.code
      if (!nextCode) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'وارد کردن کد تخفیف الزامی است.')
      }
      if (db.promoCodes.some(p => p.id !== id && normalizePromoCode(p.code) === nextCode)) {
        throw new MockApiError(422, 'PROMO_CODE_DUPLICATE', 'کد تخفیف تکراری است.', {
          code: nextCode,
        })
      }
      const nextType = payload.discount_type ?? promo.discount_type
      const nextValue = payload.discount_value ?? promo.discount_value
      if (nextType === 'PERCENTAGE' && (nextValue < 1 || nextValue > 100)) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.')
      }
      if (nextType === 'FIXED' && nextValue <= 0) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'مبلغ تخفیف باید بزرگ‌تر از صفر باشد.')
      }
      const nextFrom = payload.valid_from !== undefined ? payload.valid_from : promo.valid_from
      const nextUntil = payload.valid_until !== undefined ? payload.valid_until : promo.valid_until
      if (nextFrom && nextUntil && new Date(nextUntil) <= new Date(nextFrom)) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'زمان پایان اعتبار باید بعد از زمان شروع باشد.')
      }

      promo.code = nextCode
      promo.discount_type = nextType
      promo.discount_value = Math.round(nextValue)
      if (payload.max_discount_amount !== undefined) promo.max_discount_amount = payload.max_discount_amount
      if (payload.min_order_amount !== undefined) promo.min_order_amount = Math.max(0, Math.round(payload.min_order_amount))
      promo.valid_from = nextFrom
      promo.valid_until = nextUntil
      if (payload.max_total_uses !== undefined) promo.max_total_uses = payload.max_total_uses
      if (payload.max_uses_per_customer !== undefined) {
        promo.max_uses_per_customer = Math.max(1, Math.round(payload.max_uses_per_customer))
      }
      if (payload.first_order_only !== undefined) promo.first_order_only = payload.first_order_only
      if (payload.is_active !== undefined) promo.is_active = payload.is_active
      promo.updated_at = new Date().toISOString()

      writeMockDb(db)
      return backofficeApi.promoCodes.getPromoCode(id)
    },

    async deletePromoCode(id: number): Promise<void> {
      await delayMock(60)
      const { db } = requireStaffSession('MANAGER')
      const idx = db.promoCodes.findIndex(p => p.id === id)
      if (idx === -1) throw new MockApiError(404, 'PROMO_CODE_NOT_FOUND', 'کد تخفیف یافت نشد.')
      db.promoCodes.splice(idx, 1)
      writeMockDb(db)
    },
  },

  analytics: {
    async getSales(params: SalesAnalyticsParams = {}): Promise<SalesAnalyticsResponse> {
      await delayMock(80)
      const { db } = requireStaffSession('MANAGER')
      const period: AnalyticsPeriod = params.period ?? '7d'
      const { dateFrom, dateTo } = resolveReportRange(
        period,
        params.date_from,
        params.date_to
      )

      const reportingStatuses = new Set(['PAID', 'AWAITING_REFUND', 'REFUNDED'])
      const nonRefundedStatuses = new Set(['PAID', 'AWAITING_REFUND'])
      const paidOrders = db.orders.filter(o => {
        const day = o.created_at.slice(0, 10)
        return reportingStatuses.has(o.payment_status) && day >= dateFrom && day <= dateTo
      })
      const nonRefundedOrders = paidOrders.filter(o => nonRefundedStatuses.has(o.payment_status))

      let grossSales = 0
      let refundedCount = 0
      let refundedAmount = 0
      let totalDeliveryFees = 0
      let totalPackagingFees = 0
      let totalDiscounts = 0

      for (const order of paidOrders) {
        grossSales += order.total_amount
        totalDeliveryFees += order.delivery_fee
        totalPackagingFees += order.packaging_fee ?? 0
        totalDiscounts += order.discount_amount ?? 0
        if (order.payment_status === 'REFUNDED') {
          refundedCount += 1
          refundedAmount += order.total_amount
        }
      }

      const paidOrdersCount = nonRefundedOrders.length
      const averageOrderValue =
        paidOrdersCount > 0
          ? Math.round(nonRefundedOrders.reduce((s, o) => s + o.total_amount, 0) / paidOrdersCount)
          : 0

      const productByName = new Map(db.products.map(p => [p.name, p]))
      const productStats = new Map<string, { quantity: number; revenue: number }>()
      for (const order of nonRefundedOrders) {
        for (const item of order.items) {
          const prev = productStats.get(item.product_name_snapshot) ?? { quantity: 0, revenue: 0 }
          prev.quantity += item.quantity
          prev.revenue += item.line_total
          productStats.set(item.product_name_snapshot, prev)
        }
      }

      const topProducts: TopProductStat[] = Array.from(productStats.entries())
        .map(([name, stat]) => ({
          product_id: productByName.get(name)?.id ?? 0,
          product_name: name,
          quantity: stat.quantity,
          revenue: stat.revenue,
        }))
        .sort((a, b) => b.quantity - a.quantity || a.product_name.localeCompare(b.product_name, 'fa'))
        .slice(0, 10)

      const activeCatIds = new Set(db.categories.filter(c => c.is_active).map(c => c.id))
      const leastSellingProducts: LeastSellingProductStat[] = db.products
        .filter(p => p.status === 'AVAILABLE' && activeCatIds.has(p.category.id))
        .map(p => ({
          id: p.id,
          name: p.name,
          quantity_sold: productStats.get(p.name)?.quantity ?? 0,
        }))
        .sort((a, b) => a.quantity_sold - b.quantity_sold || a.name.localeCompare(b.name, 'fa'))
        .slice(0, 5)

      const peakMap = new Map<number, { order_count: number; revenue: number }>()
      for (const order of paidOrders) {
        const hour = new Date(order.created_at).getHours()
        const entry = peakMap.get(hour) ?? { order_count: 0, revenue: 0 }
        entry.order_count += 1
        entry.revenue += order.total_amount
        peakMap.set(hour, entry)
      }
      const peakHours: PeakHourStat[] = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        order_count: peakMap.get(hour)?.order_count ?? 0,
        revenue: peakMap.get(hour)?.revenue ?? 0,
      }))

      const dailyMap = new Map<string, { order_count: number; revenue: number }>()
      for (const order of paidOrders) {
        const day = order.created_at.slice(0, 10)
        const entry = dailyMap.get(day) ?? { order_count: 0, revenue: 0 }
        entry.order_count += 1
        if (order.payment_status !== 'REFUNDED') {
          entry.revenue += order.total_amount
        }
        dailyMap.set(day, entry)
      }

      const dailyTrend: DailyTrendStat[] = []
      let cursor = dateFrom
      while (cursor <= dateTo) {
        const row = dailyMap.get(cursor)
        dailyTrend.push({
          date: cursor,
          order_count: row?.order_count ?? 0,
          revenue: row?.revenue ?? 0,
        })
        cursor = shiftIsoDate(cursor, 1)
      }

      return {
        period,
        date_from: dateFrom,
        date_to: dateTo,
        gross_sales: grossSales,
        refunded_count: refundedCount,
        refunded_amount: refundedAmount,
        net_sales: grossSales - refundedAmount,
        paid_orders_count: paidOrdersCount,
        average_order_value: averageOrderValue,
        total_delivery_fees: totalDeliveryFees,
        total_packaging_fees: totalPackagingFees,
        total_discounts: totalDiscounts,
        top_products: topProducts,
        least_selling_products: leastSellingProducts,
        peak_hours: peakHours,
        daily_trend: dailyTrend,
      }
    },
  },

  expenses: {
    async list(params: ExpenseListParams = {}): Promise<ExpenseListResponse> {
      await delayMock(70)
      const { db } = requireStaffSession('MANAGER')
      if (params.category && !EXPENSE_CATEGORIES.includes(params.category)) {
        throw new MockApiError(400, 'VALIDATION_ERROR', 'دسته‌بندی هزینه نامعتبر است.', {
          category: params.category,
        })
      }
      const search = (params.search ?? '').trim().toLowerCase()
      const rows = liveExpenses(db)
        .filter(row => {
          if (params.category && row.category !== params.category) return false
          if (params.date_from && row.expense_date < params.date_from) return false
          if (params.date_to && row.expense_date > params.date_to) return false
          if (search) {
            const haystack = `${row.title} ${row.notes}`.toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort(
          (a, b) =>
            b.expense_date.localeCompare(a.expense_date) ||
            b.created_at.localeCompare(a.created_at) ||
            b.id - a.id
        )
      const page = paginateSlice(rows, params.limit ?? 20, params.offset ?? 0)
      return {
        ...page,
        results: page.results.map(row => toExpenseAdmin(db, row)),
        total_filtered_amount: rows.reduce((sum, row) => sum + row.amount, 0),
      }
    },

    async get(id: number): Promise<ExpenseAdmin> {
      await delayMock(50)
      const { db } = requireStaffSession('MANAGER')
      const row = liveExpenses(db).find(item => item.id === id)
      if (!row) {
        throw new MockApiError(404, 'EXPENSE_NOT_FOUND', 'هزینه یافت نشد.')
      }
      return toExpenseAdmin(db, row)
    },

    async create(payload: ExpenseWritePayload): Promise<ExpenseAdmin> {
      await delayMock(80)
      const { db, staff } = requireStaffSession('MANAGER')
      const title = payload.title.trim()
      if (!title) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'عنوان هزینه الزامی است.', {
          title: 'این فیلد الزامی است.',
        })
      }
      if (!Number.isInteger(payload.amount) || payload.amount < 1) {
        throw new MockApiError(
          422,
          'VALIDATION_ERROR',
          'مبلغ هزینه باید عددی بزرگ‌تر از صفر باشد.',
          { amount: 'حداقل مقدار ۱ است.' }
        )
      }
      const nowIso = new Date().toISOString()
      const row: MockExpenseRow = {
        id: db.nextIds.expense++,
        title,
        category: payload.category ?? 'OTHER',
        amount: payload.amount,
        expense_date: payload.expense_date ?? todayIsoDate(),
        notes: (payload.notes ?? '').trim(),
        recorded_by_id: staff.id,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
      }
      db.expenses.unshift(row)
      recordMockAuditLog(db, {
        actor: staff,
        action: 'EXPENSE_CREATED',
        targetType: 'Expense',
        targetId: row.id,
        summary: `ثبت هزینه «${row.title}» به مبلغ ${row.amount} تومان`,
        changes: {
          title: row.title,
          category: row.category,
          amount: row.amount,
          expense_date: row.expense_date,
        },
      })
      writeMockDb(db)
      return toExpenseAdmin(db, row)
    },

    async update(id: number, payload: Partial<ExpenseWritePayload>): Promise<ExpenseAdmin> {
      await delayMock(70)
      const { db, staff } = requireStaffSession('MANAGER')
      const row = liveExpenses(db).find(item => item.id === id)
      if (!row) {
        throw new MockApiError(404, 'EXPENSE_NOT_FOUND', 'هزینه یافت نشد.')
      }
      const changes: Record<string, { old: unknown; new: unknown }> = {}
      const track = (field: string, before: unknown, after: unknown): void => {
        if (before !== after) changes[field] = { old: before, new: after }
      }

      if (payload.title !== undefined) {
        const nextTitle = payload.title.trim()
        if (!nextTitle) {
          throw new MockApiError(422, 'VALIDATION_ERROR', 'عنوان هزینه الزامی است.', {
            title: 'این فیلد الزامی است.',
          })
        }
        track('title', row.title, nextTitle)
        row.title = nextTitle
      }
      if (payload.category !== undefined) {
        if (!EXPENSE_CATEGORIES.includes(payload.category)) {
          throw new MockApiError(400, 'VALIDATION_ERROR', 'دسته‌بندی هزینه نامعتبر است.', {
            category: payload.category,
          })
        }
        track('category', row.category, payload.category)
        row.category = payload.category
      }
      if (payload.amount !== undefined) {
        if (!Number.isInteger(payload.amount) || payload.amount < 1) {
          throw new MockApiError(
            422,
            'VALIDATION_ERROR',
            'مبلغ هزینه باید عددی بزرگ‌تر از صفر باشد.',
            { amount: 'حداقل مقدار ۱ است.' }
          )
        }
        track('amount', row.amount, payload.amount)
        row.amount = payload.amount
      }
      if (payload.expense_date !== undefined) {
        track('expense_date', row.expense_date, payload.expense_date)
        row.expense_date = payload.expense_date
      }
      if (payload.notes !== undefined) {
        const nextNotes = payload.notes.trim()
        track('notes', row.notes, nextNotes)
        row.notes = nextNotes
      }

      if (Object.keys(changes).length > 0) {
        row.updated_at = new Date().toISOString()
        recordMockAuditLog(db, {
          actor: staff,
          action: 'EXPENSE_UPDATED',
          targetType: 'Expense',
          targetId: row.id,
          summary: `ویرایش هزینه «${row.title}»`,
          changes,
        })
        writeMockDb(db)
      }
      return toExpenseAdmin(db, row)
    },

    async delete(id: number): Promise<void> {
      await delayMock(60)
      const { db, staff } = requireStaffSession('MANAGER')
      const row = liveExpenses(db).find(item => item.id === id)
      if (!row) {
        throw new MockApiError(404, 'EXPENSE_NOT_FOUND', 'هزینه یافت نشد.')
      }
      const nowIso = new Date().toISOString()
      row.deleted_at = nowIso
      row.updated_at = nowIso
      recordMockAuditLog(db, {
        actor: staff,
        action: 'EXPENSE_DELETED',
        targetType: 'Expense',
        targetId: row.id,
        summary: `حذف هزینه «${row.title}»`,
        changes: { deleted: { old: false, new: true } },
      })
      writeMockDb(db)
    },
  },

  reports: {
    async getDailyReconciliation(date?: string): Promise<DailyReconciliationResponse> {
      await delayMock(80)
      const { db } = requireStaffSession('MANAGER')
      const day = date || todayIsoDate()
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'فرمت تاریخ نامعتبر است.', {
          date: day,
        })
      }

      const paidToday = db.orders.filter(order => {
        if (!order.paid_at) return false
        return order.paid_at.slice(0, 10) === day
      })
      const collectedBreakdown: CollectedBreakdown = {
        subtotal: 0,
        delivery_fee: 0,
        packaging_fee: 0,
        promo_discount: 0,
        reward_discount: 0,
      }
      let collectedAmount = 0
      for (const order of paidToday) {
        collectedAmount += order.total_amount
        collectedBreakdown.subtotal += order.subtotal
        collectedBreakdown.delivery_fee += order.delivery_fee
        collectedBreakdown.packaging_fee += order.packaging_fee ?? 0
        collectedBreakdown.promo_discount += order.discount_amount ?? 0
        collectedBreakdown.reward_discount += order.reward_discount_amount ?? 0
      }

      const refundedToday = db.orders
        .filter(order => Boolean(order.refunded_at) && order.refunded_at?.slice(0, 10) === day)
        .sort(
          (a, b) =>
            (b.refunded_at ?? '').localeCompare(a.refunded_at ?? '') || b.id - a.id
        )
      const refundedRows = refundedToday.map(toReconciliationRow)
      const refundedAmount = refundedRows.reduce((sum, row) => sum + row.total_amount, 0)

      const awaitingRows = db.orders
        .filter(order => order.payment_status === 'AWAITING_REFUND')
        .sort(
          (a, b) => (a.canceled_at ?? '').localeCompare(b.canceled_at ?? '') || a.id - b.id
        )
        .map(toReconciliationRow)

      const expensesToday = liveExpenses(db).filter(row => row.expense_date === day)
      const expensesTodayAmount = expensesToday.reduce((sum, row) => sum + row.amount, 0)

      return {
        date: day,
        collected_today_count: paidToday.length,
        collected_today_amount: collectedAmount,
        collected_breakdown: collectedBreakdown,
        by_payment_method: paymentMethodBreakdownOf(paidToday),
        refunded_today_count: refundedRows.length,
        refunded_today_amount: refundedAmount,
        refunded_orders: refundedRows,
        net_today_amount: collectedAmount - refundedAmount,
        expenses_today_count: expensesToday.length,
        expenses_today_amount: expensesTodayAmount,
        net_operating_balance: collectedAmount - refundedAmount - expensesTodayAmount,
        awaiting_refund_count: awaitingRows.length,
        awaiting_refund_total_amount: awaitingRows.reduce(
          (sum, row) => sum + row.total_amount,
          0
        ),
        awaiting_refund_orders: awaitingRows,
        unpaid_canceled_today_count: db.orders.filter(
          order =>
            order.created_at.slice(0, 10) === day &&
            order.status === 'CANCELED' &&
            order.payment_status === 'UNPAID'
        ).length,
      }
    },

    async getProfitLoss(params: SalesAnalyticsParams = {}): Promise<ProfitLossResponse> {
      await delayMock(90)
      const { db } = requireStaffSession('MANAGER')
      const period: AnalyticsPeriod = params.period ?? '7d'
      const { dateFrom, dateTo } = resolveReportRange(
        period,
        params.date_from,
        params.date_to
      )

      const revenue = computeRangeRevenue(db, dateFrom, dateTo)
      const refunds = computeRangeRefunds(db, dateFrom, dateTo)
      const expenses = computeRangeExpenses(db, dateFrom, dateTo)
      const netRevenue = revenue.gross - refunds.amount

      return {
        period,
        date_from: dateFrom,
        date_to: dateTo,
        gross_revenue: revenue.gross,
        revenue_by_payment_method: revenue.byMethod,
        refunded_count: refunds.count,
        refunded_amount: refunds.amount,
        net_revenue: netRevenue,
        breakdown: revenue.breakdown,
        total_expenses: expenses.total,
        expenses_by_category: expenses.byCategory,
        net_profit: netRevenue - expenses.total,
      }
    },

    async getProfitLossSeries(
      params: ProfitLossSeriesParams = {}
    ): Promise<ProfitLossSeriesResponse> {
      await delayMock(90)
      const { db } = requireStaffSession('MANAGER')
      const granularity = params.granularity ?? 'monthly'

      if (granularity !== 'monthly' && granularity !== 'daily') {
        throw new MockApiError(422, 'INVALID_GRANULARITY', 'نوع بازه گزارش نامعتبر است.', {
          granularity,
        })
      }

      const today = todayIsoDate()
      const buckets: Array<{ label: string; dateFrom: string; dateTo: string }> = []

      if (granularity === 'monthly') {
        const months = params.months ?? 6
        if (!Number.isInteger(months) || months < 1 || months > 24) {
          throw new MockApiError(422, 'INVALID_MONTHS', 'تعداد ماه‌ها باید بین ۱ تا ۲۴ باشد.', {
            months,
          })
        }
        const firstMonth = shiftMonthStart(monthStartOf(today), -(months - 1))
        for (let offset = 0; offset < months; offset += 1) {
          const start = shiftMonthStart(firstMonth, offset)
          buckets.push({
            label: start.slice(0, 7),
            dateFrom: start,
            dateTo: monthEndOf(start),
          })
        }
      } else {
        const period = params.period ?? '30d'
        const { dateFrom, dateTo } = resolveReportRange(
          period,
          params.date_from,
          params.date_to
        )
        const dayCount =
          Math.round(
            (Date.parse(`${dateTo}T00:00:00Z`) - Date.parse(`${dateFrom}T00:00:00Z`)) /
              86_400_000
          ) + 1
        if (dayCount > 90) {
          throw new MockApiError(
            422,
            'INVALID_DATE_RANGE',
            'بازه گزارش روزانه نمی‌تواند بیش از ۹۰ روز باشد.',
            { date_from: dateFrom, date_to: dateTo, max_days: 90 }
          )
        }
        let cursor = dateFrom
        while (cursor <= dateTo) {
          buckets.push({ label: cursor, dateFrom: cursor, dateTo: cursor })
          cursor = shiftIsoDate(cursor, 1)
        }
      }

      const series: ProfitLossSeriesPoint[] = buckets.map(bucket => {
        const revenue = computeRangeRevenue(db, bucket.dateFrom, bucket.dateTo)
        const refunds = computeRangeRefunds(db, bucket.dateFrom, bucket.dateTo)
        const expenses = computeRangeExpenses(db, bucket.dateFrom, bucket.dateTo)
        const netRevenue = revenue.gross - refunds.amount
        return {
          label: bucket.label,
          date_from: bucket.dateFrom,
          date_to: bucket.dateTo,
          gross_revenue: revenue.gross,
          refunded_amount: refunds.amount,
          net_revenue: netRevenue,
          total_expenses: expenses.total,
          net_profit: netRevenue - expenses.total,
          orders_count: revenue.ordersCount,
        }
      })

      return {
        granularity,
        date_from: buckets[0]?.dateFrom ?? today,
        date_to: granularity === 'monthly' ? today : buckets[buckets.length - 1]?.dateTo ?? today,
        summary: summarizeSeriesBuckets(series),
        series,
      }
    },

    async exportOrdersCsv(params: OrderBackofficeListParams = {}): Promise<CsvExportFile> {
      await delayMock(120)
      const { db } = requireStaffSession('MANAGER')
      const search = (params.search ?? '').trim().toLowerCase()
      const rows = db.orders
        .filter(order => {
          if (params.status && order.status !== params.status) return false
          if (params.payment_status && order.payment_status !== params.payment_status) return false
          if (params.payment_method && order.payment_method !== params.payment_method) return false
          if (params.delivery_type && order.delivery_type !== params.delivery_type) return false
          if (params.customer_id && order.customer_id !== params.customer_id) return false
          const createdDay = order.created_at.slice(0, 10)
          if (params.date_from && createdDay < params.date_from) return false
          if (params.date_to && createdDay > params.date_to) return false
          if (search) {
            const haystack = `${order.daily_number ?? ''} ${orderCustomerPhone(order)} ${orderCustomerName(order)}`.toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)

      const content = renderCsv(
        [
          'شناسه سفارش',
          'شماره روزانه',
          'تاریخ ثبت',
          'تاریخ پرداخت',
          'نوع تحویل',
          'روش پرداخت',
          'وضعیت سفارش',
          'وضعیت پرداخت',
          'نام مشتری',
          'شماره تماس',
          'کد اشتراک',
          'مبلغ اقلام',
          'هزینه ارسال',
          'هزینه بسته‌بندی',
          'کد تخفیف',
          'مبلغ تخفیف',
          'عنوان جایزه',
          'تخفیف جایزه',
          'مبلغ نهایی',
        ],
        rows.map(order => {
          const customer =
            order.customer_id === null
              ? null
              : db.customers.find(c => c.id === order.customer_id) ?? null
          return [
            order.id,
            order.daily_number ?? '',
            csvTimestamp(order.created_at),
            csvTimestamp(order.paid_at),
            DELIVERY_TYPE_LABELS[order.delivery_type],
            PAYMENT_METHOD_LABELS[order.payment_method],
            ORDER_STATUS_LABELS[order.status],
            PAYMENT_STATUS_LABELS[order.payment_status],
            orderCustomerName(order),
            orderCustomerPhone(order),
            customer?.subscription_code ?? '',
            order.subtotal,
            order.delivery_fee,
            order.packaging_fee ?? 0,
            order.promo_code_snapshot,
            order.discount_amount ?? 0,
            order.reward_title_snapshot,
            order.reward_discount_amount ?? 0,
            order.total_amount,
          ]
        })
      )

      return { filename: 'orders-export.csv', content }
    },

    async exportExpensesCsv(params: ExpenseListParams = {}): Promise<CsvExportFile> {
      await delayMock(120)
      const { db } = requireStaffSession('MANAGER')
      if (params.category && !EXPENSE_CATEGORIES.includes(params.category)) {
        throw new MockApiError(400, 'VALIDATION_ERROR', 'دسته‌بندی هزینه نامعتبر است.', {
          category: params.category,
        })
      }
      const search = (params.search ?? '').trim().toLowerCase()
      const rows = liveExpenses(db)
        .filter(row => {
          if (params.category && row.category !== params.category) return false
          if (params.date_from && row.expense_date < params.date_from) return false
          if (params.date_to && row.expense_date > params.date_to) return false
          if (search) {
            const haystack = `${row.title} ${row.notes}`.toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .sort(
          (a, b) =>
            b.expense_date.localeCompare(a.expense_date) ||
            b.created_at.localeCompare(a.created_at) ||
            b.id - a.id
        )

      const content = renderCsv(
        ['شناسه', 'تاریخ هزینه', 'دسته‌بندی', 'عنوان', 'مبلغ (تومان)', 'توضیحات', 'ثبت‌کننده'],
        rows.map(row => {
          const recorder =
            row.recorded_by_id === null
              ? null
              : db.customers.find(c => c.id === row.recorded_by_id) ?? null
          return [
            row.id,
            row.expense_date,
            EXPENSE_CATEGORY_LABELS[row.category],
            row.title,
            row.amount,
            row.notes,
            recorder?.full_name || recorder?.phone || '',
          ]
        })
      )

      return { filename: 'expenses-export.csv', content }
    },
  },

  shifts: {
    async open(payload: ShiftOpenPayload = {}): Promise<CashShiftAdmin> {
      await delayMock(80)
      const { db, staff } = requireStaffSession('CASHIER')
      const openingFloat = payload.opening_float ?? 0
      if (!Number.isInteger(openingFloat) || openingFloat < 0) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'تنخواه اولیه نمی‌تواند منفی باشد.', {
          opening_float: 'حداقل مقدار ۰ است.',
        })
      }
      if (db.cashShifts.some(shift => shift.status === 'OPEN')) {
        throw new MockApiError(
          409,
          'SHIFT_ALREADY_OPEN',
          'در حال حاضر یک شیفت باز وجود دارد. ابتدا شیفت فعلی را ببندید.'
        )
      }
      const nowIso = new Date().toISOString()
      const row: MockCashShiftRow = {
        id: db.nextIds.cashShift++,
        status: 'OPEN',
        opened_by_id: staff.id,
        closed_by_id: null,
        opened_at: nowIso,
        closed_at: null,
        opening_float: openingFloat,
        expected_cash: 0,
        expected_card_pos: 0,
        online_sales_total: 0,
        actual_cash_counted: null,
        actual_card_pos_counted: null,
        cash_discrepancy: null,
        card_pos_discrepancy: null,
        closing_notes: '',
        created_at: nowIso,
        updated_at: nowIso,
      }
      db.cashShifts.unshift(row)
      recordMockAuditLog(db, {
        actor: staff,
        action: 'SHIFT_OPENED',
        targetType: 'CashShift',
        targetId: row.id,
        summary: `باز کردن شیفت صندوق با تنخواه ${openingFloat} تومان`,
        changes: { opening_float: openingFloat },
      })
      writeMockDb(db)
      return toCashShiftAdmin(db, row)
    },

    async getCurrent(): Promise<CurrentCashShiftResponse> {
      await delayMock(60)
      const { db } = requireStaffSession('CASHIER')
      const shift = db.cashShifts.find(row => row.status === 'OPEN')
      if (!shift) return { active_shift: null }
      const opener = db.customers.find(c => c.id === shift.opened_by_id)
      const totals = shiftSalesTotals(db, shift.opened_at, new Date().toISOString())
      return {
        active_shift: {
          id: shift.id,
          status: shift.status,
          opened_by_phone: opener?.phone ?? '',
          opened_by_name: opener?.full_name ?? '',
          opened_at: shift.opened_at,
          opening_float: shift.opening_float,
          running_cash_sales: totals.cash,
          running_expected_cash: shift.opening_float + totals.cash,
          running_card_pos_sales: totals.card_pos,
          running_online_sales: totals.online,
          paid_orders_count: totals.paid_orders_count,
        },
      }
    },

    async close(payload: ShiftClosePayload): Promise<CashShiftAdmin> {
      await delayMock(80)
      const { db, staff } = requireStaffSession('CASHIER')
      if (
        !Number.isInteger(payload.actual_cash_counted) ||
        payload.actual_cash_counted < 0 ||
        !Number.isInteger(payload.actual_card_pos_counted) ||
        payload.actual_card_pos_counted < 0
      ) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'مبلغ شمارش‌شده نامعتبر است.', {
          actual_cash_counted: 'باید عددی بزرگ‌تر یا مساوی صفر باشد.',
          actual_card_pos_counted: 'باید عددی بزرگ‌تر یا مساوی صفر باشد.',
        })
      }
      const shift = db.cashShifts.find(row => row.status === 'OPEN')
      if (!shift) {
        throw new MockApiError(409, 'NO_OPEN_SHIFT', 'هیچ شیفت بازی برای بستن وجود ندارد.')
      }
      const closedAt = new Date().toISOString()
      const totals = shiftSalesTotals(db, shift.opened_at, closedAt)
      const expectedCash = shift.opening_float + totals.cash
      shift.status = 'CLOSED'
      shift.closed_by_id = staff.id
      shift.closed_at = closedAt
      shift.expected_cash = expectedCash
      shift.expected_card_pos = totals.card_pos
      shift.online_sales_total = totals.online
      shift.actual_cash_counted = payload.actual_cash_counted
      shift.actual_card_pos_counted = payload.actual_card_pos_counted
      shift.cash_discrepancy = payload.actual_cash_counted - expectedCash
      shift.card_pos_discrepancy = payload.actual_card_pos_counted - totals.card_pos
      shift.closing_notes = (payload.closing_notes ?? '').trim()
      shift.updated_at = closedAt
      recordMockAuditLog(db, {
        actor: staff,
        action: 'SHIFT_CLOSED',
        targetType: 'CashShift',
        targetId: shift.id,
        summary: `بستن شیفت صندوق #${shift.id}`,
        changes: {
          expected_cash: expectedCash,
          actual_cash_counted: payload.actual_cash_counted,
          cash_discrepancy: shift.cash_discrepancy,
          expected_card_pos: totals.card_pos,
          actual_card_pos_counted: payload.actual_card_pos_counted,
          card_pos_discrepancy: shift.card_pos_discrepancy,
        },
      })
      writeMockDb(db)
      return toCashShiftAdmin(db, shift)
    },

    async list(params: CashShiftListParams = {}): Promise<PaginatedResponse<CashShiftAdmin>> {
      await delayMock(70)
      const { db } = requireStaffSession('MANAGER')
      if (params.status && params.status !== 'OPEN' && params.status !== 'CLOSED') {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'وضعیت شیفت نامعتبر است.', {
          status: params.status,
        })
      }
      const rows = db.cashShifts
        .filter(row => {
          if (params.status && row.status !== params.status) return false
          const openedDay = row.opened_at.slice(0, 10)
          if (params.date_from && openedDay < params.date_from) return false
          if (params.date_to && openedDay > params.date_to) return false
          return true
        })
        .sort((a, b) => b.opened_at.localeCompare(a.opened_at) || b.id - a.id)
      const page = paginateSlice(rows, params.limit ?? 20, params.offset ?? 0)
      return { ...page, results: page.results.map(row => toCashShiftAdmin(db, row)) }
    },

    async get(id: number): Promise<CashShiftAdmin> {
      await delayMock(50)
      const { db } = requireStaffSession('MANAGER')
      const row = db.cashShifts.find(item => item.id === id)
      if (!row) {
        throw new MockApiError(404, 'SHIFT_NOT_FOUND', 'شیفت یافت نشد.')
      }
      return toCashShiftAdmin(db, row)
    },
  },

  rewards: {
    async listTemplates(params: {
      is_active?: boolean
      search?: string
      limit?: number
      offset?: number
    } = {}): Promise<PaginatedResponse<RewardTemplateAdmin>> {
      await delayMock(60)
      const { db } = requireStaffSession()
      const rows = db.rewardTemplates
        .filter(t => {
          if (t.deleted_at) return false
          if (params.is_active !== undefined && t.is_active !== params.is_active) return false
          if (params.search?.trim()) {
            const q = params.search.trim().toLowerCase()
            if (!t.title.toLowerCase().includes(q)) return false
          }
          return true
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
        .map(t => toRewardTemplateAdmin(db, t))
      return paginateSlice(rows, params.limit ?? 20, params.offset ?? 0)
    },

    async createTemplate(payload: RewardTemplateWritePayload): Promise<RewardTemplateAdmin> {
      await delayMock(80)
      const { db } = requireStaffSession()
      const title = payload.title.trim()
      if (!title) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'عنوان قالب جایزه الزامی است.', {
          title: 'عنوان الزامی است.',
        })
      }
      const rewardType = payload.reward_type
      const discountType =
        rewardType === 'PERCENTAGE_DISCOUNT'
          ? 'PERCENTAGE'
          : rewardType === 'FIXED_DISCOUNT'
            ? 'FIXED'
            : payload.discount_type ?? 'FIXED'
      const discountValue = payload.discount_value ?? 0
      if (
        (rewardType === 'PERCENTAGE_DISCOUNT' ||
          rewardType === 'FIXED_DISCOUNT' ||
          rewardType === 'PRODUCT_DISCOUNT') &&
        discountValue <= 0
      ) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'مقدار تخفیف باید بزرگ‌تر از صفر باشد.', {
          discount_value: 'مقدار تخفیف نامعتبر است.',
        })
      }
      if (
        (rewardType === 'PERCENTAGE_DISCOUNT' ||
          (rewardType === 'PRODUCT_DISCOUNT' && discountType === 'PERCENTAGE')) &&
        discountValue > 100
      ) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'درصد تخفیف نمی‌تواند بیشتر از ۱۰۰ باشد.', {
          discount_value: 'درصد باید بین ۱ تا ۱۰۰ باشد.',
        })
      }
      if (
        (rewardType === 'PRODUCT_DISCOUNT' || rewardType === 'FREE_PRODUCT') &&
        !payload.target_product
      ) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'انتخاب محصول هدف الزامی است.', {
          target_product: 'محصول هدف الزامی است.',
        })
      }

      const nowIso = new Date().toISOString()
      const row: MockRewardTemplateRow = {
        id: db.nextIds.rewardTemplate++,
        title,
        description: (payload.description ?? '').trim(),
        reward_type: rewardType,
        discount_type: discountType,
        discount_value: rewardType === 'FREE_DELIVERY' || rewardType === 'FREE_PRODUCT' ? 0 : discountValue,
        max_discount_amount: payload.max_discount_amount ?? null,
        target_product_id:
          rewardType === 'PRODUCT_DISCOUNT' || rewardType === 'FREE_PRODUCT'
            ? (payload.target_product ?? null)
            : null,
        free_quantity: Math.max(1, payload.free_quantity ?? 1),
        min_order_amount: Math.max(0, payload.min_order_amount ?? 0),
        default_duration_days: Math.max(1, payload.default_duration_days ?? 30),
        default_max_uses: payload.default_max_uses === undefined ? 1 : payload.default_max_uses,
        is_active: payload.is_active ?? true,
        deleted_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      }
      db.rewardTemplates.unshift(row)
      writeMockDb(db)
      return toRewardTemplateAdmin(db, row)
    },

    async updateTemplate(
      templateId: number,
      payload: Partial<RewardTemplateWritePayload>
    ): Promise<RewardTemplateAdmin> {
      await delayMock(80)
      const { db } = requireStaffSession()
      const row = db.rewardTemplates.find(t => t.id === templateId && !t.deleted_at)
      if (!row) {
        throw new MockApiError(404, 'REWARD_TEMPLATE_NOT_FOUND', 'قالب جایزه یافت نشد.')
      }
      if (payload.title !== undefined) row.title = payload.title.trim()
      if (payload.description !== undefined) row.description = payload.description.trim()
      if (payload.reward_type !== undefined) row.reward_type = payload.reward_type
      if (payload.discount_type !== undefined) row.discount_type = payload.discount_type
      if (payload.discount_value !== undefined) row.discount_value = payload.discount_value
      if (payload.max_discount_amount !== undefined) {
        row.max_discount_amount = payload.max_discount_amount
      }
      if (payload.target_product !== undefined) row.target_product_id = payload.target_product
      if (payload.free_quantity !== undefined) row.free_quantity = Math.max(1, payload.free_quantity)
      if (payload.min_order_amount !== undefined) {
        row.min_order_amount = Math.max(0, payload.min_order_amount)
      }
      if (payload.default_duration_days !== undefined) {
        row.default_duration_days = Math.max(1, payload.default_duration_days)
      }
      if (payload.default_max_uses !== undefined) row.default_max_uses = payload.default_max_uses
      if (payload.is_active !== undefined) row.is_active = payload.is_active
      row.updated_at = new Date().toISOString()
      writeMockDb(db)
      return toRewardTemplateAdmin(db, row)
    },

    async deleteTemplate(templateId: number): Promise<void> {
      await delayMock(60)
      const { db } = requireStaffSession()
      const row = db.rewardTemplates.find(t => t.id === templateId && !t.deleted_at)
      if (!row) {
        throw new MockApiError(404, 'REWARD_TEMPLATE_NOT_FOUND', 'قالب جایزه یافت نشد.')
      }
      row.deleted_at = new Date().toISOString()
      writeMockDb(db)
    },

    async assignReward(payload: RewardAssignPayload): Promise<RewardAssignResponse> {
      await delayMock(100)
      const { db, staff } = requireStaffSession()
      const template = db.rewardTemplates.find(t => t.id === payload.template_id && !t.deleted_at)
      if (!template) {
        throw new MockApiError(404, 'REWARD_TEMPLATE_NOT_FOUND', 'قالب جایزه یافت نشد.')
      }
      if (!template.is_active) {
        throw new MockApiError(422, 'REWARD_TEMPLATE_INACTIVE', 'این قالب جایزه غیرفعال است.')
      }
      const days = payload.duration_days ?? template.default_duration_days
      if (days < 1) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'مدت اعتبار جایزه باید حداقل یک روز باشد.')
      }
      const maxUses = payload.max_uses ?? template.default_max_uses
      if (maxUses !== null && maxUses < 1) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'حداکثر تعداد استفاده باید حداقل یک باشد.')
      }

      let targets: MockCustomerRecord[] = []
      if (payload.customer_ids && payload.customer_ids.length > 0) {
        const idSet = new Set(payload.customer_ids)
        targets = db.customers.filter(c => idSet.has(c.id))
      } else if (payload.filters) {
        targets = filterCustomersForCrm(db, payload.filters)
      } else {
        throw new MockApiError(
          422,
          'VALIDATION_ERROR',
          'برای اعطای جایزه، حداقل یک مشتری یا فیلتر انتخاب کنید.'
        )
      }

      if (targets.length === 0) {
        throw new MockApiError(422, 'REWARD_NO_CUSTOMERS', 'هیچ مشتری‌ای با این شرایط یافت نشد.')
      }

      const now = new Date()
      const nowIso = now.toISOString()
      const validUntilIso = new Date(now.getTime() + days * 86_400_000).toISOString()
      const validUntilDate = validUntilIso.slice(0, 10)

      for (const customer of targets) {
        db.customerRewards.unshift({
          id: db.nextIds.customerReward++,
          customer_id: customer.id,
          template_id: template.id,
          assigned_by_phone: staff.phone,
          valid_from: nowIso,
          valid_until: validUntilIso,
          max_uses: maxUses,
          uses_count: 0,
          is_active: true,
          created_at: nowIso,
          updated_at: nowIso,
        })
        createCustomerNotification(db, {
          customerId: customer.id,
          kind: 'PROMO',
          title: `جایزه ویژه: ${template.title}`,
          message: `جایزه «${template.title}» برای شما فعال شد. مهلت استفاده تا ${validUntilDate} است.`,
        })
      }

      writeMockDb(db)
      return {
        created_count: targets.length,
        valid_until: validUntilIso,
      }
    },

    async revokeCustomerReward(rewardId: number): Promise<CustomerRewardBackoffice> {
      await delayMock(60)
      const { db } = requireStaffSession()
      const row = db.customerRewards.find(r => r.id === rewardId)
      if (!row) {
        throw new MockApiError(404, 'REWARD_NOT_FOUND', 'جایزه یافت نشد.')
      }
      if (row.is_active) {
        row.is_active = false
        row.updated_at = new Date().toISOString()
        writeMockDb(db)
      }
      return toCustomerRewardBackoffice(db, row)
    },
  },

  staff: {
    async list(params: StaffListParams = {}): Promise<PaginatedResponse<StaffListRow>> {
      await delayMock(70)
      const { db } = requireStaffSession('MANAGER')
      const rows = db.customers
        .filter(c => c.is_staff)
        .sort((a, b) => b.date_joined.localeCompare(a.date_joined) || b.id - a.id)
        .map(toStaffListRow)
      return paginateSlice(rows, params.limit ?? 20, params.offset ?? 0)
    },

    async create(payload: StaffCreatePayload): Promise<StaffListRow> {
      await delayMock(110)
      const { db, staff } = requireStaffSession('MANAGER')
      let normalized: string
      try {
        normalized = normalizeIranPhone(payload.phone)
      } catch {
        throw new MockApiError(400, 'INVALID_PHONE', 'شماره موبایل معتبر نیست.')
      }
      if (!payload.password || payload.password.length < 8) {
        throw new MockApiError(400, 'WEAK_PASSWORD', 'رمز عبور باید حداقل ۸ کاراکتر باشد.')
      }

      const existing = db.customers.find(c => c.phone === normalized)
      if (existing?.is_staff) {
        throw new MockApiError(422, 'STAFF_ALREADY_EXISTS', 'این شماره قبلاً به عنوان کارمند ثبت شده است.')
      }
      if (existing && !payload.confirm_promotion) {
        throw new MockApiError(
          422,
          'STAFF_PROMOTION_REQUIRES_CONFIRMATION',
          'این شماره متعلق به یک مشتری است. برای ارتقا به کارمند، تأیید صریح لازم است.'
        )
      }

      const role = payload.staff_role ?? 'MANAGER'
      const promoted = Boolean(existing)
      let row: MockCustomerRecord
      if (existing) {
        row = existing
      } else {
        const nowIso = new Date().toISOString()
        row = {
          id: db.nextIds.customer++,
          phone: normalized,
          full_name: '',
          birth_date: null,
          subscription_code: null,
          subscription_issued_at: null,
          is_blocked: false,
          is_active: true,
          is_staff: false,
          is_superuser: false,
          date_joined: nowIso,
          created_at: nowIso,
        }
        db.customers.push(row)
      }

      const cleanedName = (payload.full_name ?? '').trim()
      row.full_name = cleanedName || row.full_name
      row.staff_role = role
      row.is_staff = true
      row.is_active = true
      row.is_blocked = false
      row.password = payload.password

      recordMockAuditLog(db, {
        actor: staff,
        action: 'STAFF_CREATED',
        targetType: 'Staff',
        targetId: row.id,
        summary: `${promoted ? 'ارتقای حساب مشتری' : 'ایجاد حساب کارمند'} ${row.phone}`,
        changes: { phone: normalized, staff_role: role, promoted },
      })
      writeMockDb(db)
      return toStaffListRow(row)
    },

    async update(staffId: number, payload: StaffUpdatePayload): Promise<StaffListRow> {
      await delayMock(90)
      const { db, staff } = requireStaffSession('MANAGER')
      const row = db.customers.find(c => c.id === staffId && c.is_staff)
      if (!row) {
        throw new MockApiError(404, 'STAFF_NOT_FOUND', 'حساب کارمند یافت نشد.')
      }
      if (Object.keys(payload).length === 0) {
        throw new MockApiError(422, 'VALIDATION_ERROR', 'حداقل یک فیلد برای ویرایش لازم است.')
      }

      const changes: Record<string, unknown> = {}
      if (payload.full_name !== undefined && payload.full_name !== row.full_name) {
        changes.full_name = { old: row.full_name, new: payload.full_name }
      }
      if (payload.staff_role !== undefined && payload.staff_role !== row.staff_role) {
        changes.staff_role = { old: row.staff_role ?? null, new: payload.staff_role }
      }
      if (payload.is_active !== undefined && payload.is_active !== row.is_active) {
        changes.is_active = { old: row.is_active, new: payload.is_active }
      }
      if (payload.is_blocked !== undefined && payload.is_blocked !== row.is_blocked) {
        changes.is_blocked = { old: row.is_blocked, new: payload.is_blocked }
      }
      if (Object.keys(changes).length === 0) {
        return toStaffListRow(row)
      }

      const privileged = ['staff_role', 'is_active', 'is_blocked']
      if (row.id === staff.id && Object.keys(changes).some(k => privileged.includes(k))) {
        throw new MockApiError(
          403,
          'SELF_MODIFICATION_FORBIDDEN',
          'نمی‌توانید نقش یا وضعیت دسترسی حساب خودتان را تغییر دهید.'
        )
      }

      const nextRole = payload.staff_role ?? row.staff_role ?? 'MANAGER'
      const nextActive = payload.is_active ?? row.is_active
      const nextBlocked = payload.is_blocked ?? row.is_blocked
      const removingManager =
        effectiveStaffRole(row) === 'MANAGER' &&
        (nextRole !== 'MANAGER' || !nextActive || nextBlocked)
      if (removingManager) {
        const otherManagers = db.customers.filter(
          c =>
            c.is_staff &&
            c.id !== row.id &&
            effectiveStaffRole(c) === 'MANAGER' &&
            c.is_active &&
            !c.is_blocked
        )
        if (otherManagers.length === 0) {
          throw new MockApiError(
            422,
            'LAST_MANAGER_PROTECTED',
            'حداقل یک مدیر کل فعال باید در سیستم باقی بماند.'
          )
        }
      }

      if (payload.full_name !== undefined) row.full_name = payload.full_name
      if (payload.staff_role !== undefined) row.staff_role = payload.staff_role
      if (payload.is_active !== undefined) row.is_active = payload.is_active
      if (payload.is_blocked !== undefined) row.is_blocked = payload.is_blocked

      recordMockAuditLog(db, {
        actor: staff,
        action: 'STAFF_UPDATED',
        targetType: 'Staff',
        targetId: row.id,
        summary: `ویرایش حساب کارمند ${row.phone}`,
        changes,
      })
      writeMockDb(db)
      return toStaffListRow(row)
    },

    async resetPassword(staffId: number, payload: StaffPasswordResetPayload): Promise<void> {
      await delayMock(90)
      const { db, staff } = requireStaffSession('MANAGER')
      const row = db.customers.find(c => c.id === staffId && c.is_staff)
      if (!row) {
        throw new MockApiError(404, 'STAFF_NOT_FOUND', 'حساب کارمند یافت نشد.')
      }
      if (!payload.new_password || payload.new_password.length < 8) {
        throw new MockApiError(400, 'WEAK_PASSWORD', 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.')
      }
      row.password = payload.new_password
      recordMockAuditLog(db, {
        actor: staff,
        action: 'STAFF_PASSWORD_RESET',
        targetType: 'Staff',
        targetId: row.id,
        summary: `بازنشانی رمز عبور ${row.phone}`,
      })
      writeMockDb(db)
    },
  },

  auditLogs: {
    async list(params: AuditLogListParams = {}): Promise<PaginatedResponse<AuditLogEntry>> {
      await delayMock(70)
      const { db } = requireStaffSession('MANAGER')
      let rows = [...db.auditLogs]
      if (params.action) rows = rows.filter(r => r.action === params.action)
      if (params.target_type) rows = rows.filter(r => r.target_type === params.target_type)
      if (params.target_id) rows = rows.filter(r => r.target_id === params.target_id)
      if (params.actor_id !== undefined) {
        rows = rows.filter(r => r.actor_id === params.actor_id)
      }
      if (params.date_from) {
        const fromDay = params.date_from.slice(0, 10)
        rows = rows.filter(r => r.created_at.slice(0, 10) >= fromDay)
      }
      if (params.date_to) {
        const toDay = params.date_to.slice(0, 10)
        rows = rows.filter(r => r.created_at.slice(0, 10) <= toDay)
      }
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
      return paginateSlice(rows, params.limit ?? 20, params.offset ?? 0)
    },
  },
}
