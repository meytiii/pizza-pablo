import type { ApiRequestOptions } from '~/api/client'
import type {
  Customer360Detail,
  CustomerListRow,
  CustomerRewardBackoffice,
  CustomerUpdatePayload,
  PromoCodeWritePayload,
  RewardAssignPayload,
  RewardTemplateWritePayload,
} from '~/types'
import { allocateId, getMockDb, requireCurrentStaff, saveMockDb } from '../../db'
import type { MockCustomerRecord, MockDatabase } from '../../seed'
import {
  apiBadRequest,
  apiNotFound,
  cloneValue,
  normalizeDigits,
  paginateList,
} from '../../helpers'
import { appendAuditLog } from './auth'

function computeCustomerMetrics(db: MockDatabase, customer: MockCustomerRecord) {
  const customerOrders = db.orders.filter(o => o.customer_id === customer.profile.id)
  const paidOrders = customerOrders.filter(o => o.payment_status === 'PAID')
  const completedOrders = customerOrders.filter(o => o.status === 'COMPLETED')
  const totalSpent = paidOrders.reduce((sum, o) => sum + o.total_amount, 0)
  const activeRewardsCount = db.customerRewards.filter(
    r => r.customer_id === customer.profile.id && r.is_active && r.state === 'AVAILABLE'
  ).length
  const lastOrder = [...customerOrders].sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  )[0]
  return {
    customerOrders,
    paidOrdersCount: paidOrders.length,
    completedOrdersCount: completedOrders.length,
    totalSpent,
    avgOrdersPerMonth: Number((paidOrders.length / 2).toFixed(1)),
    activeRewardsCount,
    lastOrderAt: lastOrder?.created_at ?? null,
  }
}

function toCustomerListRow(db: MockDatabase, customer: MockCustomerRecord): CustomerListRow {
  const m = computeCustomerMetrics(db, customer)
  return {
    id: customer.profile.id,
    phone: customer.profile.phone,
    full_name: customer.profile.full_name,
    is_blocked: customer.profile.is_blocked,
    is_active: true,
    subscription_code: customer.profile.subscription_code,
    subscription_issued_at: customer.profile.subscription_issued_at,
    paid_orders_count: m.paidOrdersCount,
    total_spent: m.totalSpent,
    avg_orders_per_month: m.avgOrdersPerMonth,
    active_rewards_count: m.activeRewardsCount,
    date_joined: customer.profile.date_joined,
    created_at: customer.profile.created_at,
  }
}

function toCustomer360(db: MockDatabase, customer: MockCustomerRecord): Customer360Detail {
  const m = computeCustomerMetrics(db, customer)
  return {
    id: customer.profile.id,
    phone: customer.profile.phone,
    full_name: customer.profile.full_name,
    is_blocked: customer.profile.is_blocked,
    is_active: true,
    subscription_code: customer.profile.subscription_code,
    subscription_issued_at: customer.profile.subscription_issued_at,
    date_joined: customer.profile.date_joined,
    created_at: customer.profile.created_at,
    addresses: customer.addresses.map(a => ({
      id: a.id,
      title: a.title,
      address_text: a.address_text,
      recipient_name: a.recipient_name,
      recipient_phone: a.recipient_phone,
      is_out_of_zone: a.is_out_of_zone,
      is_default: a.is_default,
      created_at: a.created_at,
    })),
    notes: cloneValue(customer.notes),
    recent_orders: m.customerOrders
      .sort((a, b) => b.id - a.id)
      .slice(0, 10)
      .map(o => ({
        id: o.id,
        daily_number: o.daily_number,
        status: o.status,
        payment_status: o.payment_status,
        delivery_type: o.delivery_type,
        total_amount: o.total_amount,
        created_at: o.created_at,
      })),
    orders_count: m.customerOrders.length,
    completed_orders_count: m.completedOrdersCount,
    lifetime_value: m.totalSpent,
    paid_orders_count: m.paidOrdersCount,
    total_spent: m.totalSpent,
    avg_orders_per_month: m.avgOrdersPerMonth,
    active_rewards_count: m.activeRewardsCount,
    last_order_at: m.lastOrderAt,
  }
}

