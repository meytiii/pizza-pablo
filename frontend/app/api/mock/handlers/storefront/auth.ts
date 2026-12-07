import type { ApiRequestOptions } from '~/api/client'
import type {
  CustomerAddressPayload,
  CustomerProfileUpdatePayload,
  OTPRequestPayload,
  OTPVerifyPayload,
  TokenRefreshResponse,
} from '~/types'
import {
  allocateId,
  getMockDb,
  requireCurrentCustomer,
  saveMockDb,
} from '../../db'
import type { MockCustomerRecord, MockDatabase } from '../../seed'
import {
  apiBadRequest,
  apiNotFound,
  cloneValue,
  normalizeDigits,
} from '../../helpers'

const DEV_OTP_CODE = '123456'

function normalizePhone(raw: string): string {
  return normalizeDigits(raw).replace(/\D/g, '')
}

function syncStaffProfileToCustomer(
  db: MockDatabase,
  customer: MockCustomerRecord
): boolean {
  const staff = db.staff.find(s => s.row.phone === customer.profile.phone)
  if (!staff) return false
  const isActiveStaff = staff.row.is_active && !staff.row.is_blocked
  const nextSuperuser = isActiveStaff && staff.row.is_superuser
  let changed = false
  if (customer.profile.is_staff !== isActiveStaff) {
    customer.profile.is_staff = isActiveStaff
    changed = true
  }
  if (customer.profile.is_superuser !== nextSuperuser) {
    customer.profile.is_superuser = nextSuperuser
    changed = true
  }
  if (customer.profile.full_name === 'کاربر مهمان' && staff.row.full_name) {
    customer.profile.full_name = staff.row.full_name
    changed = true
  }
  return changed
}

