import { apiRequest, compactQuery } from '~/api/client'
import type {
  OrderCreatePayload,
  OrderRead,
  OrderStreamToken,
  PaginatedResponse,
  PreviewRewardPayload,
  PreviewRewardResponse,
  ReorderResponse,
  ValidatePromoPayload,
  ValidatePromoResponse,
} from '~/types'

const BASE = '/api/v1/storefront/orders'

export const ordersService = {
  listOrders(limit = 20, offset = 0): Promise<PaginatedResponse<OrderRead>> {
    return apiRequest<PaginatedResponse<OrderRead>>(`${BASE}/`, {
      query: compactQuery({ limit, offset }),
    })
  },

  getOrder(orderId: number): Promise<OrderRead> {
    return apiRequest<OrderRead>(`${BASE}/${orderId}/`)
  },

  requestStreamToken(orderId: number): Promise<OrderStreamToken> {
    return apiRequest<OrderStreamToken>(`${BASE}/${orderId}/stream-token/`, {
      method: 'POST',
    })
  },

  validatePromo(payload: ValidatePromoPayload): Promise<ValidatePromoResponse> {
    return apiRequest<ValidatePromoResponse>(`${BASE}/validate-promo/`, {
      method: 'POST',
      body: payload,
    })
  },

  requestCancellation(orderId: number, reason = ''): Promise<OrderRead> {
    return apiRequest<OrderRead>(`${BASE}/${orderId}/request-cancellation/`, {
      method: 'POST',
      body: { reason },
    })
  },

  reorder(orderId: number): Promise<ReorderResponse> {
    return apiRequest<ReorderResponse>(`${BASE}/${orderId}/reorder/`, {
      method: 'POST',
    })
  },

  previewReward(payload: PreviewRewardPayload): Promise<PreviewRewardResponse> {
    return apiRequest<PreviewRewardResponse>(`${BASE}/preview-reward/`, {
      method: 'POST',
      body: payload,
    })
  },

  createOrder(payload: OrderCreatePayload): Promise<OrderRead> {
    return apiRequest<OrderRead>(`${BASE}/`, {
      method: 'POST',
      body: payload,
    })
  },
}
