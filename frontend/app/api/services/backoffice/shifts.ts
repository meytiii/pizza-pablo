import { apiRequest, compactQuery } from '~/api/client'
import type {
  CashShiftAdmin,
  CashShiftListParams,
  CurrentCashShiftResponse,
  PaginatedResponse,
  ShiftClosePayload,
  ShiftOpenPayload,
} from '~/types'

const BASE = '/api/v1/backoffice/shifts'

export const shiftService = {
  open(payload: ShiftOpenPayload = {}): Promise<CashShiftAdmin> {
    return apiRequest<CashShiftAdmin>(`${BASE}/open/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  getCurrent(): Promise<CurrentCashShiftResponse> {
    return apiRequest<CurrentCashShiftResponse>(`${BASE}/current/`, {
      area: 'backoffice',
    })
  },

  close(payload: ShiftClosePayload): Promise<CashShiftAdmin> {
    return apiRequest<CashShiftAdmin>(`${BASE}/close/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  list(params: CashShiftListParams = {}): Promise<PaginatedResponse<CashShiftAdmin>> {
    return apiRequest<PaginatedResponse<CashShiftAdmin>>(`${BASE}/`, {
      area: 'backoffice',
      query: compactQuery({
        status: params.status,
        date_from: params.date_from,
        date_to: params.date_to,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },

  get(id: number): Promise<CashShiftAdmin> {
    return apiRequest<CashShiftAdmin>(`${BASE}/${id}/`, { area: 'backoffice' })
  },
}