export async function handleStorefrontAuth(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()

  if (subpath === '/otp/request/' && method === 'POST') {
    const body = (options.body ?? {}) as OTPRequestPayload
    const phone = normalizePhone(String(body.phone ?? ''))
    if (phone.length < 10) {
      apiBadRequest('شماره موبایل معتبر وارد کنید.')
    }
    db.otpCodes[phone] = DEV_OTP_CODE
    saveMockDb()
    return {
      message: 'کد تایید ارسال شد.',
      expires_in: 120,
      dev_code: DEV_OTP_CODE,
    }
  }

  if (subpath === '/otp/verify/' && method === 'POST') {
    const body = (options.body ?? {}) as OTPVerifyPayload
    const phone = normalizePhone(String(body.phone ?? ''))
    const code = normalizeDigits(String(body.code ?? '')).replace(/\D/g, '')
    const expected = db.otpCodes[phone] ?? DEV_OTP_CODE
    if (!code || (code !== expected && code !== DEV_OTP_CODE)) {
      apiBadRequest('کد تایید نامعتبر است.')
    }
    delete db.otpCodes[phone]

    let customer = db.customers.find(c => c.profile.phone === phone)
    if (!customer) {
      const id = allocateId(db)
      const now = new Date().toISOString()
      customer = {
        profile: {
          id,
          phone,
          full_name: 'کاربر مهمان',
          birth_date: null,
          subscription_code: null,
          subscription_issued_at: null,
          is_blocked: false,
          is_staff: false,
          is_superuser: false,
          date_joined: now,
          created_at: now,
        },
        addresses: [],
        favoriteProductIds: [],
        notes: [],
        notifications: [],
      }
      db.customers.push(customer)
    }

    syncStaffProfileToCustomer(db, customer)
    saveMockDb()
    return {
      user: cloneValue(customer.profile),
      access: `mock-access-${customer.profile.id}`,
      refresh: `mock-refresh-${customer.profile.id}`,
    }
  }

  if (subpath === '/token/refresh/' && method === 'POST') {
    const body = (options.body ?? {}) as { refresh?: string }
    const refresh = String(body.refresh ?? '')
    const match = refresh.match(/^mock-refresh-(\d+)/)
    const id = match ? match[1] : '1'
    const result: TokenRefreshResponse = {
      access: `mock-access-${id}`,
      refresh: `mock-refresh-${id}`,
    }
    return result
  }

  if (subpath === '/token/logout/' && method === 'POST') {
    return undefined
  }

  if (subpath === '/me/') {
    const customer = requireCurrentCustomer(db)
    if (method === 'GET') {
      if (syncStaffProfileToCustomer(db, customer)) {
        saveMockDb()
      }
      return cloneValue(customer.profile)
    }
    if (method === 'PATCH') {
      const body = (options.body ?? {}) as CustomerProfileUpdatePayload
      if (body.full_name !== undefined) customer.profile.full_name = body.full_name
      if (body.birth_date !== undefined) customer.profile.birth_date = body.birth_date
      saveMockDb()
      return cloneValue(customer.profile)
    }
  }

  if (subpath === '/addresses/') {
    const customer = requireCurrentCustomer(db)
    if (method === 'GET') {
      return cloneValue(customer.addresses)
    }
    if (method === 'POST') {
      const body = (options.body ?? {}) as CustomerAddressPayload
      const now = new Date().toISOString()
      if (body.replace_address_id) {
        customer.addresses = customer.addresses.filter(a => a.id !== body.replace_address_id)
      }
      if (customer.addresses.length >= 4) {
        apiBadRequest('حداکثر ۴ آدرس می‌توانید ثبت کنید.')
      }
      const makeDefault = body.is_default || customer.addresses.length === 0
      if (makeDefault) {
        for (const addr of customer.addresses) addr.is_default = false
      }
      const created = {
        id: allocateId(db),
        title: body.title?.trim() || 'آدرس جدید',
        address_text: body.address_text,
        recipient_name: body.recipient_name?.trim() || customer.profile.full_name,
        recipient_phone: body.recipient_phone?.trim() || customer.profile.phone,
        is_out_of_zone: Boolean(body.is_out_of_zone),
        is_default: makeDefault,
        created_at: now,
        updated_at: now,
      }
      customer.addresses.unshift(created)
      saveMockDb()
      return cloneValue(created)
    }
  }

  const defaultMatch = subpath.match(/^\/addresses\/(\d+)\/set-default\/$/)
  if (defaultMatch && method === 'POST') {
    const customer = requireCurrentCustomer(db)
    const id = Number(defaultMatch[1])
    const target = customer.addresses.find(a => a.id === id)
    if (!target) apiNotFound('آدرس مورد نظر یافت نشد.')
    for (const addr of customer.addresses) {
      addr.is_default = addr.id === id
    }
    saveMockDb()
    return cloneValue(target)
  }

  const addrMatch = subpath.match(/^\/addresses\/(\d+)\/$/)
  if (addrMatch) {
    const customer = requireCurrentCustomer(db)
    const id = Number(addrMatch[1])
    const index = customer.addresses.findIndex(a => a.id === id)
    if (index === -1) apiNotFound('آدرس مورد نظر یافت نشد.')
    const target = customer.addresses[index]!

    if (method === 'PATCH') {
      const body = (options.body ?? {}) as Partial<CustomerAddressPayload>
      if (body.title !== undefined) target.title = body.title
      if (body.address_text !== undefined) target.address_text = body.address_text
      if (body.recipient_name !== undefined) target.recipient_name = body.recipient_name
      if (body.recipient_phone !== undefined) target.recipient_phone = body.recipient_phone
      if (body.is_out_of_zone !== undefined) target.is_out_of_zone = body.is_out_of_zone
      if (body.is_default) {
        for (const addr of customer.addresses) addr.is_default = addr.id === id
      }
      target.updated_at = new Date().toISOString()
      saveMockDb()
      return cloneValue(target)
    }

    if (method === 'DELETE') {
      const wasDefault = target.is_default
      customer.addresses.splice(index, 1)
      if (wasDefault && customer.addresses.length > 0) {
        customer.addresses[0]!.is_default = true
      }
      saveMockDb()
      return undefined
    }
  }

  apiNotFound()
}
