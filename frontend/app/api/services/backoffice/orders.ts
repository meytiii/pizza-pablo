import { apiRequest, compactQuery } from '~/api/client'
import type {
  LiveOrderBackoffice,
  OrderBackofficeListParams,
  OrderDetailBackoffice,
  OrderListBackoffice,
  OrderReceipt,
  PaginatedResponse,
  PosOrderCreatePayload,
  RecordRefundPayload,
} from '~/types'

const BASE = '/api/v1/backoffice/orders'

export const backofficeOrdersService = {
  getLiveOrders(): Promise<LiveOrderBackoffice[]> {
    return apiRequest<LiveOrderBackoffice[]>(`${BASE}/live/`, { area: 'backoffice' })
  },

  listOrders(
    params: OrderBackofficeListParams = {}
  ): Promise<PaginatedResponse<OrderListBackoffice>> {
    return apiRequest<PaginatedResponse<OrderListBackoffice>>(`${BASE}/`, {
      area: 'backoffice',
      query: compactQuery({
        status: params.status,
        payment_status: params.payment_status,
        delivery_type: params.delivery_type,
        payment_method: params.payment_method,
        search: params.search,
        date_from: params.date_from,
        date_to: params.date_to,
        customer_id: params.customer_id,
        cancellation_requested: params.cancellation_requested,
        is_printed: params.is_printed,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },

  getOrder(orderId: number): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/${orderId}/`, { area: 'backoffice' })
  },

  createPosOrder(payload: PosOrderCreatePayload): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/pos/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  getReceipt(orderId: number): Promise<OrderReceipt> {
    return apiRequest<OrderReceipt>(`${BASE}/${orderId}/receipt/`, { area: 'backoffice' })
  },

  markPrinted(orderId: number): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/${orderId}/mark-printed/`, {
      area: 'backoffice',
      method: 'POST',
    })
  },

  markReady(orderId: number): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/${orderId}/mark-ready/`, {
      area: 'backoffice',
      method: 'POST',
    })
  },

  markCompleted(orderId: number): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/${orderId}/mark-completed/`, {
      area: 'backoffice',
      method: 'POST',
    })
  },

  updatePrepTime(orderId: number, prepTimeMinutes: number): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/${orderId}/prep-time/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: { prep_time_minutes: prepTimeMinutes },
    })
  },

  cancelOrder(orderId: number, reason = ''): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/${orderId}/cancel/`, {
      area: 'backoffice',
      method: 'POST',
      body: { reason },
    })
  },

  rejectCancellation(orderId: number, reason = ''): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/${orderId}/reject-cancellation/`, {
      area: 'backoffice',
      method: 'POST',
      body: { reason },
    })
  },

  recordRefund(
    orderId: number,
    payload: RecordRefundPayload
  ): Promise<OrderDetailBackoffice> {
    return apiRequest<OrderDetailBackoffice>(`${BASE}/${orderId}/refund/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },
}
