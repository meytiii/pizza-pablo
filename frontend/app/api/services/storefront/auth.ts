import { apiRequest } from '~/api/client'
import { otpService } from '~/api/otp'
import { session } from '~/api/session'
import type {
  CustomerAddress,
  CustomerAddressPayload,
  CustomerProfile,
  CustomerProfileUpdatePayload,
  OTPRequestPayload,
  OTPRequestResponse,
  OTPVerifyPayload,
  OTPVerifyResponse,
  TokenRefreshResponse,
} from '~/types'

const BASE = '/api/v1/storefront/auth'

export const authService = {
  async requestOtp(payload: OTPRequestPayload): Promise<OTPRequestResponse> {
    const result = await otpService().requestCode(payload.phone)
    return {
      message: result.message,
      expires_in: result.expires_in,
      ...(result.dev_code ? { dev_code: result.dev_code } : {}),
    }
  },

  async verifyOtp(payload: OTPVerifyPayload): Promise<OTPVerifyResponse> {
    const result = await otpService().verifyCode(payload.phone, payload.code)
    session.setTokens(result.access, result.refresh)
    return result
  },

  async refreshToken(refresh: string): Promise<TokenRefreshResponse> {
    const result = await apiRequest<TokenRefreshResponse>(`${BASE}/token/refresh/`, {
      method: 'POST',
      body: { refresh },
    })
    session.setTokens(result.access, result.refresh ?? refresh)
    return result
  },

  async logout(): Promise<void> {
    const { refreshToken } = session.read()
    try {
      if (refreshToken) {
        await apiRequest<void>(`${BASE}/token/logout/`, {
          method: 'POST',
          body: { refresh: refreshToken },
        })
      }
    } finally {
      session.clearCustomer()
    }
  },

  me(): Promise<CustomerProfile> {
    return apiRequest<CustomerProfile>(`${BASE}/me/`)
  },

  updateMe(payload: CustomerProfileUpdatePayload): Promise<CustomerProfile> {
    return apiRequest<CustomerProfile>(`${BASE}/me/`, {
      method: 'PATCH',
      body: payload,
    })
  },

  listAddresses(): Promise<CustomerAddress[]> {
    return apiRequest<CustomerAddress[]>(`${BASE}/addresses/`)
  },

  createAddress(payload: CustomerAddressPayload): Promise<CustomerAddress> {
    return apiRequest<CustomerAddress>(`${BASE}/addresses/`, {
      method: 'POST',
      body: payload,
    })
  },

  setDefaultAddress(id: number): Promise<CustomerAddress> {
    return apiRequest<CustomerAddress>(`${BASE}/addresses/${id}/set-default/`, {
      method: 'POST',
    })
  },

  updateAddress(
    id: number,
    payload: Partial<CustomerAddressPayload>
  ): Promise<CustomerAddress> {
    return apiRequest<CustomerAddress>(`${BASE}/addresses/${id}/`, {
      method: 'PATCH',
      body: payload,
    })
  },

  deleteAddress(id: number): Promise<void> {
    return apiRequest<void>(`${BASE}/addresses/${id}/`, { method: 'DELETE' })
  },
}
