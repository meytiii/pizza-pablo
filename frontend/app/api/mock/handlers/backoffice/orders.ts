import type { ApiRequestOptions } from '~/api/client'
import type {
  OrderReceipt,
  PosOrderCreatePayload,
  RecordRefundPayload,
} from '~/types'
import {
  allocateDailyNumber,
  allocateId,
  getMockDb,
  requireCurrentStaff,
  saveMockDb,
  toLiveOrderBackoffice,
  toOrderDetailBackoffice,
  toOrderListBackoffice,
} from '../../db'
import type { MockDatabase, MockOrderRecord } from '../../seed'
import {
  apiBadRequest,
  apiNotFound,
  cloneValue,
  normalizeDigits,
  paginateList,
  todayDateString,
} from '../../helpers'
import { emitMockOrderEvent } from '../../stream'
import { buildOrderItemsFromPayload } from '../storefront/orders'
import { appendAuditLog } from './auth'

export function filterBackofficeOrders(
  db: MockDatabase,
  query: Record<string, unknown> = {}
): MockOrderRecord[] {
  let list = [...db.orders].sort((a, b) => b.id - a.id)
  if (query.status) {
    list = list.filter(o => o.status === String(query.status))
  }
  if (query.payment_status) {
    list = list.filter(o => o.payment_status === String(query.payment_status))
  }
  if (query.delivery_type) {
    list = list.filter(o => o.delivery_type === String(query.delivery_type))
  }
  if (query.payment_method) {
    list = list.filter(o => o.payment_method === String(query.payment_method))
  }
  if (query.customer_id) {
    list = list.filter(o => o.customer_id === Number(query.customer_id))
  }
  if (query.cancellation_requested !== undefined && query.cancellation_requested !== '') {
    const req = String(query.cancellation_requested) === 'true' || query.cancellation_requested === true
    list = list.filter(o => o.cancellation_requested === req)
  }
  if (query.is_printed !== undefined && query.is_printed !== '') {
    const printed = String(query.is_printed) === 'true' || query.is_printed === true
    list = list.filter(o => o.is_printed === printed)
  }
  if (query.date_from) {
    list = list.filter(o => o.created_at.slice(0, 10) >= String(query.date_from))
  }
  if (query.date_to) {
    list = list.filter(o => o.created_at.slice(0, 10) <= String(query.date_to))
  }
  if (query.search) {
    const q = normalizeDigits(String(query.search)).trim().toLowerCase()
    list = list.filter(
      o =>
        String(o.id).includes(q) ||
        String(o.daily_number ?? '').includes(q) ||
        o.customer_phone.includes(q) ||
        o.guest_phone.includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.guest_name.toLowerCase().includes(q)
    )
  }
  return list
}

function pushCustomerNotification(
  db: MockDatabase,
  order: MockOrderRecord,
  kind: 'ORDER_READY' | 'ORDER_PREP_TIME_CHANGED' | 'ORDER_CANCELED' | 'ORDER_REFUNDED',
  title: string,
  message: string
): void {
  if (!order.customer_id) return
  const customer = db.customers.find(c => c.profile.id === order.customer_id)
  if (!customer) return
  const nowIso = new Date().toISOString()
  const notif = {
    id: allocateId(db),
    kind,
    title,
    message,
    order_id: order.id,
    is_read: false,
    read_at: null,
    created_at: nowIso,
  }
  customer.notifications.unshift(notif)
  emitMockOrderEvent({
    event_type: 'notification.created',
    order_id: order.id,
    notification_id: notif.id,
    kind: notif.kind,
    title: notif.title,
    message: notif.message,
    is_read: false,
    created_at: notif.created_at,
    timestamp: nowIso,
  })
}

