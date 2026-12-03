import type { DeliveryType, PaymentMethod } from '~/types'

export const DELIVERY_TYPE_LABELS: Record<DeliveryType, string> = {
  DINE_IN: 'سالن (حضوری)',
  PICKUP: 'تحویل حضوری',
  DELIVERY: 'ارسال پیک',
}

export const DELIVERY_TYPE_SHORT_LABELS: Record<DeliveryType, string> = {
  DINE_IN: 'سالن',
  PICKUP: 'بیرون‌بر',
  DELIVERY: 'پیک',
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ONLINE: 'پرداخت آنلاین',
  CASH: 'نقدی',
  CARD_POS: 'کارت‌خوان حضوری',
}
