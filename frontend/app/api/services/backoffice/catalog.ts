import { apiRequest, compactQuery } from '~/api/client'
import { dataUrlToFile } from '~/api/media'
import type {
  AddOnAdmin,
  AddOnWritePayload,
  AddonLinkInput,
  CategoryAdmin,
  CategoryWritePayload,
  PaginatedResponse,
  ProductAdmin,
  ProductDetailAdmin,
  ProductWritePayload,
} from '~/types'

const BASE = '/api/v1/backoffice/catalog'

export interface ProductListParams {
  category_id?: number
  status?: string
  is_main_dish?: boolean
  search?: string
  limit?: number
  offset?: number
}

async function uploadImage<T>(path: string, dataUrl: string, filename: string): Promise<T> {
  const form = new FormData()
  form.append('image', dataUrlToFile(dataUrl, filename))
  return apiRequest<T>(path, {
    area: 'backoffice',
    method: 'POST',
    body: form,
  })
}

export const backofficeCatalogService = {
  listCategories(isActive?: boolean): Promise<PaginatedResponse<CategoryAdmin>> {
    return apiRequest<PaginatedResponse<CategoryAdmin>>(`${BASE}/categories/`, {
      area: 'backoffice',
      query: compactQuery({ is_active: isActive, limit: 100 }),
    })
  },

  createCategory(payload: CategoryWritePayload): Promise<CategoryAdmin> {
    return apiRequest<CategoryAdmin>(`${BASE}/categories/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  updateCategory(
    id: number,
    payload: Partial<CategoryWritePayload>
  ): Promise<CategoryAdmin> {
    return apiRequest<CategoryAdmin>(`${BASE}/categories/${id}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  deleteCategory(id: number): Promise<void> {
    return apiRequest<void>(`${BASE}/categories/${id}/`, {
      area: 'backoffice',
      method: 'DELETE',
    })
  },

  listAddOns(isAvailable?: boolean): Promise<PaginatedResponse<AddOnAdmin>> {
    return apiRequest<PaginatedResponse<AddOnAdmin>>(`${BASE}/addons/`, {
      area: 'backoffice',
      query: compactQuery({ is_available: isAvailable, limit: 100 }),
    })
  },

  createAddOn(payload: AddOnWritePayload): Promise<AddOnAdmin> {
    return apiRequest<AddOnAdmin>(`${BASE}/addons/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  updateAddOn(id: number, payload: Partial<AddOnWritePayload>): Promise<AddOnAdmin> {
    return apiRequest<AddOnAdmin>(`${BASE}/addons/${id}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  deleteAddOn(id: number): Promise<void> {
    return apiRequest<void>(`${BASE}/addons/${id}/`, {
      area: 'backoffice',
      method: 'DELETE',
    })
  },

  listProducts(params: ProductListParams = {}): Promise<PaginatedResponse<ProductAdmin>> {
    return apiRequest<PaginatedResponse<ProductAdmin>>(`${BASE}/products/`, {
      area: 'backoffice',
      query: compactQuery({
        category_id: params.category_id,
        status: params.status,
        is_main_dish: params.is_main_dish,
        search: params.search,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },

  getProduct(id: number): Promise<ProductDetailAdmin> {
    return apiRequest<ProductDetailAdmin>(`${BASE}/products/${id}/`, {
      area: 'backoffice',
    })
  },

  async createProduct(
    payload: ProductWritePayload,
    imageDataUrl?: string
  ): Promise<ProductDetailAdmin> {
    const created = await apiRequest<ProductDetailAdmin>(`${BASE}/products/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
    if (imageDataUrl) {
      return uploadImage<ProductDetailAdmin>(
        `${BASE}/products/${created.id}/image/`,
        imageDataUrl,
        'product.webp'
      )
    }
    return created
  },

  async updateProduct(
    id: number,
    payload: Partial<ProductWritePayload>,
    imageDataUrl?: string
  ): Promise<ProductDetailAdmin> {
    const updated = await apiRequest<ProductDetailAdmin>(`${BASE}/products/${id}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
    if (imageDataUrl) {
      return uploadImage<ProductDetailAdmin>(
        `${BASE}/products/${id}/image/`,
        imageDataUrl,
        'product.webp'
      )
    }
    return updated
  },

  async uploadCategoryImage(id: number, imageDataUrl: string): Promise<CategoryAdmin> {
    return uploadImage<CategoryAdmin>(
      `${BASE}/categories/${id}/image/`,
      imageDataUrl,
      'category.webp'
    )
  },

  setProductAddons(id: number, addons: AddonLinkInput[]): Promise<ProductDetailAdmin> {
    return apiRequest<ProductDetailAdmin>(`${BASE}/products/${id}/addons/`, {
      area: 'backoffice',
      method: 'PUT',
      body: { addons },
    })
  },

  deleteProduct(id: number): Promise<void> {
    return apiRequest<void>(`${BASE}/products/${id}/`, {
      area: 'backoffice',
      method: 'DELETE',
    })
  },
}
