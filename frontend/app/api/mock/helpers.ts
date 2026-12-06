import { ApiError } from '~/api/errors'
import type { PaginatedResponse } from '~/types'

export function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function paginateList<T>(
  items: T[],
  query?: Record<string, unknown>
): PaginatedResponse<T> {
  const limitRaw = Number(query?.limit ?? 20)
  const offsetRaw = Number(query?.offset ?? 0)
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 20
  const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? offsetRaw : 0
  const results = items.slice(offset, offset + limit)
  const nextOffset = offset + results.length
  const prevOffset = Math.max(0, offset - limit)
  return {
    count: items.length,
    next: nextOffset < items.length ? `?limit=${limit}&offset=${nextOffset}` : null,
    previous: offset > 0 ? `?limit=${limit}&offset=${prevOffset}` : null,
    results: cloneValue(results),
  }
}

export function apiNotFound(message = 'مورد درخواستی یافت نشد.'): never {
  throw new ApiError(404, 'NOT_FOUND', message)
}

export function apiBadRequest(
  message: string,
  code = 'VALIDATION_ERROR',
  details: unknown = null
): never {
  throw new ApiError(400, code, message, details)
}

export function apiUnauthorized(message = 'لطفاً ابتدا وارد حساب کاربری شوید.'): never {
  throw new ApiError(401, 'UNAUTHORIZED', message)
}

export function apiForbidden(message = 'شما دسترسی لازم برای این عملیات را ندارید.'): never {
  throw new ApiError(403, 'FORBIDDEN', message)
}

export async function fileToDataUrl(file: File): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ''))
      reader.onerror = () => reject(new Error('READ_FAILED'))
      reader.readAsDataURL(file)
    })
  }
  return '/img/placeholder.webp'
}

export function normalizeDigits(input: string): string {
  const persian = '۰۱۲۳۴۵۶۷۸۹'
  const arabic = '٠١٢٣٤٥٦٧٨٩'
  return input
    .replace(/[۰-۹]/g, ch => String(persian.indexOf(ch)))
    .replace(/[٠-٩]/g, ch => String(arabic.indexOf(ch)))
}

export function csvEscape(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value)
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const lines = [headers.map(csvEscape).join(',')]
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}`
}

export function todayDateString(): string {
  return new Date().toISOString().slice(0, 10)
}

export function daysAgoIso(days: number, hour = 14, minute = 0): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}
