import { apiRequest, compactQuery } from '~/api/client'
import type { SalesAnalyticsParams, SalesAnalyticsResponse } from '~/types'

const BASE = '/api/v1/backoffice/analytics'

export const analyticsService = {
  getSales(params: SalesAnalyticsParams = {}): Promise<SalesAnalyticsResponse> {
    return apiRequest<SalesAnalyticsResponse>(`${BASE}/sales/`, {
      area: 'backoffice',
      query: compactQuery({
        period: params.period,
        date_from: params.date_from,
        date_to: params.date_to,
      }),
    })
  },
}
