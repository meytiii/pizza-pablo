import type { ApiRequestOptions } from '~/api/client'
import type {
  CustomerRewardBackoffice,
  OrderCreateItemPayload,
  OrderCreatePayload,
  OrderItemAddOnSnapshot,
  OrderItemSnapshot,
  PaymentBackoffice,
  PaymentPublic,
  PreviewRewardPayload,
  PreviewRewardResponse,
  ReorderItem,
  ValidatePromoPayload,
  ValidatePromoResponse,
} from '~/types'
import {
  allocateDailyNumber,
  allocateId,
  getMockDb,
  requireCurrentCustomer,
  saveMockDb,
  toOrderRead,
} from '../../db'
import type { MockDatabase, MockOrderRecord } from '../../seed'
import {
  apiBadRequest,
  apiNotFound,
  cloneValue,
  paginateList,
  todayDateString,
} from '../../helpers'
import { emitMockOrderEvent } from '../../stream'

function calculatePromoDiscount(
  db: MockDatabase,
  codeRaw: string,
  subtotal: number
): ValidatePromoResponse {
  const code = codeRaw.trim().toUpperCase()
  const promo = db.promoCodes.find(p => p.code.toUpperCase() === code)
  if (!promo || !promo.is_active) {
    apiBadRequest('کد تخفیف وارد شده معتبر نیست.')
  }
  if (subtotal < promo.min_order_amount) {
    apiBadRequest(`حداقل مبلغ سفارش برای این کد ${promo.min_order_amount.toLocaleString('fa-IR')} تومان است.`)
  }
  let discountAmount =
    promo.discount_type === 'PERCENTAGE'
      ? Math.floor((subtotal * promo.discount_value) / 100)
      : promo.discount_value
  if (promo.max_discount_amount !== null) {
    discountAmount = Math.min(discountAmount, promo.max_discount_amount)
  }
  discountAmount = Math.min(discountAmount, subtotal)
  return {
    code: promo.code,
    discount_type: promo.discount_type,
    discount_value: promo.discount_value,
    discount_amount: discountAmount,
    subtotal,
    discounted_subtotal: Math.max(0, subtotal - discountAmount),
  }
}

export function buildOrderItemsFromPayload(
  db: MockDatabase,
  itemsPayload: OrderCreateItemPayload[]
): { items: OrderItemSnapshot[]; subtotal: number; maxPrepMinutes: number } {
  if (!Array.isArray(itemsPayload) || itemsPayload.length === 0) {
    apiBadRequest('سبد خرید نمی‌تواند خالی باشد.')
  }
  const items: OrderItemSnapshot[] = []
  let subtotal = 0
  let maxPrepMinutes = 0

  for (const row of itemsPayload) {
    const product = db.products.find(p => p.id === row.product_id)
    if (!product || product.status === 'HIDDEN') {
      apiBadRequest('یکی از محصولات انتخاب‌شده در منو یافت نشد.')
    }
    if (product.status === 'OUT_OF_STOCK') {
      apiBadRequest(`محصول «${product.name}» در حال حاضر ناموجود است.`)
    }
    const quantity = Math.max(1, Number(row.quantity) || 1)
    const addons: OrderItemAddOnSnapshot[] = []
    let addonsPerUnit = 0

    for (const addonInput of row.addons ?? []) {
      const addon = db.addons.find(a => a.id === addonInput.addon_id)
      if (!addon) continue
      const addonQty = Math.max(1, Number(addonInput.quantity) || 1)
      const addonLineTotal = addon.price * addonQty
      addonsPerUnit += addonLineTotal
      addons.push({
        addon_id: addon.id,
        addon_name_snapshot: addon.name,
        unit_price_snapshot: addon.price,
        quantity: addonQty,
        line_total: addonLineTotal,
      })
    }

    const addonsTotal = addonsPerUnit * quantity
    const lineTotal = product.price * quantity + addonsTotal
    subtotal += lineTotal
    maxPrepMinutes = Math.max(maxPrepMinutes, product.prep_time_minutes)

    items.push({
      id: allocateId(db),
      product_name_snapshot: product.name,
      unit_price_snapshot: product.price,
      quantity,
      addons_total: addonsTotal,
      line_total: lineTotal,
      is_reward_item: false,
      addons,
    })
  }

  return { items, subtotal, maxPrepMinutes }
}

