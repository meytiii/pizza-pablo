import type { ApiRequestOptions } from '~/api/client'
import { getMockDb, requireCurrentCustomer, saveMockDb } from '../../db'
import { apiNotFound, cloneValue, paginateList } from '../../helpers'

export async function handleStorefrontNotifications(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const customer = requireCurrentCustomer(db)

  if (subpath === '/' && method === 'GET') {
    const rawRead = options.query?.is_read
    let items = [...customer.notifications].sort((a, b) => b.id - a.id)
    if (rawRead !== undefined && rawRead !== '') {
      const target = String(rawRead) === 'true' || rawRead === true
      items = items.filter(n => n.is_read === target)
    }
    return paginateList(items, options.query)
  }

  if (subpath === '/unread-count/' && method === 'GET') {
    const unreadCount = customer.notifications.filter(n => !n.is_read).length
    return { unread_count: unreadCount }
  }

  if (subpath === '/read-all/' && method === 'POST') {
    const now = new Date().toISOString()
    let updatedCount = 0
    for (const item of customer.notifications) {
      if (!item.is_read) {
        item.is_read = true
        item.read_at = now
        updatedCount += 1
      }
    }
    saveMockDb()
    return { updated_count: updatedCount }
  }

  const readMatch = subpath.match(/^\/(\d+)\/read\/$/)
  if (readMatch && method === 'POST') {
    const id = Number(readMatch[1])
    const item = customer.notifications.find(n => n.id === id)
    if (!item) apiNotFound('اعلان یافت نشد.')
    if (!item.is_read) {
      item.is_read = true
      item.read_at = new Date().toISOString()
      saveMockDb()
    }
    return cloneValue(item)
  }

  apiNotFound()
}
