import type { ApiRequestOptions } from '~/api/client'
import type {
  MediaAssetAdmin,
  MediaAssetKind,
  RestaurantSettings,
  SiteSectionKey,
  SiteSectionsMap,
} from '~/types'
import { allocateId, getMockDb, requireCurrentStaff, saveMockDb } from '../../db'
import { apiNotFound, cloneValue, fileToDataUrl } from '../../helpers'
import { appendAuditLog } from './auth'

export async function handleBackofficeCms(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const staff = requireCurrentStaff(db)

  if (subpath === '/restaurant-settings/') {
    if (method === 'GET') {
      return cloneValue(db.restaurantSettings)
    }
    if (method === 'PATCH') {
      const body = (options.body ?? {}) as Partial<RestaurantSettings>
      db.restaurantSettings = {
        ...db.restaurantSettings,
        ...body,
        updated_at: new Date().toISOString(),
      }
      appendAuditLog(
        db,
        staff,
        'RESTAURANT_SETTINGS_UPDATED',
        'restaurant_settings',
        1,
        'تنظیمات رستوران به‌روزرسانی شد'
      )
      saveMockDb()
      return cloneValue(db.restaurantSettings)
    }
  }

  if (subpath === '/site-sections/' && method === 'GET') {
    return cloneValue(db.siteSections)
  }

  const sectionMatch = subpath.match(/^\/site-sections\/([^/]+)\/$/)
  if (sectionMatch && method === 'PUT') {
    const key = sectionMatch[1] as SiteSectionKey
    if (!(key in db.siteSections)) apiNotFound('بخش سایت یافت نشد.')
    const body = (options.body ?? {}) as { content: SiteSectionsMap[typeof key] }
    db.siteSections[key] = cloneValue(body.content) as never
    appendAuditLog(
      db,
      staff,
      'SITE_SECTION_UPDATED',
      'site_section',
      key,
      `بخش ${key} ویرایش شد`
    )
    saveMockDb()
    return { key, content: cloneValue(db.siteSections[key]) }
  }

  if (subpath === '/media-assets/') {
    if (method === 'GET') {
      const kind = options.query?.kind as MediaAssetKind | undefined
      const items = db.mediaAssets.filter(a => !kind || a.kind === kind)
      return cloneValue(items)
    }
    if (method === 'POST') {
      let kind: MediaAssetKind = 'gallery'
      let title = 'تصویر جدید'
      let altText = ''
      let fileUrl = '/img/placeholder.webp'

      if (options.body instanceof FormData) {
        const rawKind = options.body.get('kind')
        if (rawKind === 'logo' || rawKind === 'banner' || rawKind === 'gallery') {
          kind = rawKind
        }
        const rawTitle = options.body.get('title')
        if (typeof rawTitle === 'string' && rawTitle.trim()) title = rawTitle.trim()
        const rawAlt = options.body.get('alt_text')
        if (typeof rawAlt === 'string') altText = rawAlt.trim()
        const rawFile = options.body.get('file')
        if (rawFile instanceof File) {
          fileUrl = await fileToDataUrl(rawFile)
        }
      }

      const created: MediaAssetAdmin = {
        id: allocateId(db),
        kind,
        title,
        alt_text: altText,
        file: fileUrl,
        webp_file: fileUrl,
        created_at: new Date().toISOString(),
      }
      db.mediaAssets.unshift(created)
      saveMockDb()
      return cloneValue(created)
    }
  }

  const mediaMatch = subpath.match(/^\/media-assets\/(\d+)\/$/)
  if (mediaMatch) {
    const id = Number(mediaMatch[1])
    const index = db.mediaAssets.findIndex(a => a.id === id)
    if (index === -1) apiNotFound('فایل رسانه یافت نشد.')
    const asset = db.mediaAssets[index]!

    if (method === 'PATCH') {
      const body = (options.body ?? {}) as { title?: string; alt_text?: string }
      if (body.title !== undefined) asset.title = body.title
      if (body.alt_text !== undefined) asset.alt_text = body.alt_text
      saveMockDb()
      return cloneValue(asset)
    }

    if (method === 'DELETE') {
      db.mediaAssets.splice(index, 1)
      saveMockDb()
      return undefined
    }
  }

  apiNotFound()
}