function evaluateReward(
  db: MockDatabase,
  reward: CustomerRewardBackoffice,
  subtotal: number,
  deliveryFee: number
): {
  rewardDiscount: number
  deliveryDiscount: number
  freeItem: PreviewRewardResponse['free_item']
} {
  if (!reward.is_active || !reward.is_usable || reward.state !== 'AVAILABLE') {
    apiBadRequest('این جایزه در حال حاضر قابل استفاده نیست.')
  }
  if (subtotal < reward.min_order_amount) {
    apiBadRequest(`حداقل مبلغ سفارش برای استفاده از این جایزه ${reward.min_order_amount.toLocaleString('fa-IR')} تومان است.`)
  }
  const template = db.rewardTemplates.find(t => t.id === reward.template_id)

  if (reward.reward_type === 'FREE_DELIVERY') {
    return {
      rewardDiscount: 0,
      deliveryDiscount: deliveryFee,
      freeItem: null,
    }
  }

  if (reward.reward_type === 'PERCENTAGE_DISCOUNT') {
    let amount = Math.floor((subtotal * reward.discount_value) / 100)
    if (template?.max_discount_amount) {
      amount = Math.min(amount, template.max_discount_amount)
    }
    return {
      rewardDiscount: Math.min(amount, subtotal),
      deliveryDiscount: 0,
      freeItem: null,
    }
  }

  if (reward.reward_type === 'FIXED_DISCOUNT') {
    return {
      rewardDiscount: Math.min(reward.discount_value, subtotal),
      deliveryDiscount: 0,
      freeItem: null,
    }
  }

  if (reward.reward_type === 'PRODUCT_DISCOUNT') {
    return {
      rewardDiscount: Math.min(reward.discount_value, subtotal),
      deliveryDiscount: 0,
      freeItem: null,
    }
  }

  const targetProduct = reward.target_product_id
    ? db.products.find(p => p.id === reward.target_product_id)
    : null
  return {
    rewardDiscount: 0,
    deliveryDiscount: 0,
    freeItem: targetProduct
      ? {
          product_id: targetProduct.id,
          name: targetProduct.name,
          quantity: reward.free_quantity,
          unit_price: targetProduct.price,
          line_total: targetProduct.price * reward.free_quantity,
        }
      : null,
  }
}

function toPaymentPublic(payment: PaymentBackoffice): PaymentPublic {
  return {
    id: payment.id,
    order_id: payment.order_id,
    amount: payment.amount,
    status: payment.status,
    ref_id: payment.ref_id,
    verified_at: payment.verified_at,
    created_at: payment.created_at,
  }
}

