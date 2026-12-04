import { apiRequest, compactQuery } from '~/api/client'
import type {
  PaginatedResponse,
  PromoCodeAdmin,
  PromoCodeWritePayload,
} from '~/types'

const BASE = '/api/v1/backoffice/promo-codes'

export interface PromoCodeListParams {
  search?: string
  is_active?: boolean
  limit?: number
  offset?: number
}

export const promoCodeService = {
  listPromoCodes(
    params: PromoCodeListParams = {}
  ): Promise<PaginatedResponse<PromoCodeAdmin>> {
    return apiRequest<PaginatedResponse<PromoCodeAdmin>>(`${BASE}/`, {
      area: 'backoffice',
      query: compactQuery({
        search: params.search,
        is_active: params.is_active,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },

  getPromoCode(id: number): Promise<PromoCodeAdmin> {
    return apiRequest<PromoCodeAdmin>(`${BASE}/${id}/`, { area: 'backoffice' })
  },

  createPromoCode(payload: PromoCodeWritePayload): Promise<PromoCodeAdmin> {
    return apiRequest<PromoCodeAdmin>(`${BASE}/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  updatePromoCode(
    id: number,
    payload: Partial<PromoCodeWritePayload>
  ): Promise<PromoCodeAdmin> {
    return apiRequest<PromoCodeAdmin>(`${BASE}/${id}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  deletePromoCode(id: number): Promise<void> {
    return apiRequest<void>(`${BASE}/${id}/`, {
      area: 'backoffice',
      method: 'DELETE',
    })
  },
}
