import { expect, test } from '@playwright/test'
import {
  backend,
  formatTomanFa,
  gotoHydrated,
  loginStaff,
  MANAGER,
  toPersianDigits,
} from '../helpers/app'

test.describe.serial('Scenario 6 — expenses, reconciliation, P&L, shift close', () => {
  test('expense and sales flow into reconciliation and P&L, shift closes -20000', async ({
    page,
  }) => {
    await loginStaff(page, MANAGER)

    const before = await backend(
      page,
      '/api/v1/backoffice/reports/daily-reconciliation/',
      { auth: 'backoffice' }
    )
    expect(before.status).toBe(200)

    // --- Create a daily expense through the real form.
    await gotoHydrated(page, '/backoffice/expenses')
    await page.getByRole('button', { name: 'ثبت هزینه جدید' }).click()
    const expenseDialog = page.locator('dialog[open]').first()
    await expect(expenseDialog).toBeVisible()
    await expenseDialog.locator('#ef-title').fill('خرید مواد اولیه E2E')
    await expenseDialog.locator('#ef-category').click()
    await page.getByRole('option', { name: 'مواد اولیه' }).click()
    await expenseDialog.locator('#ef-amount').fill('150000')
    await expenseDialog
      .getByRole('button', { name: 'ذخیره هزینه' })
      .click()
    await expect(page.getByText('هزینه ثبت شد')).toBeVisible()
    await expect(
      page.getByText('خرید مواد اولیه E2E').first()
    ).toBeVisible()
    await expect(page.getByText('۱۵۰,۰۰۰ تومان').first()).toBeVisible()

    const after = await backend(
      page,
      '/api/v1/backoffice/reports/daily-reconciliation/',
      { auth: 'backoffice' }
    )
    expect(after.status).toBe(200)

    expect(after.json.expenses_today_amount).toBe(
      before.json.expenses_today_amount + 150_000
    )
    expect(after.json.expenses_today_count).toBe(
      before.json.expenses_today_count + 1
    )
    expect(after.json.net_operating_balance).toBe(
      before.json.net_operating_balance - 150_000
    )

    // Collection math is internally consistent and the two POS orders from
    // scenario 5 are part of today's sales.
    const breakdown = after.json.collected_breakdown
    expect(after.json.collected_today_amount).toBe(
      breakdown.subtotal +
        breakdown.delivery_fee +
        breakdown.packaging_fee -
        breakdown.promo_discount -
        breakdown.reward_discount
    )
    const byMethod = after.json.by_payment_method as Record<
      string,
      { count: number; amount: number }
    >
    expect(
      byMethod.CASH.amount + byMethod.CARD_POS.amount + byMethod.ONLINE.amount
    ).toBe(after.json.collected_today_amount)
    expect(after.json.collected_today_count).toBeGreaterThanOrEqual(2)

    // --- P&L reflects the same expense and a consistent net figure.
    const profit = await backend(
      page,
      '/api/v1/backoffice/reports/profit-loss/?period=7d',
      { auth: 'backoffice' }
    )
    expect(profit.status).toBe(200)
    expect(profit.json.total_expenses).toBeGreaterThanOrEqual(150_000)
    expect(profit.json.net_profit).toBe(
      profit.json.gross_revenue -
        profit.json.refunded_amount -
        profit.json.total_expenses
    )

    // --- Finance UI shows the API numbers.
    await gotoHydrated(page, '/backoffice/finance')
    const expenseCard = page
      .getByText('هزینه‌های امروز')
      .locator('..')
      .locator('..')
    await expect(expenseCard).toContainText(
      formatTomanFa(after.json.expenses_today_amount)
    )

    await page.getByRole('tab', { name: 'سود و زیان دوره' }).click()
    const netProfit = profit.json.net_profit as number
    const uiNet =
      netProfit < 0
        ? `${formatTomanFa(Math.abs(netProfit))} (زیان)`
        : formatTomanFa(netProfit)
    const netCard = page.getByText('سود خالص').locator('..').locator('..')
    await expect(netCard).toContainText(uiNet)

    // --- Close the shift from scenario 5, 20,000 Toman short.
    const current = await backend(
      page,
      '/api/v1/backoffice/shifts/current/',
      { auth: 'backoffice' }
    )
    expect(current.status).toBe(200)
    let shiftId: number
    if (!current.json.active_shift) {
      const opened = await backend(page, '/api/v1/backoffice/shifts/open/', {
        method: 'POST',
        auth: 'backoffice',
        body: { opening_float: 500_000 },
      })
      expect(opened.status).toBe(201)
      shiftId = opened.json.id
    } else {
      shiftId = current.json.active_shift.id
    }

    await gotoHydrated(page, '/backoffice/pos')
    await page
      .getByRole('button', { name: 'بستن و تسویه شیفت' })
      .click()
    const cashInput = page.locator('#shift-cash')
    const expectedCash = Number(await cashInput.inputValue())
    expect(expectedCash).toBeGreaterThan(20_000)
    await cashInput.fill(String(expectedCash - 20_000))
    await page.getByRole('button', { name: 'ثبت تسویه' }).click()
    await expect(page.getByText(/شیفت بسته شد/)).toBeVisible()
    await expect(page.getByText(/۲۰,۰۰۰ تومان \(زیان\)/)).toBeVisible()

    const closed = await backend(
      page,
      '/api/v1/backoffice/shifts/current/',
      { auth: 'backoffice' }
    )
    expect(closed.json.active_shift).toBeNull()

    const shifts = await backend(
      page,
      '/api/v1/backoffice/shifts/?limit=20',
      { auth: 'backoffice' }
    )
    expect(shifts.status).toBe(200)
    const shiftRow = (shifts.json.results as Array<any>).find(
      (row) => row.id === shiftId
    )
    expect(shiftRow).toBeTruthy()
    expect(shiftRow.status).toBe('CLOSED')
    expect(shiftRow.cash_discrepancy).toBe(-20_000)

    // --- The finance shifts table displays the exact loss.
    await gotoHydrated(page, '/backoffice/finance')
    await page.getByRole('tab', { name: 'تاریخ صندوق' }).click()
    const shiftTableRow = page
      .locator('tr')
      .filter({ hasText: `#${toPersianDigits(shiftId)}` })
      .first()
    await expect(shiftTableRow).toContainText('۲۰,۰۰۰ تومان (زیان)')
  })
})