export async function handleStorefrontOrders(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const customer = requireCurrentCustomer(db)

  if (subpath === '/' && method === 'GET') {
    const mine = db.orders
      .filter(o => o.customer_id === customer.profile.id)
      .sort((a, b) => b.id - a.id)
      .map(toOrderRead)
    return paginateList(mine, options.query)
  }

  if (subpath === '/validate-promo/' && method === 'POST') {
    const body = (options.body ?? {}) as ValidatePromoPayload
    return calculatePromoDiscount(db, String(body.code ?? ''), Number(body.subtotal ?? 0))
  }

  if (subpath === '/preview-reward/' && method === 'POST') {
    const body = (options.body ?? {}) as PreviewRewardPayload
    const { subtotal } = buildOrderItemsFromPayload(db, body.items)
    const reward = db.customerRewards.find(
      r => r.id === body.customer_reward_id && r.customer_id === customer.profile.id
    )
    if (!reward) apiNotFound('جایزه انتخاب‌شده یافت نشد.')

    let promoDiscount = 0
    if (body.promo_code) {
      promoDiscount = calculatePromoDiscount(db, body.promo_code, subtotal).discount_amount
    }

    const address = body.address_id
      ? customer.addresses.find(a => a.id === body.address_id)
      : undefined
    const baseDeliveryFee =
      body.delivery_type === 'DELIVERY'
        ? address?.is_out_of_zone
          ? db.restaurantSettings.out_zone_delivery_fee
          : db.restaurantSettings.in_zone_delivery_fee
        : 0
    const packagingFee =
      body.delivery_type === 'DINE_IN' ? 0 : db.restaurantSettings.packaging_fee

    const { rewardDiscount, deliveryDiscount, freeItem } = evaluateReward(
      db,
      reward,
      Math.max(0, subtotal - promoDiscount),
      baseDeliveryFee
    )
    const effectiveDeliveryFee = Math.max(0, baseDeliveryFee - deliveryDiscount)
    const totalAmount = Math.max(
      0,
      subtotal - promoDiscount - rewardDiscount + effectiveDeliveryFee + packagingFee
    )

    const response: PreviewRewardResponse = {
      customer_reward_id: reward.id,
      title: reward.template_title,
      reward_type: reward.reward_type,
      subtotal,
      promo_discount: promoDiscount,
      reward_discount: rewardDiscount,
      delivery_discount_amount: deliveryDiscount,
      delivery_fee: effectiveDeliveryFee,
      delivery_fee_estimated: body.delivery_type === 'DELIVERY' && !address,
      packaging_fee: packagingFee,
      total_amount: totalAmount,
      free_item: freeItem,
    }
    return response
  }

  if (subpath === '/' && method === 'POST') {
    if (db.restaurantSettings.is_temporarily_closed) {
      apiBadRequest('رستوران در حال حاضر به صورت موقت بسته است.')
    }
    const body = (options.body ?? {}) as OrderCreatePayload
    const { items, subtotal, maxPrepMinutes } = buildOrderItemsFromPayload(db, body.items)

    let addressSnapshot = ''
    let recipientName = customer.profile.full_name
    let recipientPhone = customer.profile.phone
    let baseDeliveryFee = 0

    if (body.delivery_type === 'DELIVERY') {
      const address = customer.addresses.find(a => a.id === body.address_id)
      if (!address) apiBadRequest('لطفاً یک آدرس معتبر برای ارسال انتخاب کنید.')
      if (subtotal < db.restaurantSettings.min_delivery_order_amount) {
        apiBadRequest(
          `حداقل مبلغ سفارش برای ارسال ${db.restaurantSettings.min_delivery_order_amount.toLocaleString('fa-IR')} تومان است.`
        )
      }
      addressSnapshot = address.address_text
      recipientName = address.recipient_name
      recipientPhone = address.recipient_phone
      baseDeliveryFee = address.is_out_of_zone
        ? db.restaurantSettings.out_zone_delivery_fee
        : db.restaurantSettings.in_zone_delivery_fee
    }

    const packagingFee =
      body.delivery_type === 'DINE_IN' ? 0 : db.restaurantSettings.packaging_fee

    let promoCodeSnapshot = ''
    let promoDiscount = 0
    if (body.promo_code) {
      const promoResult = calculatePromoDiscount(db, body.promo_code, subtotal)
      promoCodeSnapshot = promoResult.code
      promoDiscount = promoResult.discount_amount
    }

    let rewardTitleSnapshot = ''
    let rewardDiscountAmount = 0
    let deliveryFee = baseDeliveryFee

    if (body.customer_reward_id) {
      const reward = db.customerRewards.find(
        r => r.id === body.customer_reward_id && r.customer_id === customer.profile.id
      )
      if (!reward) apiNotFound('جایزه انتخاب‌شده یافت نشد.')
      const evaluated = evaluateReward(
        db,
        reward,
        Math.max(0, subtotal - promoDiscount),
        baseDeliveryFee
      )
      rewardTitleSnapshot = reward.template_title
      rewardDiscountAmount = evaluated.rewardDiscount
      deliveryFee = Math.max(0, baseDeliveryFee - evaluated.deliveryDiscount)
      if (evaluated.freeItem) {
        items.push({
          id: allocateId(db),
          product_name_snapshot: evaluated.freeItem.name,
          unit_price_snapshot: 0,
          quantity: evaluated.freeItem.quantity,
          addons_total: 0,
          line_total: 0,
          is_reward_item: true,
          addons: [],
        })
      }
      reward.uses_count += 1
      if (reward.max_uses !== null && reward.uses_count >= reward.max_uses) {
        reward.state = 'USED'
        reward.is_usable = false
      }
    }

    const totalAmount = Math.max(
      0,
      subtotal - promoDiscount - rewardDiscountAmount + deliveryFee + packagingFee
    )
    const now = new Date()
    const expires = new Date(now.getTime() + 15 * 60 * 1000)
    const orderId = allocateId(db)

    const order: MockOrderRecord = {
      id: orderId,
      daily_number: null,
      daily_number_date: null,
      status: 'PENDING_PAYMENT',
      payment_status: 'UNPAID',
      delivery_type: body.delivery_type,
      payment_method: 'ONLINE',
      delivery_address_snapshot: addressSnapshot,
      delivery_recipient_name: recipientName,
      delivery_recipient_phone: recipientPhone,
      customer_id: customer.profile.id,
      customer_phone: customer.profile.phone,
      customer_name: customer.profile.full_name,
      guest_name: '',
      guest_phone: '',
      created_by_staff_phone: null,
      subtotal,
      delivery_fee: deliveryFee,
      packaging_fee: packagingFee,
      promo_code_snapshot: promoCodeSnapshot,
      discount_amount: promoDiscount,
      reward_title_snapshot: rewardTitleSnapshot,
      reward_discount_amount: rewardDiscountAmount,
      total_amount: totalAmount,
      prep_time_minutes: maxPrepMinutes + db.restaurantSettings.prep_time_buffer_minutes,
      expected_ready_at: null,
      paid_at: null,
      is_printed: false,
      printed_at: null,
      notes_to_kitchen: body.notes_to_kitchen?.trim() ?? '',
      expires_at: expires.toISOString(),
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
      created_at: now.toISOString(),
      items,
    }

    db.orders.unshift(order)
    saveMockDb()
    return toOrderRead(order)
  }

  const streamMatch = subpath.match(/^\/(\d+)\/stream-token\/$/)
  if (streamMatch && method === 'POST') {
    const orderId = Number(streamMatch[1])
    const order = db.orders.find(
      o => o.id === orderId && o.customer_id === customer.profile.id
    )
    if (!order) apiNotFound('سفارش یافت نشد.')
    return { stream_token: `mock-stream-${orderId}`, expires_in: 300 }
  }

  const cancelReqMatch = subpath.match(/^\/(\d+)\/request-cancellation\/$/)
  if (cancelReqMatch && method === 'POST') {
    const orderId = Number(cancelReqMatch[1])
    const order = db.orders.find(
      o => o.id === orderId && o.customer_id === customer.profile.id
    )
    if (!order) apiNotFound('سفارش یافت نشد.')
    if (order.payment_status !== 'PAID' || (order.status !== 'PROCESSING' && order.status !== 'READY')) {
      apiBadRequest('امکان ثبت درخواست لغو برای این سفارش وجود ندارد.')
    }
    const body = (options.body ?? {}) as { reason?: string }
    order.cancellation_requested = true
    order.cancellation_request_reason = body.reason?.trim() ?? ''
    order.cancellation_requested_at = new Date().toISOString()
    saveMockDb()
    emitMockOrderEvent({
      event_type: 'order.cancellation_requested',
      order_id: order.id,
      daily_number: order.daily_number,
      status: order.status,
      cancellation_requested: true,
      timestamp: new Date().toISOString(),
    })
    return toOrderRead(order)
  }

  const reorderMatch = subpath.match(/^\/(\d+)\/reorder\/$/)
  if (reorderMatch && method === 'POST') {
    const orderId = Number(reorderMatch[1])
    const order = db.orders.find(
      o => o.id === orderId && o.customer_id === customer.profile.id
    )
    if (!order) apiNotFound('سفارش یافت نشد.')
    const items: ReorderItem[] = []
    const warnings: string[] = []

    for (const snap of order.items) {
      if (snap.is_reward_item) continue
      const product = db.products.find(p => p.name === snap.product_name_snapshot)
      if (!product || product.status === 'HIDDEN') {
        warnings.push(`محصول «${snap.product_name_snapshot}» دیگر در منو موجود نیست.`)
        continue
      }
      if (product.status === 'OUT_OF_STOCK') {
        warnings.push(`محصول «${product.name}» در حال حاضر ناموجود است.`)
        continue
      }
      const addons = snap.addons
        .map(a => {
          const current = db.addons.find(x => x.id === a.addon_id && x.is_available)
          if (!current) return null
          return {
            addon_id: current.id,
            name: current.name,
            quantity: a.quantity,
            unit_price: current.price,
            line_total: current.price * a.quantity,
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
      const addonsUnit = addons.reduce((sum, a) => sum + a.line_total, 0)
      items.push({
        product_id: product.id,
        name: product.name,
        quantity: snap.quantity,
        unit_price: product.price,
        addons,
        line_total: (product.price + addonsUnit) * snap.quantity,
      })
    }

    return cloneValue({ items, warnings })
  }

  const detailMatch = subpath.match(/^\/(\d+)\/$/)
  if (detailMatch && method === 'GET') {
    const orderId = Number(detailMatch[1])
    const order = db.orders.find(
      o => o.id === orderId && o.customer_id === customer.profile.id
    )
    if (!order) apiNotFound('سفارش مورد نظر یافت نشد.')
    return toOrderRead(order)
  }

  apiNotFound()
}

export async function handleStorefrontPayments(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()

  if ((subpath === '/request/' || subpath === '/retry/') && method === 'POST') {
    const customer = requireCurrentCustomer(db)
    const body = (options.body ?? {}) as { order_id?: number }
    const orderId = Number(body.order_id ?? 0)
    const order = db.orders.find(
      o => o.id === orderId && o.customer_id === customer.profile.id
    )
    if (!order) apiNotFound('سفارش یافت نشد.')
    if (order.payment_status === 'PAID') {
      apiBadRequest('این سفارش قبلاً پرداخت شده است.')
    }
    const authority = `MOCK${String(Date.now()).padStart(20, '0')}${order.id}`
    const payment: PaymentBackoffice = {
      id: allocateId(db),
      order_id: order.id,
      customer_phone: customer.profile.phone,
      amount: order.total_amount,
      status: 'PENDING',
      authority,
      ref_id: '',
      gateway_response_code: '',
      gateway_response_message: '',
      verified_at: null,
      failed_at: null,
      created_at: new Date().toISOString(),
    }
    db.payments.unshift(payment)
    saveMockDb()
    return {
      payment_url: `/payment/gateway?authority=${encodeURIComponent(authority)}&order_id=${order.id}`,
      authority,
      amount: order.total_amount,
    }
  }

  const statusMatch = subpath.match(/^\/status\/([^/]+)\/$/)
  if (statusMatch && method === 'GET') {
    const authority = decodeURIComponent(statusMatch[1]!)
    const payment = db.payments.find(p => p.authority === authority)
    if (!payment) apiNotFound('تراکنش مورد نظر یافت نشد.')
    return cloneValue(toPaymentPublic(payment))
  }

  if (subpath === '/callback/' && method === 'GET') {
    const authority = String(options.query?.Authority ?? '')
    const outcome = String(options.query?.Status ?? 'NOK')
    const payment = db.payments.find(p => p.authority === authority)
    if (!payment) apiNotFound('تراکنش مورد نظر یافت نشد.')
    const order = db.orders.find(o => o.id === payment.order_id)
    if (!order) apiNotFound('سفارش مرتبط با تراکنش یافت نشد.')

    const now = new Date()
    const nowIso = now.toISOString()

    if (outcome === 'OK') {
      payment.status = 'SUCCEEDED'
      payment.ref_id = String(Date.now()).slice(-10)
      payment.gateway_response_code = '100'
      payment.gateway_response_message = 'تراکنش با موفقیت تایید شد'
      payment.verified_at = nowIso

      if (order.payment_status !== 'PAID') {
        order.payment_status = 'PAID'
        order.status = 'PROCESSING'
        order.paid_at = nowIso
        order.expires_at = null
        order.daily_number = allocateDailyNumber(db)
        order.daily_number_date = todayDateString()
        order.expected_ready_at = new Date(
          now.getTime() + order.prep_time_minutes * 60 * 1000
        ).toISOString()

        if (order.promo_code_snapshot) {
          const promo = db.promoCodes.find(p => p.code === order.promo_code_snapshot)
          if (promo) promo.usage_count += 1
        }

        const customer = order.customer_id
          ? db.customers.find(c => c.profile.id === order.customer_id)
          : null
        if (customer) {
          const notifId = allocateId(db)
          const notif = {
            id: notifId,
            kind: 'ORDER_PAID' as const,
            title: 'سفارش شما ثبت و پرداخت شد',
            message: `سفارش شماره ${order.id} با نوبت روزانه ${order.daily_number} در حال آماده‌سازی است.`,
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

        emitMockOrderEvent({
          event_type: 'order.created_or_paid',
          order_id: order.id,
          daily_number: order.daily_number,
          status: order.status,
          payment_status: order.payment_status,
          expected_ready_at: order.expected_ready_at,
          timestamp: nowIso,
        })
      }
    } else {
      payment.status = 'FAILED'
      payment.gateway_response_code = '-1'
      payment.gateway_response_message = 'تراکنش توسط کاربر لغو شد'
      payment.failed_at = nowIso
    }

    saveMockDb()
    return cloneValue(toPaymentPublic(payment))
  }

  apiNotFound()
}
