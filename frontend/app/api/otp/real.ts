import { apiRequest } from '~/api/client'
import type { OTPRequestResponse } from '~/types'
import type { OtpRequestResult, OtpService, OtpVerifyResult } from './types'

export function createRealOtpService(): OtpService {
  return {
    async requestCode(phone: string): Promise<OtpRequestResult> {
      const result = await apiRequest<OTPRequestResponse>(
        '/api/v1/storefront/auth/otp/request/',
        { method: 'POST', body: { phone } }
      )
      return {
        message: result.message,
        expires_in: result.expires_in,
        dev_code: result.dev_code ?? null,
      }
    },

    async verifyCode(phone: string, code: string): Promise<OtpVerifyResult> {
      return apiRequest<OtpVerifyResult>('/api/v1/storefront/auth/otp/verify/', {
        method: 'POST',
        body: { phone, code },
      })
    },
  }
}
