import { apiRequest, compactQuery } from '~/api/client'
import type {
  ExpenseAdmin,
  ExpenseListParams,
  ExpenseListResponse,
  ExpenseWritePayload,
} from '~/types'

const BASE = '/api/v1/backoffice/expenses'

export const expenseService = {
  list(params: ExpenseListParams = {}): Promise<ExpenseListResponse> {
    return apiRequest<ExpenseListResponse>(`${BASE}/`, {
      area: 'backoffice',
      query: compactQuery({
        category: params.category,
        search: params.search,
        date_from: params.date_from,
        date_to: params.date_to,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },

  get(id: number): Promise<ExpenseAdmin> {
    return apiRequest<ExpenseAdmin>(`${BASE}/${id}/`, { area: 'backoffice' })
  },

  create(payload: ExpenseWritePayload): Promise<ExpenseAdmin> {
    return apiRequest<ExpenseAdmin>(`${BASE}/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  update(id: number, payload: Partial<ExpenseWritePayload>): Promise<ExpenseAdmin> {
    return apiRequest<ExpenseAdmin>(`${BASE}/${id}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  delete(id: number): Promise<void> {
    return apiRequest<void>(`${BASE}/${id}/`, {
      area: 'backoffice',
      method: 'DELETE',
    })
  },
}
