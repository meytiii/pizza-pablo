import { paymentProvider } from '~/api/payment'
import type {
  PaymentCallbackResult,
  PaymentInitiation,
  PaymentOutcome,
  PaymentStatus,
} from '~/api/payment'

export const paymentsService = {
  requestPayment(orderId: number): Promise<PaymentInitiation> {
    return paymentProvider().initiate(orderId)
  },

  retryPayment(orderId: number): Promise<PaymentInitiation> {
    return paymentProvider().retry(orderId)
  },

  getPaymentStatus(authority: string): Promise<PaymentStatus> {
    return paymentProvider().status(authority)
  },

  verifyCallback(
    authority: string,
    outcome: PaymentOutcome
  ): Promise<PaymentCallbackResult> {
    return paymentProvider().verifyCallback(authority, outcome)
  },
}
