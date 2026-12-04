import { apiRequest } from '~/api/client'
import type { PaymentPublic } from '~/types'
import type {
  PaymentCallbackResult,
  PaymentInitiation,
  PaymentOutcome,
  PaymentProvider,
  PaymentStatus,
} from './types'

interface StartPaymentResponse {
  payment_url: string
  authority: string
  amount: number
}

export function createRealPaymentProvider(): PaymentProvider {
  async function start(path: string, orderId: number): Promise<PaymentInitiation> {
    return apiRequest<StartPaymentResponse>(path, {
      method: 'POST',
      body: { order_id: orderId },
    })
  }

  return {
    initiate: orderId => start('/api/v1/storefront/payments/request/', orderId),
    retry: orderId => start('/api/v1/storefront/payments/retry/', orderId),

    // TODO(backend C1): the status endpoint returns no order_id, so callers must
    // take it from the callback URL until PaymentPublicSerializer exposes it.
    async status(authority: string): Promise<PaymentStatus> {
      const payment = await apiRequest<PaymentPublic>(
        `/api/v1/storefront/payments/status/${encodeURIComponent(authority)}/`
      )
      return { payment, orderId: null }
    },

    async verifyCallback(
      authority: string,
      outcome: PaymentOutcome
    ): Promise<PaymentCallbackResult> {
      const payment = await apiRequest<PaymentPublic>(
        '/api/v1/storefront/payments/callback/',
        {
          query: { Authority: authority, Status: outcome, format: 'json' },
        }
      )
      return {
        status: payment.status === 'SUCCEEDED' ? 'success' : 'failed',
        authority,
        orderId: null,
      }
    },
  }
}
