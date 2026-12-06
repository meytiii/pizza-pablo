export type ApiArea = 'storefront' | 'backoffice'

export interface ApiRuntimeConfig {
  baseURL: string
  mockApi: boolean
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
  const mockApiFlag = toBool(config.public.mockApi)
  const mockPayment = toBool(config.public.mockPayment)
  const mockOtp = toBool(config.public.mockOtp)

  if (isProduction && (mockApiFlag || mockPayment || mockOtp)) {
    throw new Error(
      'Refusing to start: a mock API, payment, or OTP flag is enabled in a production build.'
    )
  }

  const mockApi = import.meta.dev ? mockApiFlag : false

  if (!baseURL && !mockApi) {
    throw new Error(
      'API base URL is not configured. Set NUXT_PUBLIC_API_BASE.'
    )
  }

  return { baseURL, mockApi, mockPayment, mockOtp, isProduction }
}

export function apiBaseURL(): string {
  return apiRuntimeConfig().baseURL
}
