import { apiRequest } from '~/api/client'
import { session } from '~/api/session'
import type {
  ChangePasswordPayload,
  StaffLoginPayload,
  StaffLoginResponse,
  StaffProfile,
} from '~/types'

const BASE = '/api/v1/backoffice/auth'

export const backofficeAuthService = {
  async login(payload: StaffLoginPayload): Promise<StaffLoginResponse> {
    const result = await apiRequest<StaffLoginResponse>(`${BASE}/login/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
    session.setCsrfToken(result.csrf_token)
    return result
  },

  async logout(): Promise<void> {
    try {
      await apiRequest<void>(`${BASE}/logout/`, {
        area: 'backoffice',
        method: 'POST',
      })
    } finally {
      session.clearBackoffice()
    }
  },

  me(): Promise<StaffProfile> {
    return apiRequest<StaffProfile>(`${BASE}/me/`, { area: 'backoffice' })
  },

  changePassword(payload: ChangePasswordPayload): Promise<void> {
    return apiRequest<void>(`${BASE}/change-password/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },
}
