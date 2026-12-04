import { apiRequest, compactQuery } from '~/api/client'
import type {
  FavoriteProductResponse,
  LuckyWheelResponse,
  ProductDetailPublic,
  ProductListResponse,
  ProductSearchParams,
  ProductSuggestionsResponse,
  ProductSummaryPublic,
  StorefrontMenuResponse,
  UpsellResponse,
} from '~/types'

const BASE = '/api/v1/storefront/catalog'
const PAGE_SIZE = 100

export const catalogService = {
  getMenu(): Promise<StorefrontMenuResponse> {
    return apiRequest<StorefrontMenuResponse>(`${BASE}/menu/`, { auth: false })
  },

  getProducts(params: ProductSearchParams = {}): Promise<ProductListResponse> {
    return apiRequest<ProductListResponse>(`${BASE}/products/`, {
      auth: false,
      query: compactQuery({
        q: params.q,
        category: params.category,
        min_price: params.min_price,
        max_price: params.max_price,
        available: params.available,
        discount: params.discount,
        is_main_dish: params.is_main_dish,
        sort: params.sort,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },

  async getAllProducts(params: ProductSearchParams = {}): Promise<ProductSummaryPublic[]> {
    const collected: ProductSummaryPublic[] = []
    let offset = 0
    for (;;) {
      const page = await catalogService.getProducts({
        ...params,
        limit: PAGE_SIZE,
        offset,
      })
      collected.push(...page.results)
      if (!page.next || page.results.length === 0) return collected
      offset += page.results.length
    }
  },

  getSuggestions(q = '', limit = 5): Promise<ProductSuggestionsResponse> {
    return apiRequest<ProductSuggestionsResponse>(`${BASE}/suggestions/`, {
      auth: false,
      query: compactQuery({ q, limit }),
    })
  },

  getUpsell(): Promise<UpsellResponse> {
    return apiRequest<UpsellResponse>(`${BASE}/upsell/`, { auth: false })
  },

  getProductBySlug(slug: string): Promise<ProductDetailPublic> {
    return apiRequest<ProductDetailPublic>(`${BASE}/products/${encodeURIComponent(slug)}/`, {
      auth: false,
    })
  },

  getLuckyWheel(categorySlug?: string): Promise<LuckyWheelResponse> {
    return apiRequest<LuckyWheelResponse>(`${BASE}/lucky-wheel/`, {
      auth: false,
      query: compactQuery({ category: categorySlug }),
    })
  },

  listFavorites(): Promise<ProductSummaryPublic[]> {
    return apiRequest<ProductSummaryPublic[]>(`${BASE}/favorites/`)
  },

  addFavorite(productId: number): Promise<FavoriteProductResponse> {
    return apiRequest<FavoriteProductResponse>(`${BASE}/products/${productId}/favorite/`, {
      method: 'POST',
    })
  },

  removeFavorite(productId: number): Promise<void> {
    return apiRequest<void>(`${BASE}/products/${productId}/favorite/`, {
      method: 'DELETE',
    })
  },
}
