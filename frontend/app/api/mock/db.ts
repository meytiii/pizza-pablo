import { session } from '~/api/session'
import type {
  CategoryAdmin,
  OrderDetailBackoffice,
  OrderListBackoffice,
  OrderRead,
  LiveOrderBackoffice,
  ProductAdmin,
  ProductDetailAdmin,
  ProductDetailPublic,
  ProductSummaryPublic,
  MenuProductPublic,
} from '~/types'
import { apiForbidden, apiUnauthorized, cloneValue } from './helpers'
import {
  createInitialMockDb,
  type MockCustomerRecord,
  type MockDatabase,
  type MockOrderRecord,
  type MockProductRecord,
  type MockStaffRecord,
} from './seed'

const DB_STORAGE_KEY = 'pizza_pablo_mock_db_v1'
const DB_VERSION = 1

let memoryDb: MockDatabase | null = null

export function getMockDb(): MockDatabase {
  if (import.meta.client) {
    if (!memoryDb) {
      try {
        const raw = localStorage.getItem(DB_STORAGE_KEY)
        if (raw) {
          const parsed = JSON.parse(raw) as MockDatabase
          if (parsed && parsed.version === DB_VERSION) {
            if (parsed.siteSections?.header?.logo_url === '/favicon.png') {
              parsed.siteSections.header.logo_url = ''
            }
            memoryDb = parsed
          }
        }
      } catch {
        memoryDb = null
      }
      if (!memoryDb) {
        memoryDb = createInitialMockDb()
        saveMockDb()
      }
    }
    return memoryDb
  }
  if (!memoryDb) {
    memoryDb = createInitialMockDb()
  }
  return memoryDb
}

export function saveMockDb(): void {
  if (!import.meta.client || !memoryDb) return
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(memoryDb))
  } catch {
    return
  }
}

export function resetMockDb(): MockDatabase {
  memoryDb = createInitialMockDb()
  saveMockDb()
  return memoryDb
}

export function allocateId(db: MockDatabase): number {
  db.nextId += 1
  return db.nextId
}

export function allocateDailyNumber(db: MockDatabase): number {
  const num = db.nextDailyNumber
  db.nextDailyNumber += 1
  return num
}

export function getCurrentCustomer(db: MockDatabase): MockCustomerRecord | null {
  const token = session.read().accessToken
  if (!token) return null
  const match = token.match(/^mock-access-(\d+)/)
  if (!match) return db.customers[0] ?? null
  const id = Number(match[1])
  return db.customers.find(c => c.profile.id === id) ?? null
}

export function requireCurrentCustomer(db: MockDatabase): MockCustomerRecord {
  const customer = getCurrentCustomer(db)
  if (!customer) apiUnauthorized()
  if (customer.profile.is_blocked) apiForbidden('حساب کاربری شما مسدود شده است.')
  return customer
}

export function getCurrentStaff(db: MockDatabase): MockStaffRecord | null {
  const stored = session.read()
  const csrf = stored.csrfToken
  if (!csrf && db.activeStaffId === null) return null
  const match = csrf?.match(/^mock-csrf-(\d+)/)
  const id = match ? Number(match[1]) : db.activeStaffId
  if (!id) return null
  return db.staff.find(s => s.row.id === id) ?? null
}

export function requireCurrentStaff(db: MockDatabase): MockStaffRecord {
  const staff = getCurrentStaff(db)
  if (!staff) apiUnauthorized('لطفاً وارد پنل مدیریت شوید.')
  if (!staff.row.is_active || staff.row.is_blocked) {
    apiForbidden('حساب کاربری پرسنل غیرفعال یا مسدود است.')
  }
  return staff
}

export function findCategory(db: MockDatabase, categoryId: number): CategoryAdmin {
  return (
    db.categories.find(c => c.id === categoryId) ?? {
      id: categoryId,
      name: 'دسته‌بندی',
      slug: `category-${categoryId}`,
      description: '',
      image_url: '/svg/food.svg',
      webp_image_url: '/svg/food.svg',
      display_order: 99,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
  )
}

export function toMenuProductPublic(product: MockProductRecord): MenuProductPublic {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    price: product.price,
    compare_at_price: product.compare_at_price,
    discount_percent: product.discount_percent,
    is_discounted: Boolean(product.compare_at_price && product.compare_at_price > product.price),
    status: product.status,
    is_main_dish: product.is_main_dish,
    prep_time_minutes: product.prep_time_minutes,
    image_url: product.image_url,
  }
}

export function toProductSummaryPublic(
  db: MockDatabase,
  product: MockProductRecord
): ProductSummaryPublic {
  const category = findCategory(db, product.category_id)
  return {
    ...toMenuProductPublic(product),
    category: {
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      image_url: category.image_url,
    },
  }
}

