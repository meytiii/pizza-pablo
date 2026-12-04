import { apiRuntimeConfig } from '~/api/config'
import { createMockOtpService } from './mock'
import { createRealOtpService } from './real'
import type { OtpService } from './types'

let service: OtpService | null = null

export function otpService(): OtpService {
  if (!service) {
    service = apiRuntimeConfig().mockOtp
      ? createMockOtpService()
      : createRealOtpService()
  }
  return service
}

export type { OtpRequestResult, OtpService, OtpVerifyResult } from './types'
