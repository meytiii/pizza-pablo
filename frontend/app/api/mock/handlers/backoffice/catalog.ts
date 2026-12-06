import type { ApiRequestOptions } from '~/api/client'
import type {
  AddonLinkInput,
  AddOnWritePayload,
  CategoryWritePayload,
  ProductAddOnAdmin,
  ProductWritePayload,
} from '~/types'
import {
  allocateId,
  getMockDb,
  requireCurrentStaff,
  saveMockDb,
  toProductAdmin,
  toProductDetailAdmin,
} from '../../db'
import type { MockProductRecord } from '../../seed'
import {
  apiBadRequest,
  apiNotFound,
  cloneValue,
  fileToDataUrl,
  paginateList,
} from '../../helpers'
import { appendAuditLog } from './auth'

function computeDiscountPercent(price: number, compareAt: number | null): number {
  if (!compareAt || compareAt <= price || compareAt <= 0) return 0
  return Math.round(((compareAt - price) / compareAt) * 100)
}

function buildProductAddons(
  db: ReturnType<typeof getMockDb>,
  links: AddonLinkInput[]
): ProductAddOnAdmin[] {
  const result: ProductAddOnAdmin[] = []
  for (const link of links) {
    const addon = db.addons.find(a => a.id === link.addon_id)
    if (!addon) continue
    result.push({
      addon_id: addon.id,
      name: addon.name,
      price: addon.price,
      is_available: addon.is_available,
      min_quantity: link.min_quantity,
      max_quantity: link.max_quantity,
    })
  }
  return result
}

async function extractUploadedImage(options: ApiRequestOptions): Promise<string> {
  if (options.body instanceof FormData) {
    const file = options.body.get('image')
    if (file instanceof File) {
      return fileToDataUrl(file)
    }
  }
  return '/img/placeholder.webp'
}

