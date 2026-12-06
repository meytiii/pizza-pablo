import type { ApiRequestOptions } from '~/api/client'
import type {
  ActiveCashShift,
  AnalyticsPeriod,
  CashShiftAdmin,
  DailyReconciliationResponse,
  ExpenseAdmin,
  ExpenseCategory,
  ExpensesByCategory,
  ExpenseWritePayload,
  PaymentMethodBreakdown,
  ProfitLossResponse,
  ProfitLossSeriesGranularity,
  ProfitLossSeriesPoint,
  ProfitLossSeriesResponse,
  ReconciliationOrderRow,
  SalesAnalyticsResponse,
  ShiftClosePayload,
  ShiftOpenPayload,
} from '~/types'
import { allocateId, getMockDb, requireCurrentStaff, saveMockDb } from '../../db'
import type { MockDatabase, MockOrderRecord } from '../../seed'
import {
  apiBadRequest,
  apiNotFound,
  buildCsvContent,
  cloneValue,
  daysAgoIso,
  paginateList,
  todayDateString,
} from '../../helpers'
import { filterBackofficeOrders } from './orders'

function resolveDateRange(query: Record<string, unknown>): {
  period: AnalyticsPeriod
  dateFrom: string
  dateTo: string
} {
  const period = (query.period as AnalyticsPeriod | undefined) ?? '7d'
  const today = todayDateString()
  if (period === 'today') {
    return { period, dateFrom: today, dateTo: today }
  }
  if (period === 'custom' && query.date_from && query.date_to) {
    return {
      period,
      dateFrom: String(query.date_from),
      dateTo: String(query.date_to),
    }
  }
  const days = period === '30d' ? 30 : 7
  return {
    period,
    dateFrom: daysAgoIso(days - 1).slice(0, 10),
    dateTo: today,
  }
}

function emptyPaymentBreakdown(): PaymentMethodBreakdown {
  return {
    ONLINE: { count: 0, amount: 0 },
    CASH: { count: 0, amount: 0 },
    CARD_POS: { count: 0, amount: 0 },
  }
}

function emptyExpenseBreakdown(): ExpensesByCategory {
  return {
    INGREDIENTS: { count: 0, amount: 0 },
    SALARIES: { count: 0, amount: 0 },
    DELIVERY: { count: 0, amount: 0 },
    RENT_UTILITIES: { count: 0, amount: 0 },
    OTHER: { count: 0, amount: 0 },
  }
}

function toReconciliationRow(order: MockOrderRecord): ReconciliationOrderRow {
  return {
    id: order.id,
    daily_number: order.daily_number,
    customer_phone: order.customer_phone || order.guest_phone,
    total_amount: order.total_amount,
    status: order.status,
    payment_status: order.payment_status,
    refund_card_number: order.refund_card_number,
    refund_tracking_code: order.refund_tracking_code,
    refunded_by_phone: order.refunded_by_phone,
    refunded_at: order.refunded_at,
    canceled_at: order.canceled_at,
  }
}

function filterExpenses(
  db: MockDatabase,
  query: Record<string, unknown> = {}
): ExpenseAdmin[] {
  let list = [...db.expenses].sort((a, b) => b.id - a.id)
  if (query.category) {
    list = list.filter(e => e.category === (query.category as ExpenseCategory))
  }
  if (query.date_from) {
    list = list.filter(e => e.expense_date >= String(query.date_from))
  }
  if (query.date_to) {
    list = list.filter(e => e.expense_date <= String(query.date_to))
  }
  if (query.search) {
    const q = String(query.search).toLowerCase()
    list = list.filter(
      e => e.title.toLowerCase().includes(q) || e.notes.toLowerCase().includes(q)
    )
  }
  return list
}

function isOrderPaidLike(order: MockOrderRecord): boolean {
  return (
    order.payment_status === 'PAID' ||
    order.payment_status === 'AWAITING_REFUND' ||
    order.payment_status === 'REFUNDED'
  )
}

