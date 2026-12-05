import type { PaymentPublic } from '~/types'
import { ordersService } from '~/api/services/storefront/orders'
import type {
  PaymentCallbackResult,
  PaymentInitiation,
  PaymentOutcome,
  PaymentProvider,
  PaymentStatus,
} from './types'

const STORAGE_KEY = 'pizza_pablo_mock_payments_v1'

interface MockPaymentRecord {
  orderId: number
  amount: number
  status: PaymentPublic['status']
  ref_id: string
  verified_at: string | null
  created_at: string
}

function readStore(): Record<string, MockPaymentRecord> {
  if (!import.meta.client) return {}
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, MockPaymentRecord>) : {}
  } catch {
    return {}
  }
}

function writeStore(store: Record<string, MockPaymentRecord>): void {
  if (!import.meta.client) return
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

function newAuthority(): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}${Math.floor(Math.random() * 1000)}`
  return `MOCK${random.slice(0, 32)}`
}

function toPublic(authority: string, record: MockPaymentRecord): PaymentPublic {
  return {
    id: Number.parseInt(authority.slice(4, 12), 16) || 1,
    order_id: record.orderId,
    amount: record.amount,
    status: record.status,
    ref_id: record.ref_id,
    verified_at: record.verified_at,
    created_at: record.created_at,
  }
}

export function createMockPaymentProvider(): PaymentProvider {
  async function initiate(orderId: number): Promise<PaymentInitiation> {
    const order = await ordersService.getOrder(orderId)
    const authority = newAuthority()
    const store = readStore()
    store[authority] = {
      orderId,
      amount: order.total_amount,
      status: 'PENDING',
      ref_id: '',
      verified_at: null,
      created_at: new Date().toISOString(),
    }
    writeStore(store)
    return {
      payment_url: `/payment/gateway?authority=${encodeURIComponent(authority)}&order_id=${orderId}`,
      authority,
      amount: order.total_amount,
    }
  }

  return {
    initiate,
    retry: initiate,

    async status(authority: string): Promise<PaymentStatus> {
      const record = readStore()[authority]
      if (!record) {
        throw new Error('تراکنش مورد نظر یافت نشد.')
      }
      return { payment: toPublic(authority, record), orderId: record.orderId }
    },

    async verifyCallback(
      authority: string,
      outcome: PaymentOutcome
    ): Promise<PaymentCallbackResult> {
      const store = readStore()
      const record = store[authority]
      if (!record) {
        throw new Error('تراکنش مورد نظر یافت نشد.')
      }
      record.status = outcome === 'OK' ? 'SUCCEEDED' : 'FAILED'
      record.verified_at = outcome === 'OK' ? new Date().toISOString() : null
      record.ref_id = outcome === 'OK' ? String(Date.now()).slice(-10) : ''
      writeStore(store)
      return {
        status: outcome === 'OK' ? 'success' : 'failed',
        authority,
        orderId: record.orderId,
      }
    },
  }
}