export async function handleBackofficeCatalog(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const staff = requireCurrentStaff(db)
  const query = options.query ?? {}

  if (subpath === '/categories/' && method === 'GET') {
    let list = [...db.categories].sort((a, b) => a.display_order - b.display_order)
    if (query.is_active !== undefined && query.is_active !== '') {
      const active = String(query.is_active) === 'true' || query.is_active === true
      list = list.filter(c => c.is_active === active)
    }
    return paginateList(list, query)
  }

  if (subpath === '/categories/' && method === 'POST') {
    const body = (options.body ?? {}) as CategoryWritePayload
    if (!body.name?.trim() || !body.slug?.trim()) {
      apiBadRequest('نام و اسلاگ دسته‌بندی الزامی است.')
    }
    const now = new Date().toISOString()
    const created = {
      id: allocateId(db),
      name: body.name.trim(),
      slug: body.slug.trim(),
      description: body.description?.trim() ?? '',
      image_url: '/svg/food.svg',
      webp_image_url: '/svg/food.svg',
      display_order: body.display_order ?? db.categories.length + 1,
      is_active: body.is_active ?? true,
      created_at: now,
      updated_at: now,
    }
    db.categories.push(created)
    appendAuditLog(db, staff, 'CATEGORY_CREATED', 'category', created.id, `دسته‌بندی ${created.name} ایجاد شد`)
    saveMockDb()
    return cloneValue(created)
  }

  const catImgMatch = subpath.match(/^\/categories\/(\d+)\/image\/$/)
  if (catImgMatch && method === 'POST') {
    const id = Number(catImgMatch[1])
    const cat = db.categories.find(c => c.id === id)
    if (!cat) apiNotFound('دسته‌بندی یافت نشد.')
    const dataUrl = await extractUploadedImage(options)
    cat.image_url = dataUrl
    cat.webp_image_url = dataUrl
    cat.updated_at = new Date().toISOString()
    saveMockDb()
    return cloneValue(cat)
  }

  const catMatch = subpath.match(/^\/categories\/(\d+)\/$/)
  if (catMatch) {
    const id = Number(catMatch[1])
    const index = db.categories.findIndex(c => c.id === id)
    if (index === -1) apiNotFound('دسته‌بندی یافت نشد.')
    const cat = db.categories[index]!

    if (method === 'PATCH') {
      const body = (options.body ?? {}) as Partial<CategoryWritePayload>
      if (body.name !== undefined) cat.name = body.name
      if (body.slug !== undefined) cat.slug = body.slug
      if (body.description !== undefined) cat.description = body.description
      if (body.display_order !== undefined) cat.display_order = body.display_order
      if (body.is_active !== undefined) cat.is_active = body.is_active
      cat.updated_at = new Date().toISOString()
      saveMockDb()
      return cloneValue(cat)
    }

    if (method === 'DELETE') {
      db.categories.splice(index, 1)
      saveMockDb()
      return undefined
    }
  }

  if (subpath === '/addons/' && method === 'GET') {
    let list = [...db.addons]
    if (query.is_available !== undefined && query.is_available !== '') {
      const avail = String(query.is_available) === 'true' || query.is_available === true
      list = list.filter(a => a.is_available === avail)
    }
    return paginateList(list, query)
  }

  if (subpath === '/addons/' && method === 'POST') {
    const body = (options.body ?? {}) as AddOnWritePayload
    if (!body.name?.trim()) apiBadRequest('نام افزودنی الزامی است.')
    const now = new Date().toISOString()
    const created = {
      id: allocateId(db),
      name: body.name.trim(),
      price: Number(body.price) || 0,
      is_available: body.is_available ?? true,
      created_at: now,
      updated_at: now,
    }
    db.addons.push(created)
    saveMockDb()
    return cloneValue(created)
  }

  const addonMatch = subpath.match(/^\/addons\/(\d+)\/$/)
  if (addonMatch) {
    const id = Number(addonMatch[1])
    const index = db.addons.findIndex(a => a.id === id)
    if (index === -1) apiNotFound('افزودنی یافت نشد.')
    const addon = db.addons[index]!

    if (method === 'PATCH') {
      const body = (options.body ?? {}) as Partial<AddOnWritePayload>
      if (body.name !== undefined) addon.name = body.name
      if (body.price !== undefined) addon.price = Number(body.price)
      if (body.is_available !== undefined) addon.is_available = body.is_available
      addon.updated_at = new Date().toISOString()
      for (const product of db.products) {
        for (const link of product.addons) {
          if (link.addon_id === id) {
            link.name = addon.name
            link.price = addon.price
            link.is_available = addon.is_available
          }
        }
      }
      saveMockDb()
      return cloneValue(addon)
    }

    if (method === 'DELETE') {
      db.addons.splice(index, 1)
      for (const product of db.products) {
        product.addons = product.addons.filter(a => a.addon_id !== id)
      }
      saveMockDb()
      return undefined
    }
  }

  if (subpath === '/products/' && method === 'GET') {
    let list = [...db.products]
    if (query.category_id) {
      list = list.filter(p => p.category_id === Number(query.category_id))
    }
    if (query.status) {
      list = list.filter(p => p.status === String(query.status))
    }
    if (query.is_main_dish !== undefined && query.is_main_dish !== '') {
      const main = String(query.is_main_dish) === 'true' || query.is_main_dish === true
      list = list.filter(p => p.is_main_dish === main)
    }
    if (query.search) {
      const q = String(query.search).toLowerCase()
      list = list.filter(p => p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q))
    }
    list.sort((a, b) => a.display_order - b.display_order)
    return paginateList(
      list.map(p => toProductAdmin(db, p)),
      query
    )
  }

  if (subpath === '/products/' && method === 'POST') {
    const body = (options.body ?? {}) as ProductWritePayload
    if (!body.name?.trim() || !body.slug?.trim()) {
      apiBadRequest('نام و اسلاگ محصول الزامی است.')
    }
    const now = new Date().toISOString()
    const compareAt = body.compare_at_price ?? null
    const price = Number(body.price) || 0
    const created: MockProductRecord = {
      id: allocateId(db),
      category_id: Number(body.category_id) || db.categories[0]?.id || 1,
      name: body.name.trim(),
      slug: body.slug.trim(),
      description: body.description?.trim() ?? '',
      image_url: '/img/placeholder.webp',
      webp_image_url: '/img/placeholder.webp',
      price,
      compare_at_price: compareAt,
      discount_percent: computeDiscountPercent(price, compareAt),
      status: body.status ?? 'AVAILABLE',
      is_main_dish: body.is_main_dish ?? true,
      prep_time_minutes: body.prep_time_minutes ?? 15,
      display_order: body.display_order ?? db.products.length + 1,
      created_at: now,
      updated_at: now,
      addons: buildProductAddons(db, body.addons ?? []),
    }
    db.products.push(created)
    appendAuditLog(db, staff, 'PRODUCT_CREATED', 'product', created.id, `محصول ${created.name} ایجاد شد`)
    saveMockDb()
    return cloneValue(toProductDetailAdmin(db, created))
  }

  const prodImgMatch = subpath.match(/^\/products\/(\d+)\/image\/$/)
  if (prodImgMatch && method === 'POST') {
    const id = Number(prodImgMatch[1])
    const product = db.products.find(p => p.id === id)
    if (!product) apiNotFound('محصول یافت نشد.')
    const dataUrl = await extractUploadedImage(options)
    product.image_url = dataUrl
    product.webp_image_url = dataUrl
    product.updated_at = new Date().toISOString()
    saveMockDb()
    return cloneValue(toProductDetailAdmin(db, product))
  }

  const prodAddonsMatch = subpath.match(/^\/products\/(\d+)\/addons\/$/)
  if (prodAddonsMatch && method === 'PUT') {
    const id = Number(prodAddonsMatch[1])
    const product = db.products.find(p => p.id === id)
    if (!product) apiNotFound('محصول یافت نشد.')
    const body = (options.body ?? {}) as { addons?: AddonLinkInput[] }
    product.addons = buildProductAddons(db, body.addons ?? [])
    product.updated_at = new Date().toISOString()
    saveMockDb()
    return cloneValue(toProductDetailAdmin(db, product))
  }

  const prodMatch = subpath.match(/^\/products\/(\d+)\/$/)
  if (prodMatch) {
    const id = Number(prodMatch[1])
    const index = db.products.findIndex(p => p.id === id)
    if (index === -1) apiNotFound('محصول یافت نشد.')
    const product = db.products[index]!

    if (method === 'GET') {
      return cloneValue(toProductDetailAdmin(db, product))
    }

    if (method === 'PATCH') {
      const body = (options.body ?? {}) as Partial<ProductWritePayload>
      if (body.name !== undefined) product.name = body.name
      if (body.slug !== undefined) product.slug = body.slug
      if (body.category_id !== undefined) product.category_id = Number(body.category_id)
      if (body.description !== undefined) product.description = body.description
      if (body.price !== undefined) product.price = Number(body.price)
      if (body.compare_at_price !== undefined) product.compare_at_price = body.compare_at_price
      product.discount_percent = computeDiscountPercent(
        product.price,
        product.compare_at_price
      )
      if (body.status !== undefined) product.status = body.status
      if (body.is_main_dish !== undefined) product.is_main_dish = body.is_main_dish
      if (body.prep_time_minutes !== undefined) {
        product.prep_time_minutes = Number(body.prep_time_minutes)
      }
      if (body.display_order !== undefined) product.display_order = Number(body.display_order)
      if (body.addons !== undefined) product.addons = buildProductAddons(db, body.addons)
      product.updated_at = new Date().toISOString()
      saveMockDb()
      return cloneValue(toProductDetailAdmin(db, product))
    }

    if (method === 'DELETE') {
      db.products.splice(index, 1)
      saveMockDb()
      return undefined
    }
  }

  apiNotFound()
}
