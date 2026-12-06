import type { ApiRequestOptions } from '~/api/client'
import type {
  ChangePasswordPayload,
  StaffCreatePayload,
  StaffLoginPayload,
  StaffPasswordResetPayload,
  StaffProfile,
  StaffUpdatePayload,
} from '~/types'
import {
  allocateId,
  getMockDb,
  requireCurrentStaff,
  saveMockDb,
} from '../../db'
import type { MockDatabase, MockStaffRecord } from '../../seed'
import {
  apiBadRequest,
  apiForbidden,
  apiNotFound,
  apiUnauthorized,
  cloneValue,
  normalizeDigits,
  paginateList,
} from '../../helpers'

function toStaffProfile(staff: MockStaffRecord): StaffProfile {
  return {
    id: staff.row.id,
    phone: staff.row.phone,
    full_name: staff.row.full_name,
    is_staff: true,
    is_superuser: staff.row.is_superuser,
    staff_role: staff.row.staff_role,
    date_joined: staff.row.date_joined,
  }
}

export function appendAuditLog(
  db: MockDatabase,
  staff: MockStaffRecord,
  action: string,
  targetType: string,
  targetId: string | number,
  summary: string,
  changes: Record<string, unknown> = {}
): void {
  db.auditLogs.unshift({
    id: allocateId(db),
    actor_id: staff.row.id,
    actor_phone_snapshot: staff.row.phone,
    action,
    target_type: targetType,
    target_id: String(targetId),
    summary,
    changes,
    ip_address: '127.0.0.1',
    created_at: new Date().toISOString(),
  })
}

export async function handleBackofficeAuth(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()

  if (subpath === '/login/' && method === 'POST') {
    const body = (options.body ?? {}) as StaffLoginPayload
    const phone = normalizeDigits(String(body.phone ?? '')).replace(/\D/g, '')
    const password = String(body.password ?? '')
    const staff = db.staff.find(s => s.row.phone === phone)
    if (!staff || staff.password !== password) {
      apiUnauthorized('شماره موبایل یا رمز عبور اشتباه است.')
    }
    if (!staff.row.is_active || staff.row.is_blocked) {
      apiForbidden('حساب کاربری شما غیرفعال یا مسدود است.')
    }
    staff.row.last_login = new Date().toISOString()
    db.activeStaffId = staff.row.id
    saveMockDb()
    return {
      user: toStaffProfile(staff),
      csrf_token: `mock-csrf-${staff.row.id}`,
    }
  }

  if (subpath === '/logout/' && method === 'POST') {
    db.activeStaffId = null
    saveMockDb()
    return undefined
  }

  if (subpath === '/me/' && method === 'GET') {
    const staff = requireCurrentStaff(db)
    return cloneValue(toStaffProfile(staff))
  }

  if (subpath === '/change-password/' && method === 'POST') {
    const staff = requireCurrentStaff(db)
    const body = (options.body ?? {}) as ChangePasswordPayload
    if (body.current_password !== staff.password) {
      apiBadRequest('رمز عبور فعلی صحیح نیست.')
    }
    if (!body.new_password || body.new_password.length < 6) {
      apiBadRequest('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.')
    }
    staff.password = body.new_password
    saveMockDb()
    return undefined
  }

  apiNotFound()
}

export async function handleBackofficeStaff(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const actor = requireCurrentStaff(db)

  if (subpath === '/' && method === 'GET') {
    return paginateList(
      db.staff.map(s => s.row),
      options.query
    )
  }

  if (subpath === '/' && method === 'POST') {
    if (actor.row.staff_role !== 'MANAGER' && !actor.row.is_superuser) {
      apiForbidden()
    }
    const body = (options.body ?? {}) as StaffCreatePayload
    const phone = normalizeDigits(String(body.phone ?? '')).replace(/\D/g, '')
    if (phone.length < 10) apiBadRequest('شماره موبایل معتبر نیست.')
    if (db.staff.some(s => s.row.phone === phone)) {
      apiBadRequest('این شماره موبایل قبلاً به عنوان پرسنل ثبت شده است.')
    }
    const created: MockStaffRecord = {
      row: {
        id: allocateId(db),
        phone,
        full_name: body.full_name?.trim() || 'پرسنل جدید',
        staff_role: body.staff_role ?? 'CASHIER',
        is_active: true,
        is_blocked: false,
        is_superuser: false,
        last_login: null,
        date_joined: new Date().toISOString(),
      },
      password: body.password || 'Test@1234',
    }
    db.staff.unshift(created)
    appendAuditLog(
      db,
      actor,
      'STAFF_CREATED',
      'staff',
      created.row.id,
      `پرسنل ${created.row.full_name} اضافه شد`
    )
    saveMockDb()
    return cloneValue(created.row)
  }

  const resetMatch = subpath.match(/^\/(\d+)\/reset-password\/$/)
  if (resetMatch && method === 'POST') {
    if (actor.row.staff_role !== 'MANAGER' && !actor.row.is_superuser) {
      apiForbidden()
    }
    const id = Number(resetMatch[1])
    const target = db.staff.find(s => s.row.id === id)
    if (!target) apiNotFound('پرسنل یافت نشد.')
    const body = (options.body ?? {}) as StaffPasswordResetPayload
    if (!body.new_password || body.new_password.length < 6) {
      apiBadRequest('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.')
    }
    target.password = body.new_password
    appendAuditLog(
      db,
      actor,
      'STAFF_PASSWORD_RESET',
      'staff',
      id,
      `بازنشانی رمز عبور برای ${target.row.phone}`
    )
    saveMockDb()
    return undefined
  }

  const itemMatch = subpath.match(/^\/(\d+)\/$/)
  if (itemMatch && method === 'PATCH') {
    if (actor.row.staff_role !== 'MANAGER' && !actor.row.is_superuser) {
      apiForbidden()
    }
    const id = Number(itemMatch[1])
    const target = db.staff.find(s => s.row.id === id)
    if (!target) apiNotFound('پرسنل یافت نشد.')
    const body = (options.body ?? {}) as StaffUpdatePayload
    if (body.full_name !== undefined) target.row.full_name = body.full_name
    if (body.staff_role !== undefined) target.row.staff_role = body.staff_role
    if (body.is_active !== undefined) target.row.is_active = body.is_active
    if (body.is_blocked !== undefined) target.row.is_blocked = body.is_blocked
    appendAuditLog(
      db,
      actor,
      'STAFF_UPDATED',
      'staff',
      id,
      `اطلاعات پرسنل ${target.row.full_name} به‌روزرسانی شد`
    )
    saveMockDb()
    return cloneValue(target.row)
  }

  apiNotFound()
}

export async function handleBackofficeAuditLogs(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  if (subpath !== '/' || method !== 'GET') apiNotFound()
  const db = getMockDb()
  requireCurrentStaff(db)
  const query = options.query ?? {}

  let items = [...db.auditLogs]
  if (query.action) {
    const action = String(query.action).toLowerCase()
    items = items.filter(l => l.action.toLowerCase().includes(action))
  }
  if (query.target_type) {
    items = items.filter(l => l.target_type === String(query.target_type))
  }
  if (query.target_id) {
    items = items.filter(l => l.target_id === String(query.target_id))
  }
  if (query.actor_id) {
    items = items.filter(l => l.actor_id === Number(query.actor_id))
  }
  if (query.date_from) {
    items = items.filter(l => l.created_at.slice(0, 10) >= String(query.date_from))
  }
  if (query.date_to) {
    items = items.filter(l => l.created_at.slice(0, 10) <= String(query.date_to))
  }

  return paginateList(items, query)
}
