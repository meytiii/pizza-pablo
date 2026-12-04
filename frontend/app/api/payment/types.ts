import type { PaymentPublic } from '~/types'

export type PaymentOutcome = 'OK' | 'NOK'

export interface PaymentInitiation {
  payment_url: string
  authority: string
  amount: number
}

export interface PaymentStatus {
  payment: PaymentPublic
  orderId: number | null
}

export interface PaymentCallbackResult {
  status: 'success' | 'failed'
  authority: string
  orderId: number | null
}

export interface PaymentProvider {
  initiate(orderId: number): Promise<PaymentInitiation>
  retry(orderId: number): Promise<PaymentInitiation>
  status(authority: string): Promise<PaymentStatus>
  verifyCallback(
    authority: string,
    outcome: PaymentOutcome
  ): Promise<PaymentCallbackResult>
}
