export type ApiArea = 'storefront' | 'backoffice'

export interface ApiRuntimeConfig {
  baseURL: string
  mockPayment: boolean
  mockOtp: boolean
  isProduction: boolean
}

function toBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase())
  }
  return false
}

export function apiRuntimeConfig(): ApiRuntimeConfig {
  const config = useRuntimeConfig()
  const rawBase = String(config.public.apiBase || '').trim()
  const baseURL = rawBase.replace(/\/+$/, '')
  const isProduction = import.meta.env.PROD
  const mockPayment = toBool(config.public.mockPayment)
  const mockOtp = toBool(config.public.mockOtp)

  if (!baseURL) {
    throw new Error(
      'API base URL is not configured. Set NUXT_PUBLIC_API_BASE.'
    )
  }

  if (isProduction && (mockPayment || mockOtp)) {
    throw new Error(
      'Refusing to start: a mock payment or OTP flag is enabled in a production build.'
    )
  }

  return { baseURL, mockPayment, mockOtp, isProduction }
}

export function apiBaseURL(): string {
  return apiRuntimeConfig().baseURL
}