export function toProductDetailPublic(
  db: MockDatabase,
  product: MockProductRecord
): ProductDetailPublic {
  return {
    ...toProductSummaryPublic(db, product),
    addons: product.addons
      .filter(a => a.is_available)
      .map(a => ({
        addon_id: a.addon_id,
        name: a.name,
        price: a.price,
        min_quantity: a.min_quantity,
        max_quantity: a.max_quantity,
      })),
  }
}

export function toProductAdmin(db: MockDatabase, product: MockProductRecord): ProductAdmin {
  return {
    id: product.id,
    category: cloneValue(findCategory(db, product.category_id)),
    name: product.name,
    slug: product.slug,
    description: product.description,
    image_url: product.image_url,
    webp_image_url: product.webp_image_url,
    price: product.price,
    compare_at_price: product.compare_at_price,
    discount_percent: product.discount_percent,
    status: product.status,
    is_main_dish: product.is_main_dish,
    prep_time_minutes: product.prep_time_minutes,
    display_order: product.display_order,
    created_at: product.created_at,
    updated_at: product.updated_at,
  }
}

export function toProductDetailAdmin(
  db: MockDatabase,
  product: MockProductRecord
): ProductDetailAdmin {
  return {
    ...toProductAdmin(db, product),
    addons: cloneValue(product.addons),
  }
}

export function computeCancellationInfo(order: MockOrderRecord): OrderRead['cancellation_status_info'] {
  if (order.status === 'CANCELED') {
    if (order.payment_status === 'REFUNDED') {
      return {
        can_request_cancellation: false,
        state: 'APPROVED_REFUNDED',
        message: 'سفارش لغو شده و مبلغ به حساب شما بازگشت داده شده است.',
      }
    }
    if (order.payment_status === 'AWAITING_REFUND') {
      return {
        can_request_cancellation: false,
        state: 'APPROVED_AWAITING_REFUND',
        message: 'لغو سفارش تایید شده و در صف عودت وجه قرار دارد.',
      }
    }
    return {
      can_request_cancellation: false,
      state: 'NONE',
      message: 'این سفارش لغو شده است.',
    }
  }
  if (order.status === 'COMPLETED') {
    return {
      can_request_cancellation: false,
      state: 'REJECTED_OR_COMPLETED',
      message: 'سفارش تکمیل شده و امکان لغو ندارد.',
    }
  }
  if (order.cancellation_rejected) {
    return {
      can_request_cancellation: false,
      state: 'REJECTED',
      message: order.cancellation_rejection_reason || 'درخواست لغو توسط رستوران رد شده است.',
    }
  }
  if (order.cancellation_requested) {
    return {
      can_request_cancellation: false,
      state: 'REQUESTED_PENDING_REVIEW',
      message: 'درخواست لغو شما در انتظار بررسی مدیر رستوران است.',
    }
  }
  if (order.payment_status === 'PAID' && (order.status === 'PROCESSING' || order.status === 'READY')) {
    return {
      can_request_cancellation: true,
      state: 'NONE',
      message: '',
    }
  }
  return {
    can_request_cancellation: false,
    state: 'NONE',
    message: '',
  }
}

export function toOrderRead(order: MockOrderRecord): OrderRead {
  return cloneValue({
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
    packaging_fee: order.packaging_fee,
    promo_code_snapshot: order.promo_code_snapshot,
    discount_amount: order.discount_amount,
    reward_title_snapshot: order.reward_title_snapshot,
    reward_discount_amount: order.reward_discount_amount,
    total_amount: order.total_amount,
    prep_time_minutes: order.prep_time_minutes,
    expected_ready_at: order.expected_ready_at,
    paid_at: order.paid_at,
    notes_to_kitchen: order.notes_to_kitchen,
    expires_at: order.expires_at,
    canceled_at: order.canceled_at,
    cancellation_reason: order.cancellation_reason,
    cancellation_requested: order.cancellation_requested,
    cancellation_request_reason: order.cancellation_request_reason,
    cancellation_requested_at: order.cancellation_requested_at,
    cancellation_status_info: computeCancellationInfo(order),
    refund_card_number: order.refund_card_number,
    refund_tracking_code: order.refund_tracking_code,
    refunded_at: order.refunded_at,
    created_at: order.created_at,
    items: order.items,
  })
}