function filterCustomers(
  db: MockDatabase,
  query: Record<string, unknown> = {}
): CustomerListRow[] {
  let rows = db.customers.map(c => toCustomerListRow(db, c))
  if (query.search) {
    const q = normalizeDigits(String(query.search)).trim().toLowerCase()
    rows = rows.filter(
      r =>
        r.phone.includes(q) ||
        r.full_name.toLowerCase().includes(q) ||
        (r.subscription_code ?? '').toLowerCase().includes(q)
    )
  }
  if (query.is_blocked !== undefined && query.is_blocked !== '') {
    const blocked = String(query.is_blocked) === 'true' || query.is_blocked === true
    rows = rows.filter(r => r.is_blocked === blocked)
  }
  if (query.has_subscription !== undefined && query.has_subscription !== '') {
    const hasSub = String(query.has_subscription) === 'true' || query.has_subscription === true
    rows = rows.filter(r => Boolean(r.subscription_code) === hasSub)
  }
  if (query.min_orders !== undefined && query.min_orders !== '') {
    rows = rows.filter(r => r.paid_orders_count >= Number(query.min_orders))
  }
  if (query.max_orders !== undefined && query.max_orders !== '') {
    rows = rows.filter(r => r.paid_orders_count <= Number(query.max_orders))
  }
  if (query.min_total_spent !== undefined && query.min_total_spent !== '') {
    rows = rows.filter(r => r.total_spent >= Number(query.min_total_spent))
  }
  return rows
}

