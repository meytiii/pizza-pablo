import type { OTPVerifyResponse, CustomerProfile } from '~/types'

export interface OtpRequestResult {
  message: string
  expires_in: number
  dev_code: string | null
}

export interface OtpVerifyResult {
  user: CustomerProfile
  access: string
  refresh: string
}

export interface OtpService {
  requestCode(phone: string): Promise<OtpRequestResult>
  verifyCode(phone: string, code: string): Promise<OtpVerifyResult>
}

export type { OTPVerifyResponse }