export function toOrderListBackoffice(order: MockOrderRecord): OrderListBackoffice {
  return cloneValue({
    id: order.id,
    daily_number: order.daily_number,
    status: order.status,
    payment_status: order.payment_status,
    delivery_type: order.delivery_type,
    payment_method: order.payment_method,
    customer_phone: order.customer_phone,
    customer_full_name: order.customer_name,
    customer_name: order.customer_name,
    guest_name: order.guest_name,
    guest_phone: order.guest_phone,
    created_by_staff_phone: order.created_by_staff_phone,
    total_amount: order.total_amount,
    prep_time_minutes: order.prep_time_minutes,
    expected_ready_at: order.expected_ready_at,
    is_printed: order.is_printed,
    created_at: order.created_at,
    paid_at: order.paid_at,
    cancellation_requested: order.cancellation_requested,
  })
}

export function toOrderDetailBackoffice(
  db: MockDatabase,
  order: MockOrderRecord
): OrderDetailBackoffice {
  const customer = order.customer_id
    ? db.customers.find(c => c.profile.id === order.customer_id) ?? null
    : null
  return cloneValue({
    id: order.id,
    daily_number: order.daily_number,
    daily_number_date: order.daily_number_date,
    status: order.status,
    payment_status: order.payment_status,
    delivery_type: order.delivery_type,
    payment_method: order.payment_method,
    delivery_address_snapshot: order.delivery_address_snapshot,
    delivery_recipient_name: order.delivery_recipient_name,
    delivery_recipient_phone: order.delivery_recipient_phone,
    customer: customer
      ? {
          id: customer.profile.id,
          phone: customer.profile.phone,
          full_name: customer.profile.full_name,
        }
      : null,
    customer_phone: order.customer_phone,
    customer_name: order.customer_name,
    guest_name: order.guest_name,
    guest_phone: order.guest_phone,
    created_by_staff_phone: order.created_by_staff_phone,
    subtotal: order.subtotal,
    delivery_fee: order.delivery_fee,
    packaging_fee: order.packaging_fee,
    promo_code_snapshot: order.promo_code_snapshot,
    discount_amount: order.discount_amount,
    reward_title_snapshot: order.reward_title_snapshot,
    reward_discount_amount: order.reward_discount_amount,
    total_amount: order.total_amount,
    prep_time_minutes: order.prep_time_minutes,
    expected_ready_at: order.expected_ready_at,
    paid_at: order.paid_at,
    is_printed: order.is_printed,
    printed_at: order.printed_at,
    notes_to_kitchen: order.notes_to_kitchen,
    expires_at: order.expires_at,
    canceled_at: order.canceled_at,
    canceled_by_id: order.canceled_by_id,
    cancellation_reason: order.cancellation_reason,
    cancellation_requested: order.cancellation_requested,
    cancellation_request_reason: order.cancellation_request_reason,
    cancellation_requested_at: order.cancellation_requested_at,
    cancellation_rejected: order.cancellation_rejected,
    cancellation_rejection_reason: order.cancellation_rejection_reason,
    refund_card_number: order.refund_card_number,
    refund_tracking_code: order.refund_tracking_code,
    refunded_at: order.refunded_at,
    refunded_by_phone: order.refunded_by_phone,
    created_at: order.created_at,
    items: order.items,
    customer_notes: customer
      ? customer.notes.map(n => ({
          text: n.text,
          author_phone: n.author_phone,
          author_name: n.author_phone,
          created_at: n.created_at,
        }))
      : [],
  })
}

export function toLiveOrderBackoffice(
  db: MockDatabase,
  order: MockOrderRecord
): LiveOrderBackoffice {
  const detail = toOrderDetailBackoffice(db, order)
  return cloneValue({
    id: detail.id,
    daily_number: detail.daily_number,
    status: detail.status,
    delivery_type: detail.delivery_type,
    payment_method: detail.payment_method,
    customer_phone: detail.customer_phone,
    customer_name: detail.customer_name,
    guest_name: detail.guest_name,
    guest_phone: detail.guest_phone,
    created_by_staff_phone: detail.created_by_staff_phone,
    delivery_address_snapshot: detail.delivery_address_snapshot,
    reward_title_snapshot: detail.reward_title_snapshot,
    reward_discount_amount: detail.reward_discount_amount,
    total_amount: detail.total_amount,
    prep_time_minutes: detail.prep_time_minutes,
    expected_ready_at: detail.expected_ready_at,
    paid_at: detail.paid_at,
    is_printed: detail.is_printed,
    printed_at: detail.printed_at,
    notes_to_kitchen: detail.notes_to_kitchen,
    cancellation_requested: detail.cancellation_requested,
    cancellation_request_reason: detail.cancellation_request_reason,
    cancellation_requested_at: detail.cancellation_requested_at,
    created_at: detail.created_at,
    items: detail.items,
    customer_notes: detail.customer_notes,
  })
}
