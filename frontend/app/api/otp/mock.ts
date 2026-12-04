import { apiRequest } from '~/api/client'
import type { OTPRequestResponse } from '~/types'
import type { OtpRequestResult, OtpService, OtpVerifyResult } from './types'

// TODO(backend): a fixed development code cannot yield a real JWT, because
// verification happens in the backend against the code it stored in Redis.
// Mock mode therefore calls the real endpoints and only simulates delivery,
// which the backend already does when SMS_IR credentials are absent. The
// `dev_code` passthrough below lights up as soon as the backend echoes the
// generated code in DEBUG; until then the developer reads it from Redis.
export function createMockOtpService(): OtpService {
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
