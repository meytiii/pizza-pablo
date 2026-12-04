import { apiRequest, compactQuery } from '~/api/client'
import type { PaginatedResponse, PaymentBackoffice } from '~/types'

const BASE = '/api/v1/backoffice/orders'

export const backofficePaymentsService = {
  listOrderPayments(
    orderId: number,
    params: { limit?: number; offset?: number } = {}
  ): Promise<PaginatedResponse<PaymentBackoffice>> {
    return apiRequest<PaginatedResponse<PaymentBackoffice>>(
      `${BASE}/${orderId}/payments/`,
      {
        area: 'backoffice',
        query: compactQuery({ limit: params.limit, offset: params.offset }),
      }
    )
  },
}
