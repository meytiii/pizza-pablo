import type { CashShiftStatus, ExpenseCategory } from '~/types'

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  INGREDIENTS: 'مواد اولیه',
  SALARIES: 'حقوق پرسنل',
  DELIVERY: 'هزینه ارسال',
  RENT_UTILITIES: 'اجاره و قبوض',
  OTHER: 'سایر',
}

export const CASH_SHIFT_STATUS_LABELS: Record<CashShiftStatus, string> = {
  OPEN: 'باز',
  CLOSED: 'بسته',
}
