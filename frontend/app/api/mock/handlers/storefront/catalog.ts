import type { ApiRequestOptions } from '~/api/client'
import type {
  LuckyWheelProduct,
  MenuCategoryPublic,
  ProductSortChoice,
  UpsellProductPublic,
} from '~/types'
import {
  findCategory,
  getMockDb,
  requireCurrentCustomer,
  saveMockDb,
  toMenuProductPublic,
  toProductDetailPublic,
  toProductSummaryPublic,
} from '../../db'
import { apiNotFound, cloneValue, paginateList } from '../../helpers'

function toBoolParam(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value === 'boolean') return value
  return String(value).toLowerCase() === 'true'
}

export async function handleStorefrontCatalog(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const query = options.query ?? {}

  if (subpath === '/menu/' && method === 'GET') {
    const categories: MenuCategoryPublic[] = db.categories
      .filter(c => c.is_active)
      .sort((a, b) => a.display_order - b.display_order)
      .map(c => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        image_url: c.image_url,
        products: db.products
          .filter(p => p.category_id === c.id && p.status !== 'HIDDEN')
          .sort((a, b) => a.display_order - b.display_order)
          .map(toMenuProductPublic),
      }))
    return cloneValue({ categories })
  }

  if (subpath === '/products/' && method === 'GET') {
    const q = String(query.q ?? '').trim().toLowerCase()
    const categorySlug = String(query.category ?? '').trim()
    const minPrice = query.min_price !== undefined ? Number(query.min_price) : undefined
    const maxPrice = query.max_price !== undefined ? Number(query.max_price) : undefined
    const available = toBoolParam(query.available)
    const discount = toBoolParam(query.discount)
    const isMainDish = toBoolParam(query.is_main_dish)
    const sort = (query.sort as ProductSortChoice | undefined) ?? 'default'

    let items = db.products.filter(p => p.status !== 'HIDDEN')

    if (q) {
      items = items.filter(
        p => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
      )
    }
    if (categorySlug) {
      items = items.filter(p => findCategory(db, p.category_id).slug === categorySlug)
    }
    if (minPrice !== undefined && Number.isFinite(minPrice)) {
      items = items.filter(p => p.price >= minPrice)
    }
    if (maxPrice !== undefined && Number.isFinite(maxPrice)) {
      items = items.filter(p => p.price <= maxPrice)
    }
    if (available === true) {
      items = items.filter(p => p.status === 'AVAILABLE')
    }
    if (discount === true) {
      items = items.filter(p => Boolean(p.compare_at_price && p.compare_at_price > p.price))
    }
    if (isMainDish !== undefined) {
      items = items.filter(p => p.is_main_dish === isMainDish)
    }

    items = [...items].sort((a, b) => {
      if (sort === 'price_asc') return a.price - b.price
      if (sort === 'price_desc') return b.price - a.price
      if (sort === 'newest') return b.id - a.id
      if (sort === 'oldest') return a.id - b.id
      return a.display_order - b.display_order
    })

    const summaries = items.map(p => toProductSummaryPublic(db, p))
    return {
      ...paginateList(summaries, query),
      did_you_mean: null,
    }
  }

  if (subpath === '/suggestions/' && method === 'GET') {
    const q = String(query.q ?? '').trim().toLowerCase()
    const limit = Math.max(1, Number(query.limit ?? 5))
    const matches = db.products
      .filter(p => p.status !== 'HIDDEN')
      .filter(p => !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
      .slice(0, limit)
      .map(p => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        compare_at_price: p.compare_at_price,
        discount_percent: p.discount_percent,
        status: p.status,
        image_url: p.image_url,
      }))
    return cloneValue({ results: matches, did_you_mean: null })
  }

  if (subpath === '/upsell/' && method === 'GET') {
    const products: UpsellProductPublic[] = db.products
      .filter(p => p.status === 'AVAILABLE' && !p.is_main_dish)
      .slice(0, 6)
      .map(p => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        compare_at_price: p.compare_at_price,
        discount_percent: p.discount_percent,
        status: p.status,
        image_url: p.image_url,
        category_id: p.category_id,
      }))
    return cloneValue({ products })
  }

  if (subpath === '/lucky-wheel/' && method === 'GET') {
    const categorySlug = String(query.category ?? '').trim()
    const products: LuckyWheelProduct[] = db.products
      .filter(p => p.status === 'AVAILABLE')
      .filter(p => !categorySlug || findCategory(db, p.category_id).slug === categorySlug)
      .map(p => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        category_id: p.category_id,
        image_url: p.image_url,
      }))
    return cloneValue({ products })
  }

  if (subpath === '/favorites/' && method === 'GET') {
    const customer = requireCurrentCustomer(db)
    const favs = db.products
      .filter(p => p.status !== 'HIDDEN' && customer.favoriteProductIds.includes(p.id))
      .map(p => toProductSummaryPublic(db, p))
    return cloneValue(favs)
  }

  const favMatch = subpath.match(/^\/products\/(\d+)\/favorite\/$/)
  if (favMatch) {
    const customer = requireCurrentCustomer(db)
    const productId = Number(favMatch[1])
    const exists = db.products.some(p => p.id === productId)
    if (!exists) apiNotFound('محصول یافت نشد.')

    if (method === 'POST') {
      if (!customer.favoriteProductIds.includes(productId)) {
        customer.favoriteProductIds.push(productId)
        saveMockDb()
      }
      return { product_id: productId, is_favorite: true }
    }
    if (method === 'DELETE') {
      customer.favoriteProductIds = customer.favoriteProductIds.filter(id => id !== productId)
      saveMockDb()
      return undefined
    }
  }

  const slugMatch = subpath.match(/^\/products\/([^/]+)\/$/)
  if (slugMatch && method === 'GET') {
    const slug = decodeURIComponent(slugMatch[1]!)
    const product = db.products.find(p => p.slug === slug && p.status !== 'HIDDEN')
    if (!product) apiNotFound('محصول مورد نظر یافت نشد.')
    return cloneValue(toProductDetailPublic(db, product))
  }

  apiNotFound()
}