export async function handleBackofficeOrders(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const staff = requireCurrentStaff(db)
  const query = options.query ?? {}

  if (subpath === '/live/' && method === 'GET') {
    const live = db.orders
      .filter(o => o.status === 'PROCESSING' || o.status === 'READY')
      .sort((a, b) => a.id - b.id)
      .map(o => toLiveOrderBackoffice(db, o))
    return live
  }

  if (subpath === '/' && method === 'GET') {
    const filtered = filterBackofficeOrders(db, query).map(toOrderListBackoffice)
    return paginateList(filtered, query)
  }

  if (subpath === '/pos/' && method === 'POST') {
    const body = (options.body ?? {}) as PosOrderCreatePayload
    const { items, subtotal, maxPrepMinutes } = buildOrderItemsFromPayload(db, body.items)

    const phone = body.customer_phone
      ? normalizeDigits(body.customer_phone).replace(/\D/g, '')
      : ''
    const customer = phone
      ? db.customers.find(c => c.profile.phone === phone) ?? null
      : null

    let deliveryFee = 0
    if (body.delivery_type === 'DELIVERY') {
      deliveryFee = body.is_out_of_zone
        ? db.restaurantSettings.out_zone_delivery_fee
        : db.restaurantSettings.in_zone_delivery_fee
    }
    const packagingFee =
      body.delivery_type === 'DINE_IN' ? 0 : db.restaurantSettings.packaging_fee

    let promoCodeSnapshot = ''
    let discountAmount = 0
    if (body.promo_code) {
      const promo = db.promoCodes.find(
        p => p.code.toUpperCase() === body.promo_code?.trim().toUpperCase() && p.is_active
      )
      if (promo) {
        promoCodeSnapshot = promo.code
        discountAmount =
          promo.discount_type === 'PERCENTAGE'
            ? Math.floor((subtotal * promo.discount_value) / 100)
            : promo.discount_value
        if (promo.max_discount_amount !== null) {
          discountAmount = Math.min(discountAmount, promo.max_discount_amount)
        }
        discountAmount = Math.min(discountAmount, subtotal)
        promo.usage_count += 1
      }
    }

    const totalAmount = Math.max(0, subtotal - discountAmount + deliveryFee + packagingFee)
    const now = new Date()
    const nowIso = now.toISOString()
    const prepMinutes = maxPrepMinutes + db.restaurantSettings.prep_time_buffer_minutes
    const orderId = allocateId(db)
    const dailyNumber = allocateDailyNumber(db)

    const order: MockOrderRecord = {
      id: orderId,
      daily_number: dailyNumber,
      daily_number_date: todayDateString(),
      status: 'PROCESSING',
      payment_status: 'PAID',
      delivery_type: body.delivery_type,
      payment_method: body.payment_method,
      delivery_address_snapshot: body.delivery_address_text?.trim() ?? '',
      delivery_recipient_name:
        body.guest_name?.trim() || customer?.profile.full_name || 'مشتری حضوری',
      delivery_recipient_phone:
        body.guest_phone?.trim() || customer?.profile.phone || '',
      customer_id: customer?.profile.id ?? null,
      customer_phone: customer?.profile.phone ?? '',
      customer_name: customer?.profile.full_name ?? '',
      guest_name: body.guest_name?.trim() ?? (customer ? '' : 'مشتری حضوری'),
      guest_phone: body.guest_phone?.trim() ?? '',
      created_by_staff_phone: staff.row.phone,
      subtotal,
      delivery_fee: deliveryFee,
      packaging_fee: packagingFee,
      promo_code_snapshot: promoCodeSnapshot,
      discount_amount: discountAmount,
      reward_title_snapshot: '',
      reward_discount_amount: 0,
      total_amount: totalAmount,
      prep_time_minutes: prepMinutes,
      expected_ready_at: new Date(now.getTime() + prepMinutes * 60 * 1000).toISOString(),
      paid_at: nowIso,
      is_printed: false,
      printed_at: null,
      notes_to_kitchen: body.notes_to_kitchen?.trim() ?? '',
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
      items,
    }

    db.orders.unshift(order)
    appendAuditLog(
      db,
      staff,
      'POS_ORDER_CREATED',
      'order',
      order.id,
      `سفارش صندوق #${dailyNumber} ثبت شد`
    )
    saveMockDb()

    emitMockOrderEvent({
      event_type: 'order.created_or_paid',
      order_id: order.id,
      daily_number: order.daily_number,
      status: order.status,
      payment_status: order.payment_status,
      expected_ready_at: order.expected_ready_at,
      timestamp: nowIso,
    })

    return toOrderDetailBackoffice(db, order)
  }

  const paymentsMatch = subpath.match(/^\/(\d+)\/payments\/$/)
  if (paymentsMatch && method === 'GET') {
    const orderId = Number(paymentsMatch[1])
    const rows = db.payments.filter(p => p.order_id === orderId)
    return paginateList(rows, query)
  }

  const receiptMatch = subpath.match(/^\/(\d+)\/receipt\/$/)
  if (receiptMatch && method === 'GET') {
    const orderId = Number(receiptMatch[1])
    const order = db.orders.find(o => o.id === orderId)
    if (!order) apiNotFound('سفارش یافت نشد.')
    const customer = order.customer_id
      ? db.customers.find(c => c.profile.id === order.customer_id)
      : null
    const receipt: OrderReceipt = {
      order_id: order.id,
      daily_number: order.daily_number,
      delivery_type: order.delivery_type,
      payment_method: order.payment_method,
      customer_phone: order.customer_phone || order.guest_phone,
      customer_name: order.customer_name || order.guest_name || 'مشتری حضوری',
      customer_subscription_code: customer?.profile.subscription_code ?? null,
      paid_at: order.paid_at,
      kitchen_ticket: {
        daily_number: order.daily_number,
        order_id: order.id,
        delivery_type: order.delivery_type,
        paid_at: order.paid_at,
        notes_to_kitchen: order.notes_to_kitchen,
        items: order.items.map(item => ({
          name: item.product_name_snapshot,
          quantity: item.quantity,
          is_reward_item: item.is_reward_item,
          addons: item.addons.map(a => ({
            addon_name: a.addon_name_snapshot,
            quantity: a.quantity,
          })),
        })),
      },
      customer_receipt: {
        daily_number: order.daily_number,
        order_id: order.id,
        delivery_type: order.delivery_type,
        payment_method: order.payment_method,
        customer_phone: order.customer_phone || order.guest_phone,
        customer_subscription_code: customer?.profile.subscription_code ?? null,
        delivery_address_snapshot: order.delivery_address_snapshot,
        items: order.items.map(item => ({
          name: item.product_name_snapshot,
          quantity: item.quantity,
          unit_price: item.unit_price_snapshot,
          addons_total: item.addons_total,
          line_total: item.line_total,
          is_reward_item: item.is_reward_item,
          addons: item.addons.map(a => ({
            addon_name: a.addon_name_snapshot,
            quantity: a.quantity,
            unit_price: a.unit_price_snapshot,
            line_total: a.line_total,
          })),
        })),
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
    return cloneValue(receipt)
  }

  const printedMatch = subpath.match(/^\/(\d+)\/mark-printed\/$/)
  if (printedMatch && method === 'POST') {
    const order = db.orders.find(o => o.id === Number(printedMatch[1]))
    if (!order) apiNotFound('سفارش یافت نشد.')
    order.is_printed = true
    order.printed_at = new Date().toISOString()
    saveMockDb()
    return toOrderDetailBackoffice(db, order)
  }

  const readyMatch = subpath.match(/^\/(\d+)\/mark-ready\/$/)
  if (readyMatch && method === 'POST') {
    const order = db.orders.find(o => o.id === Number(readyMatch[1]))
    if (!order) apiNotFound('سفارش یافت نشد.')
    order.status = 'READY'
    const nowIso = new Date().toISOString()
    pushCustomerNotification(
      db,
      order,
      'ORDER_READY',
      'سفارش شما آماده شد',
      `سفارش شماره ${order.id} آماده تحویل یا ارسال است.`
    )
    appendAuditLog(db, staff, 'ORDER_MARK_READY', 'order', order.id, `سفارش #${order.id} آماده شد`)
    saveMockDb()
    emitMockOrderEvent({
      event_type: 'order.status_changed',
      order_id: order.id,
      daily_number: order.daily_number,
      status: order.status,
      timestamp: nowIso,
    })
    return toOrderDetailBackoffice(db, order)
  }

  const completedMatch = subpath.match(/^\/(\d+)\/mark-completed\/$/)
  if (completedMatch && method === 'POST') {
    const order = db.orders.find(o => o.id === Number(completedMatch[1]))
    if (!order) apiNotFound('سفارش یافت نشد.')
    order.status = 'COMPLETED'
    const nowIso = new Date().toISOString()
    appendAuditLog(db, staff, 'ORDER_MARK_COMPLETED', 'order', order.id, `سفارش #${order.id} تکمیل شد`)
    saveMockDb()
    emitMockOrderEvent({
      event_type: 'order.status_changed',
      order_id: order.id,
      daily_number: order.daily_number,
      status: order.status,
      timestamp: nowIso,
    })
    return toOrderDetailBackoffice(db, order)
  }

  const prepMatch = subpath.match(/^\/(\d+)\/prep-time\/$/)
  if (prepMatch && method === 'PATCH') {
    const order = db.orders.find(o => o.id === Number(prepMatch[1]))
    if (!order) apiNotFound('سفارش یافت نشد.')
    const body = (options.body ?? {}) as { prep_time_minutes?: number }
    const minutes = Math.max(1, Number(body.prep_time_minutes ?? order.prep_time_minutes))
    order.prep_time_minutes = minutes
    const baseTime = order.paid_at ? new Date(order.paid_at) : new Date()
    order.expected_ready_at = new Date(baseTime.getTime() + minutes * 60 * 1000).toISOString()
    const nowIso = new Date().toISOString()
    pushCustomerNotification(
      db,
      order,
      'ORDER_PREP_TIME_CHANGED',
      'زمان آماده‌سازی سفارش به‌روزرسانی شد',
      `زمان تخمینی آماده‌سازی سفارش #${order.id} به ${minutes} دقیقه تغییر یافت.`
    )
    saveMockDb()
    emitMockOrderEvent({
      event_type: 'order.prep_time_updated',
      order_id: order.id,
      daily_number: order.daily_number,
      expected_ready_at: order.expected_ready_at,
      timestamp: nowIso,
    })
    return toOrderDetailBackoffice(db, order)
  }

  const cancelMatch = subpath.match(/^\/(\d+)\/cancel\/$/)
  if (cancelMatch && method === 'POST') {
    const order = db.orders.find(o => o.id === Number(cancelMatch[1]))
    if (!order) apiNotFound('سفارش یافت نشد.')
    const body = (options.body ?? {}) as { reason?: string }
    const nowIso = new Date().toISOString()
    order.status = 'CANCELED'
    order.canceled_at = nowIso
    order.canceled_by_id = staff.row.id
    order.cancellation_reason = body.reason?.trim() ?? ''
    if (order.payment_status === 'PAID') {
      order.payment_status = 'AWAITING_REFUND'
    }
    pushCustomerNotification(
      db,
      order,
      'ORDER_CANCELED',
      'سفارش لغو شد',
      `سفارش شماره ${order.id} لغو شد.`
    )
    appendAuditLog(db, staff, 'ORDER_CANCELED', 'order', order.id, `سفارش #${order.id} لغو شد`)
    saveMockDb()
    emitMockOrderEvent({
      event_type: 'order.status_changed',
      order_id: order.id,
      daily_number: order.daily_number,
      status: order.status,
      payment_status: order.payment_status,
      timestamp: nowIso,
    })
    return toOrderDetailBackoffice(db, order)
  }

  const rejectMatch = subpath.match(/^\/(\d+)\/reject-cancellation\/$/)
  if (rejectMatch && method === 'POST') {
    const order = db.orders.find(o => o.id === Number(rejectMatch[1]))
    if (!order) apiNotFound('سفارش یافت نشد.')
    const body = (options.body ?? {}) as { reason?: string }
    const nowIso = new Date().toISOString()
    order.cancellation_requested = false
    order.cancellation_rejected = true
    order.cancellation_rejection_reason = body.reason?.trim() ?? ''
    saveMockDb()
    emitMockOrderEvent({
      event_type: 'order.cancellation_rejected',
      order_id: order.id,
      daily_number: order.daily_number,
      cancellation_requested: false,
      timestamp: nowIso,
    })
    return toOrderDetailBackoffice(db, order)
  }

  const refundMatch = subpath.match(/^\/(\d+)\/refund\/$/)
  if (refundMatch && method === 'POST') {
    const order = db.orders.find(o => o.id === Number(refundMatch[1]))
    if (!order) apiNotFound('سفارش یافت نشد.')
    const body = (options.body ?? {}) as RecordRefundPayload
    if (!body.card_number?.trim() || !body.tracking_code?.trim()) {
      apiBadRequest('شماره کارت و کد پیگیری عودت الزامی است.')
    }
    const nowIso = new Date().toISOString()
    order.payment_status = 'REFUNDED'
    order.refund_card_number = body.card_number.trim()
    order.refund_tracking_code = body.tracking_code.trim()
    order.refunded_at = nowIso
    order.refunded_by_phone = staff.row.phone
    pushCustomerNotification(
      db,
      order,
      'ORDER_REFUNDED',
      'وجه سفارش عودت داده شد',
      `مبلغ سفارش شماره ${order.id} با کد پیگیری ${order.refund_tracking_code} بازگشت داده شد.`
    )
    appendAuditLog(db, staff, 'ORDER_REFUNDED', 'order', order.id, `عودت وجه سفارش #${order.id} ثبت شد`)
    saveMockDb()
    return toOrderDetailBackoffice(db, order)
  }

  const detailMatch = subpath.match(/^\/(\d+)\/$/)
  if (detailMatch && method === 'GET') {
    const order = db.orders.find(o => o.id === Number(detailMatch[1]))
    if (!order) apiNotFound('سفارش یافت نشد.')
    return toOrderDetailBackoffice(db, order)
  }

  apiNotFound()
}