export async function handleBackofficeFinance(
  path: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  const db = getMockDb()
  const staff = requireCurrentStaff(db)
  const query = options.query ?? {}

  if (path === '/api/v1/backoffice/analytics/sales/' && method === 'GET') {
    const { period, dateFrom, dateTo } = resolveDateRange(query)
    const inRange = db.orders.filter(o => {
      const d = o.created_at.slice(0, 10)
      return d >= dateFrom && d <= dateTo
    })
    const paidOrders = inRange.filter(isOrderPaidLike)
    const refundedOrders = inRange.filter(o => o.payment_status === 'REFUNDED')

    const grossSales = paidOrders.reduce((s, o) => s + o.total_amount, 0)
    const refundedAmount = refundedOrders.reduce((s, o) => s + o.total_amount, 0)
    const netSales = Math.max(0, grossSales - refundedAmount)
    const paidCount = paidOrders.length

    const productAgg = new Map<string, { quantity: number; revenue: number }>()
    for (const order of paidOrders) {
      for (const item of order.items) {
        if (item.is_reward_item) continue
        const prev = productAgg.get(item.product_name_snapshot) ?? { quantity: 0, revenue: 0 }
        prev.quantity += item.quantity
        prev.revenue += item.line_total
        productAgg.set(item.product_name_snapshot, prev)
      }
    }

    const topProducts = db.products
      .map(p => {
        const stat = productAgg.get(p.name) ?? { quantity: 0, revenue: 0 }
        return {
          product_id: p.id,
          product_name: p.name,
          quantity: stat.quantity,
          revenue: stat.revenue,
        }
      })
      .filter(p => p.quantity > 0)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)

    const leastSelling = db.products
      .map(p => ({
        id: p.id,
        name: p.name,
        quantity_sold: productAgg.get(p.name)?.quantity ?? 0,
      }))
      .sort((a, b) => a.quantity_sold - b.quantity_sold)
      .slice(0, 5)

    const hourMap = new Map<number, { order_count: number; revenue: number }>()
    const dayMap = new Map<string, { order_count: number; revenue: number }>()
    for (const order of paidOrders) {
      const hour = new Date(order.created_at).getHours()
      const hStat = hourMap.get(hour) ?? { order_count: 0, revenue: 0 }
      hStat.order_count += 1
      hStat.revenue += order.total_amount
      hourMap.set(hour, hStat)

      const day = order.created_at.slice(0, 10)
      const dStat = dayMap.get(day) ?? { order_count: 0, revenue: 0 }
      dStat.order_count += 1
      dStat.revenue += order.total_amount
      dayMap.set(day, dStat)
    }

    const response: SalesAnalyticsResponse = {
      period,
      date_from: dateFrom,
      date_to: dateTo,
      gross_sales: grossSales,
      refunded_count: refundedOrders.length,
      refunded_amount: refundedAmount,
      net_sales: netSales,
      paid_orders_count: paidCount,
      average_order_value: paidCount > 0 ? Math.round(grossSales / paidCount) : 0,
      total_delivery_fees: paidOrders.reduce((s, o) => s + o.delivery_fee, 0),
      total_packaging_fees: paidOrders.reduce((s, o) => s + o.packaging_fee, 0),
      total_discounts: paidOrders.reduce(
        (s, o) => s + o.discount_amount + o.reward_discount_amount,
        0
      ),
      top_products: topProducts,
      least_selling_products: leastSelling,
      peak_hours: Array.from(hourMap.entries())
        .map(([hour, stat]) => ({ hour, ...stat }))
        .sort((a, b) => a.hour - b.hour),
      daily_trend: Array.from(dayMap.entries())
        .map(([date, stat]) => ({ date, ...stat }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    }
    return cloneValue(response)
  }

  if (path === '/api/v1/backoffice/expenses/') {
    if (method === 'GET') {
      const filtered = filterExpenses(db, query)
      const paginated = paginateList(filtered, query)
      return {
        ...paginated,
        total_filtered_amount: filtered.reduce((s, e) => s + e.amount, 0),
      }
    }
    if (method === 'POST') {
      const body = (options.body ?? {}) as ExpenseWritePayload
      if (!body.title?.trim()) apiBadRequest('عنوان هزینه الزامی است.')
      const now = new Date().toISOString()
      const created: ExpenseAdmin = {
        id: allocateId(db),
        title: body.title.trim(),
        category: body.category ?? 'OTHER',
        amount: Math.max(0, Number(body.amount) || 0),
        expense_date: body.expense_date ?? todayDateString(),
        notes: body.notes?.trim() ?? '',
        recorded_by_phone: staff.row.phone,
        recorded_by_name: staff.row.full_name,
        created_at: now,
        updated_at: now,
      }
      db.expenses.unshift(created)
      saveMockDb()
      return cloneValue(created)
    }
  }

  const expenseMatch = path.match(/^\/api\/v1\/backoffice\/expenses\/(\d+)\/$/)
  if (expenseMatch) {
    const id = Number(expenseMatch[1])
    const index = db.expenses.findIndex(e => e.id === id)
    if (index === -1) apiNotFound('هزینه یافت نشد.')
    const expense = db.expenses[index]!
    if (method === 'GET') return cloneValue(expense)
    if (method === 'PATCH') {
      const body = (options.body ?? {}) as Partial<ExpenseWritePayload>
      Object.assign(expense, body, { updated_at: new Date().toISOString() })
      saveMockDb()
      return cloneValue(expense)
    }
    if (method === 'DELETE') {
      db.expenses.splice(index, 1)
      saveMockDb()
      return undefined
    }
  }

  if (path === '/api/v1/backoffice/shifts/current/' && method === 'GET') {
    const openShift = db.shifts.find(s => s.status === 'OPEN') ?? null
    if (!openShift) return { active_shift: null }
    const paidOrders = db.orders.filter(
      o => isOrderPaidLike(o) && o.created_at >= openShift.opened_at
    )
    const cashSales = paidOrders
      .filter(o => o.payment_method === 'CASH')
      .reduce((s, o) => s + o.total_amount, 0)
    const cardPosSales = paidOrders
      .filter(o => o.payment_method === 'CARD_POS')
      .reduce((s, o) => s + o.total_amount, 0)
    const onlineSales = paidOrders
      .filter(o => o.payment_method === 'ONLINE')
      .reduce((s, o) => s + o.total_amount, 0)

    const activeShift: ActiveCashShift = {
      id: openShift.id,
      status: 'OPEN',
      opened_by_phone: openShift.opened_by_phone,
      opened_by_name: openShift.opened_by_name,
      opened_at: openShift.opened_at,
      opening_float: openShift.opening_float,
      running_cash_sales: cashSales,
      running_expected_cash: openShift.opening_float + cashSales,
      running_card_pos_sales: cardPosSales,
      running_online_sales: onlineSales,
      paid_orders_count: paidOrders.length,
    }
    return { active_shift: activeShift }
  }

  if (path === '/api/v1/backoffice/shifts/open/' && method === 'POST') {
    if (db.shifts.some(s => s.status === 'OPEN')) {
      apiBadRequest('یک شیفت باز از قبل وجود دارد.')
    }
    const body = (options.body ?? {}) as ShiftOpenPayload
    const nowIso = new Date().toISOString()
    const floatAmount = Math.max(0, Number(body.opening_float ?? 0))
    const created: CashShiftAdmin = {
      id: allocateId(db),
      status: 'OPEN',
      opened_by_phone: staff.row.phone,
      opened_by_name: staff.row.full_name,
      closed_by_phone: null,
      closed_by_name: null,
      opened_at: nowIso,
      closed_at: null,
      opening_float: floatAmount,
      expected_cash: floatAmount,
      expected_card_pos: 0,
      online_sales_total: 0,
      actual_cash_counted: null,
      actual_card_pos_counted: null,
      cash_discrepancy: null,
      card_pos_discrepancy: null,
      closing_notes: '',
      created_at: nowIso,
      updated_at: nowIso,
    }
    db.shifts.unshift(created)
    saveMockDb()
    return cloneValue(created)
  }

  if (path === '/api/v1/backoffice/shifts/close/' && method === 'POST') {
    const openShift = db.shifts.find(s => s.status === 'OPEN')
    if (!openShift) apiBadRequest('شیفت بازی برای بستن یافت نشد.')
    const body = (options.body ?? {}) as ShiftClosePayload
    const paidOrders = db.orders.filter(
      o => isOrderPaidLike(o) && o.created_at >= openShift.opened_at
    )
    const cashSales = paidOrders
      .filter(o => o.payment_method === 'CASH')
      .reduce((s, o) => s + o.total_amount, 0)
    const cardPosSales = paidOrders
      .filter(o => o.payment_method === 'CARD_POS')
      .reduce((s, o) => s + o.total_amount, 0)
    const onlineSales = paidOrders
      .filter(o => o.payment_method === 'ONLINE')
      .reduce((s, o) => s + o.total_amount, 0)

    const nowIso = new Date().toISOString()
    openShift.status = 'CLOSED'
    openShift.closed_by_phone = staff.row.phone
    openShift.closed_by_name = staff.row.full_name
    openShift.closed_at = nowIso
    openShift.expected_cash = openShift.opening_float + cashSales
    openShift.expected_card_pos = cardPosSales
    openShift.online_sales_total = onlineSales
    openShift.actual_cash_counted = Number(body.actual_cash_counted)
    openShift.actual_card_pos_counted = Number(body.actual_card_pos_counted)
    openShift.cash_discrepancy = openShift.actual_cash_counted - openShift.expected_cash
    openShift.card_pos_discrepancy =
      openShift.actual_card_pos_counted - openShift.expected_card_pos
    openShift.closing_notes = body.closing_notes?.trim() ?? ''
    openShift.updated_at = nowIso
    saveMockDb()
    return cloneValue(openShift)
  }

  if (path === '/api/v1/backoffice/shifts/' && method === 'GET') {
    let list = [...db.shifts].sort((a, b) => b.id - a.id)
    if (query.status) {
      list = list.filter(s => s.status === String(query.status))
    }
    if (query.date_from) {
      list = list.filter(s => s.opened_at.slice(0, 10) >= String(query.date_from))
    }
    if (query.date_to) {
      list = list.filter(s => s.opened_at.slice(0, 10) <= String(query.date_to))
    }
    return paginateList(list, query)
  }

  const shiftMatch = path.match(/^\/api\/v1\/backoffice\/shifts\/(\d+)\/$/)
  if (shiftMatch && method === 'GET') {
    const shift = db.shifts.find(s => s.id === Number(shiftMatch[1]))
    if (!shift) apiNotFound('شیفت یافت نشد.')
    return cloneValue(shift)
  }

  if (path === '/api/v1/backoffice/reports/daily-reconciliation/' && method === 'GET') {
    const date = String(query.date ?? todayDateString())
    const dayOrders = db.orders.filter(o => o.created_at.slice(0, 10) === date)
    const collected = dayOrders.filter(isOrderPaidLike)
    const refundedToday = dayOrders.filter(o => o.payment_status === 'REFUNDED')
    const awaitingRefund = db.orders.filter(o => o.payment_status === 'AWAITING_REFUND')
    const unpaidCanceled = dayOrders.filter(
      o => o.status === 'CANCELED' && o.payment_status === 'UNPAID'
    )
    const dayExpenses = db.expenses.filter(e => e.expense_date === date)

    const byPayment = emptyPaymentBreakdown()
    for (const o of collected) {
      byPayment[o.payment_method].count += 1
      byPayment[o.payment_method].amount += o.total_amount
    }

    const collectedAmount = collected.reduce((s, o) => s + o.total_amount, 0)
    const refundedAmount = refundedToday.reduce((s, o) => s + o.total_amount, 0)
    const netToday = Math.max(0, collectedAmount - refundedAmount)
    const expensesAmount = dayExpenses.reduce((s, e) => s + e.amount, 0)

    const response: DailyReconciliationResponse = {
      date,
      collected_today_count: collected.length,
      collected_today_amount: collectedAmount,
      collected_breakdown: {
        subtotal: collected.reduce((s, o) => s + o.subtotal, 0),
        delivery_fee: collected.reduce((s, o) => s + o.delivery_fee, 0),
        packaging_fee: collected.reduce((s, o) => s + o.packaging_fee, 0),
        promo_discount: collected.reduce((s, o) => s + o.discount_amount, 0),
        reward_discount: collected.reduce((s, o) => s + o.reward_discount_amount, 0),
      },
      by_payment_method: byPayment,
      refunded_today_count: refundedToday.length,
      refunded_today_amount: refundedAmount,
      refunded_orders: refundedToday.map(toReconciliationRow),
      net_today_amount: netToday,
      expenses_today_count: dayExpenses.length,
      expenses_today_amount: expensesAmount,
      net_operating_balance: netToday - expensesAmount,
      awaiting_refund_count: awaitingRefund.length,
      awaiting_refund_total_amount: awaitingRefund.reduce((s, o) => s + o.total_amount, 0),
      awaiting_refund_orders: awaitingRefund.map(toReconciliationRow),
      unpaid_canceled_today_count: unpaidCanceled.length,
    }
    return cloneValue(response)
  }

  if (path === '/api/v1/backoffice/reports/profit-loss/' && method === 'GET') {
    const { period, dateFrom, dateTo } = resolveDateRange(query)
    const paidOrders = db.orders.filter(o => {
      const d = o.created_at.slice(0, 10)
      return d >= dateFrom && d <= dateTo && isOrderPaidLike(o)
    })
    const refunded = paidOrders.filter(o => o.payment_status === 'REFUNDED')
    const expenses = db.expenses.filter(
      e => e.expense_date >= dateFrom && e.expense_date <= dateTo
    )

    const revenueByMethod = emptyPaymentBreakdown()
    for (const o of paidOrders) {
      revenueByMethod[o.payment_method].count += 1
      revenueByMethod[o.payment_method].amount += o.total_amount
    }

    const expByCat = emptyExpenseBreakdown()
    for (const e of expenses) {
      expByCat[e.category].count += 1
      expByCat[e.category].amount += e.amount
    }

    const gross = paidOrders.reduce((s, o) => s + o.total_amount, 0)
    const refundedAmt = refunded.reduce((s, o) => s + o.total_amount, 0)
    const netRev = Math.max(0, gross - refundedAmt)
    const totalExp = expenses.reduce((s, e) => s + e.amount, 0)

    const response: ProfitLossResponse = {
      period,
      date_from: dateFrom,
      date_to: dateTo,
      gross_revenue: gross,
      revenue_by_payment_method: revenueByMethod,
      refunded_count: refunded.length,
      refunded_amount: refundedAmt,
      net_revenue: netRev,
      breakdown: {
        subtotal: paidOrders.reduce((s, o) => s + o.subtotal, 0),
        delivery_fees: paidOrders.reduce((s, o) => s + o.delivery_fee, 0),
        packaging_fees: paidOrders.reduce((s, o) => s + o.packaging_fee, 0),
        promo_discounts: paidOrders.reduce((s, o) => s + o.discount_amount, 0),
        reward_discounts: paidOrders.reduce((s, o) => s + o.reward_discount_amount, 0),
      },
      total_expenses: totalExp,
      expenses_by_category: expByCat,
      net_profit: netRev - totalExp,
    }
    return cloneValue(response)
  }

  if (path === '/api/v1/backoffice/reports/profit-loss/series/' && method === 'GET') {
    const granularity = (query.granularity as ProfitLossSeriesGranularity | undefined) ?? 'daily'
    const { dateFrom, dateTo } = resolveDateRange(query)
    const series: ProfitLossSeriesPoint[] = []

    if (granularity === 'monthly') {
      const monthsCount = Math.max(1, Number(query.months ?? 6))
      const now = new Date()
      for (let i = monthsCount - 1; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const ym = d.toISOString().slice(0, 7)
        const monthOrders = db.orders.filter(
          o => o.created_at.slice(0, 7) === ym && isOrderPaidLike(o)
        )
        const monthExpenses = db.expenses.filter(e => e.expense_date.slice(0, 7) === ym)
        const gross = monthOrders.reduce((s, o) => s + o.total_amount, 0)
        const refunded = monthOrders
          .filter(o => o.payment_status === 'REFUNDED')
          .reduce((s, o) => s + o.total_amount, 0)
        const net = Math.max(0, gross - refunded)
        const exp = monthExpenses.reduce((s, e) => s + e.amount, 0)
        series.push({
          label: ym,
          date_from: `${ym}-01`,
          date_to: `${ym}-28`,
          gross_revenue: gross,
          refunded_amount: refunded,
          net_revenue: net,
          total_expenses: exp,
          net_profit: net - exp,
          orders_count: monthOrders.length,
        })
      }
    } else {
      const daysCount = query.period === '30d' ? 30 : 7
      for (let i = daysCount - 1; i >= 0; i -= 1) {
        const day = daysAgoIso(i).slice(0, 10)
        const dayOrders = db.orders.filter(
          o => o.created_at.slice(0, 10) === day && isOrderPaidLike(o)
        )
        const dayExpenses = db.expenses.filter(e => e.expense_date === day)
        const gross = dayOrders.reduce((s, o) => s + o.total_amount, 0)
        const refunded = dayOrders
          .filter(o => o.payment_status === 'REFUNDED')
          .reduce((s, o) => s + o.total_amount, 0)
        const net = Math.max(0, gross - refunded)
        const exp = dayExpenses.reduce((s, e) => s + e.amount, 0)
        series.push({
          label: day,
          date_from: day,
          date_to: day,
          gross_revenue: gross,
          refunded_amount: refunded,
          net_revenue: net,
          total_expenses: exp,
          net_profit: net - exp,
          orders_count: dayOrders.length,
        })
      }
    }

    const response: ProfitLossSeriesResponse = {
      granularity,
      date_from: dateFrom,
      date_to: dateTo,
      summary: {
        gross_revenue: series.reduce((s, p) => s + p.gross_revenue, 0),
        refunded_amount: series.reduce((s, p) => s + p.refunded_amount, 0),
        net_revenue: series.reduce((s, p) => s + p.net_revenue, 0),
        total_expenses: series.reduce((s, p) => s + p.total_expenses, 0),
        net_profit: series.reduce((s, p) => s + p.net_profit, 0),
        orders_count: series.reduce((s, p) => s + p.orders_count, 0),
      },
      series,
    }
    return cloneValue(response)
  }

  if (path === '/api/v1/backoffice/reports/export/orders.csv' && method === 'GET') {
    const filtered = filterBackofficeOrders(db, query)
    return buildCsvContent(
      ['شناسه', 'نوبت روزانه', 'وضعیت', 'وضعیت پرداخت', 'روش پرداخت', 'مشتری', 'مبلغ کل', 'تاریخ'],
      filtered.map(o => [
        o.id,
        o.daily_number,
        o.status,
        o.payment_status,
        o.payment_method,
        o.customer_name || o.guest_name,
        o.total_amount,
        o.created_at,
      ])
    )
  }

  if (path === '/api/v1/backoffice/reports/export/expenses.csv' && method === 'GET') {
    const filtered = filterExpenses(db, query)
    return buildCsvContent(
      ['شناسه', 'عنوان', 'دسته‌بندی', 'مبلغ', 'تاریخ هزینه', 'یادداشت'],
      filtered.map(e => [e.id, e.title, e.category, e.amount, e.expense_date, e.notes])
    )
  }

  apiNotFound()
}
