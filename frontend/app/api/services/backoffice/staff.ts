import { apiRequest, compactQuery } from '~/api/client'
import type {
  PaginatedResponse,
  StaffCreatePayload,
  StaffListParams,
  StaffListRow,
  StaffPasswordResetPayload,
  StaffUpdatePayload,
} from '~/types'

const BASE = '/api/v1/backoffice/staff'

export const staffService = {
  list(params: StaffListParams = {}): Promise<PaginatedResponse<StaffListRow>> {
    return apiRequest<PaginatedResponse<StaffListRow>>(`${BASE}/`, {
      area: 'backoffice',
      query: compactQuery({ limit: params.limit, offset: params.offset }),
    })
  },

  create(payload: StaffCreatePayload): Promise<StaffListRow> {
    return apiRequest<StaffListRow>(`${BASE}/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  update(staffId: number, payload: StaffUpdatePayload): Promise<StaffListRow> {
    return apiRequest<StaffListRow>(`${BASE}/${staffId}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  resetPassword(staffId: number, payload: StaffPasswordResetPayload): Promise<void> {
    return apiRequest<void>(`${BASE}/${staffId}/reset-password/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },
}
