import type { DeliveryType, OrderStatus, PaymentMethod, PaymentStatus } from '~/types'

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

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'در انتظار پرداخت',
  PROCESSING: 'در حال آماده‌سازی',
  READY: 'آماده تحویل',
  COMPLETED: 'تکمیل شده',
  CANCELED: 'لغو شده',
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  UNPAID: 'پرداخت‌نشده',
  PAID: 'پرداخت‌شده',
  AWAITING_REFUND: 'در انتظار عودت',
  REFUNDED: 'عودت شده',
}