export async function handleBackofficeCrm(
  path: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const staff = requireCurrentStaff(db)
  const query = options.query ?? {}

  if (path === '/api/v1/backoffice/customers/' && method === 'GET') {
    return paginateList(filterCustomers(db, query), query)
  }

  const issueSubMatch = path.match(/^\/api\/v1\/backoffice\/customers\/(\d+)\/issue-subscription\/$/)
  if (issueSubMatch && method === 'POST') {
    const customer = db.customers.find(c => c.profile.id === Number(issueSubMatch[1]))
    if (!customer) apiNotFound('مشتری یافت نشد.')
    if (!customer.profile.subscription_code) {
      customer.profile.subscription_code = `PB-${1000 + customer.profile.id}`
      customer.profile.subscription_issued_at = new Date().toISOString()
      saveMockDb()
    }
    return cloneValue(toCustomerListRow(db, customer))
  }

  const custRewardsMatch = path.match(/^\/api\/v1\/backoffice\/customers\/(\d+)\/rewards\/$/)
  if (custRewardsMatch && method === 'GET') {
    const customerId = Number(custRewardsMatch[1])
    return cloneValue(db.customerRewards.filter(r => r.customer_id === customerId))
  }

  const crmDetailMatch = path.match(/^\/api\/v1\/backoffice\/crm\/customers\/(\d+)\/$/)
  if (crmDetailMatch) {
    const customer = db.customers.find(c => c.profile.id === Number(crmDetailMatch[1]))
    if (!customer) apiNotFound('مشتری یافت نشد.')
    if (method === 'GET') {
      return cloneValue(toCustomer360(db, customer))
    }
    if (method === 'PATCH') {
      const body = (options.body ?? {}) as CustomerUpdatePayload
      if (body.full_name !== undefined) customer.profile.full_name = body.full_name
      if (body.is_blocked !== undefined) customer.profile.is_blocked = body.is_blocked
      saveMockDb()
      return cloneValue(toCustomerListRow(db, customer))
    }
  }

  const notesMatch = path.match(/^\/api\/v1\/backoffice\/crm\/customers\/(\d+)\/notes\/$/)
  if (notesMatch && method === 'POST') {
    const customer = db.customers.find(c => c.profile.id === Number(notesMatch[1]))
    if (!customer) apiNotFound('مشتری یافت نشد.')
    const body = (options.body ?? {}) as { text?: string }
    if (!body.text?.trim()) apiBadRequest('متن یادداشت نمی‌تواند خالی باشد.')
    const note = {
      id: allocateId(db),
      text: body.text.trim(),
      author_phone: staff.row.phone,
      created_at: new Date().toISOString(),
    }
    customer.notes.unshift(note)
    saveMockDb()
    return cloneValue(note)
  }

  const delNoteMatch = path.match(/^\/api\/v1\/backoffice\/crm\/customers\/(\d+)\/notes\/(\d+)\/$/)
  if (delNoteMatch && method === 'DELETE') {
    const customer = db.customers.find(c => c.profile.id === Number(delNoteMatch[1]))
    if (!customer) apiNotFound('مشتری یافت نشد.')
    const noteId = Number(delNoteMatch[2])
    customer.notes = customer.notes.filter(n => n.id !== noteId)
    saveMockDb()
    return undefined
  }

  if (path === '/api/v1/backoffice/reward-templates/') {
    if (method === 'GET') {
      let list = [...db.rewardTemplates]
      if (query.is_active !== undefined && query.is_active !== '') {
        const active = String(query.is_active) === 'true' || query.is_active === true
        list = list.filter(t => t.is_active === active)
      }
      if (query.search) {
        const q = String(query.search).toLowerCase()
        list = list.filter(t => t.title.toLowerCase().includes(q))
      }
      return paginateList(list, query)
    }
    if (method === 'POST') {
      const body = (options.body ?? {}) as RewardTemplateWritePayload
      if (!body.title?.trim()) apiBadRequest('عنوان قالب جایزه الزامی است.')
      const targetProduct = body.target_product
        ? db.products.find(p => p.id === body.target_product) ?? null
        : null
      const now = new Date().toISOString()
      const created = {
        id: allocateId(db),
        title: body.title.trim(),
        description: body.description?.trim() ?? '',
        reward_type: body.reward_type,
        discount_type: body.discount_type ?? 'FIXED',
        discount_value: Number(body.discount_value ?? 0),
        max_discount_amount: body.max_discount_amount ?? null,
        target_product: body.target_product ?? null,
        target_product_name: targetProduct?.name ?? null,
        free_quantity: body.free_quantity ?? 1,
        min_order_amount: body.min_order_amount ?? 0,
        default_duration_days: body.default_duration_days ?? 30,
        default_max_uses: body.default_max_uses ?? 1,
        is_active: body.is_active ?? true,
        created_at: now,
        updated_at: now,
      }
      db.rewardTemplates.unshift(created)
      saveMockDb()
      return cloneValue(created)
    }
  }

  const templateMatch = path.match(/^\/api\/v1\/backoffice\/reward-templates\/(\d+)\/$/)
  if (templateMatch) {
    const id = Number(templateMatch[1])
    const index = db.rewardTemplates.findIndex(t => t.id === id)
    if (index === -1) apiNotFound('قالب جایزه یافت نشد.')
    const template = db.rewardTemplates[index]!
    if (method === 'PATCH') {
      const body = (options.body ?? {}) as Partial<RewardTemplateWritePayload>
      Object.assign(template, body, { updated_at: new Date().toISOString() })
      if (body.target_product !== undefined) {
        template.target_product_name = body.target_product
          ? db.products.find(p => p.id === body.target_product)?.name ?? null
          : null
      }
      saveMockDb()
      return cloneValue(template)
    }
    if (method === 'DELETE') {
      db.rewardTemplates.splice(index, 1)
      saveMockDb()
      return undefined
    }
  }

  if (path === '/api/v1/backoffice/rewards/assign/' && method === 'POST') {
    const body = (options.body ?? {}) as RewardAssignPayload
    const template = db.rewardTemplates.find(t => t.id === body.template_id)
    if (!template) apiNotFound('قالب جایزه یافت نشد.')
    const targetIds = body.customer_ids?.length
      ? body.customer_ids
      : filterCustomers(db, (body.filters as Record<string, unknown>) ?? {}).map(c => c.id)

    const now = new Date()
    const days = body.duration_days ?? template.default_duration_days
    const validUntil = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()

    for (const customerId of targetIds) {
      const assigned: CustomerRewardBackoffice = {
        id: allocateId(db),
        customer_id: customerId,
        template_id: template.id,
        template_title: template.title,
        description: template.description,
        reward_type: template.reward_type,
        discount_value: template.discount_value,
        target_product_id: template.target_product,
        target_product_name: template.target_product_name,
        free_quantity: template.free_quantity,
        min_order_amount: template.min_order_amount,
        valid_from: now.toISOString(),
        valid_until: validUntil,
        max_uses: body.max_uses !== undefined ? body.max_uses : template.default_max_uses,
        uses_count: 0,
        is_active: true,
        state: 'AVAILABLE',
        is_usable: true,
        assigned_by_phone: staff.row.phone,
        created_at: now.toISOString(),
      }
      db.customerRewards.unshift(assigned)
    }
    appendAuditLog(
      db,
      staff,
      'REWARD_ASSIGNED',
      'reward_template',
      template.id,
      `جایزه «${template.title}» به ${targetIds.length} مشتری اختصاص یافت`
    )
    saveMockDb()
    return { created_count: targetIds.length, valid_until: validUntil }
  }

  const revokeMatch = path.match(/^\/api\/v1\/backoffice\/customer-rewards\/(\d+)\/revoke\/$/)
  if (revokeMatch && method === 'POST') {
    const reward = db.customerRewards.find(r => r.id === Number(revokeMatch[1]))
    if (!reward) apiNotFound('جایزه مشتری یافت نشد.')
    reward.is_active = false
    reward.is_usable = false
    reward.state = 'INACTIVE'
    saveMockDb()
    return cloneValue(reward)
  }

  if (path === '/api/v1/backoffice/promo-codes/') {
    if (method === 'GET') {
      let list = [...db.promoCodes]
      if (query.is_active !== undefined && query.is_active !== '') {
        const active = String(query.is_active) === 'true' || query.is_active === true
        list = list.filter(p => p.is_active === active)
      }
      if (query.search) {
        const q = String(query.search).toLowerCase()
        list = list.filter(p => p.code.toLowerCase().includes(q))
      }
      return paginateList(list, query)
    }
    if (method === 'POST') {
      const body = (options.body ?? {}) as PromoCodeWritePayload
      if (!body.code?.trim()) apiBadRequest('کد تخفیف الزامی است.')
      const now = new Date().toISOString()
      const created = {
        id: allocateId(db),
        code: body.code.trim().toUpperCase(),
        discount_type: body.discount_type,
        discount_value: Number(body.discount_value),
        max_discount_amount: body.max_discount_amount ?? null,
        min_order_amount: body.min_order_amount ?? 0,
        valid_from: body.valid_from ?? null,
        valid_until: body.valid_until ?? null,
        max_total_uses: body.max_total_uses ?? null,
        max_uses_per_customer: body.max_uses_per_customer ?? 1,
        first_order_only: body.first_order_only ?? false,
        is_active: body.is_active ?? true,
        usage_count: 0,
        created_at: now,
        updated_at: now,
      }
      db.promoCodes.unshift(created)
      saveMockDb()
      return cloneValue(created)
    }
  }

  const promoMatch = path.match(/^\/api\/v1\/backoffice\/promo-codes\/(\d+)\/$/)
  if (promoMatch) {
    const id = Number(promoMatch[1])
    const index = db.promoCodes.findIndex(p => p.id === id)
    if (index === -1) apiNotFound('کد تخفیف یافت نشد.')
    const promo = db.promoCodes[index]!
    if (method === 'GET') return cloneValue(promo)
    if (method === 'PATCH') {
      const body = (options.body ?? {}) as Partial<PromoCodeWritePayload>
      Object.assign(promo, body, { updated_at: new Date().toISOString() })
      if (body.code) promo.code = body.code.trim().toUpperCase()
      saveMockDb()
      return cloneValue(promo)
    }
    if (method === 'DELETE') {
      db.promoCodes.splice(index, 1)
      saveMockDb()
      return undefined
    }
  }

  apiNotFound()
}
