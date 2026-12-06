import { apiRuntimeConfig } from '~/api/config'
import { createMockPaymentProvider } from './mock'
import { createRealPaymentProvider } from './real'
import type { PaymentProvider } from './types'

let provider: PaymentProvider | null = null

export function paymentProvider(): PaymentProvider {
  if (!provider) {
    const config = apiRuntimeConfig()
    provider =
      config.mockPayment && !(import.meta.dev && config.mockApi)
        ? createMockPaymentProvider()
        : createRealPaymentProvider()
  }
  return provider
}

export type {
  PaymentCallbackResult,
  PaymentInitiation,
  PaymentOutcome,
  PaymentProvider,
  PaymentStatus,
} from './types'
