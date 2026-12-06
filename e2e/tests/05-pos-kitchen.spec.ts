import { expect, test, type Page } from '@playwright/test'
import {
  backend,
  CASHIER,
  CHECKOUT_PHONE,
  gotoHydrated,
  loginStaff,
  toPersianDigits,
} from '../helpers/app'

async function addMargherita(page: Page) {
  await page
    .getByRole('button', { name: /پیتزا مارگاریتا/ })
    .first()
    .click()
  await expect(
    page.getByText('پیتزا مارگاریتا').first()
  ).toBeVisible()
}

test.describe.serial('Scenario 5 — cashier POS, receipts, kitchen', () => {
  test('closing without a shift and a DELIVERY order without address show Persian errors', async ({
    page,
  }) => {
    await loginStaff(page, CASHIER)
    await gotoHydrated(page, '/backoffice/pos')

    await expect(
      page.getByText('شیفتی باز نیست؛ برای ثبت فروش نقدی شیفت را باز کنید.')
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'بستن و تسویه شیفت' })
    ).toHaveCount(0)

    // The backend contract rejects a close with no open shift.
    const close = await backend(page, '/api/v1/backoffice/shifts/close/', {
      method: 'POST',
      auth: 'backoffice',
      body: { actual_cash_counted: 0, actual_card_pos_counted: 0 },
    })
    expect(close.status).toBe(409)
    expect(close.json.error.code).toBe('NO_OPEN_SHIFT')
    expect(close.json.error.message).toBe('هیچ شیفت بازی برای بستن وجود ندارد.')

    // Empty cart is blocked by the form itself.
    await expect(
      page.getByRole('button', { name: 'ثبت سفارش و دریافت پول' })
    ).toBeDisabled()

    // A DELIVERY order without an address is rejected with a clear message.
    await addMargherita(page)
    await page.locator('#pos-delivery').click()
    await page.getByRole('option', { name: 'ارسال پیک' }).click()
    await page
      .getByRole('button', { name: 'ثبت سفارش و دریافت پول' })
      .click()
    await expect(
      page.getByText('برای سفارش ارسالی، آدرس یا متن آدرس الزامی است')
    ).toBeVisible()
  })

  test('open shift, create CASH and CARD_POS orders, receipts and kitchen flow', async ({
    page,
  }) => {
    await loginStaff(page, CASHIER)
    await gotoHydrated(page, '/backoffice/pos')

    await page
      .getByRole('spinbutton', { name: 'تنخواه اولیه صندوق' })
      .fill('500000')
    await page.getByRole('button', { name: 'باز کردن شیفت' }).click()
    await expect(
      page.getByText('شیفت صندوق باز شد')
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'بستن و تسویه شیفت' })
    ).toBeVisible()

    // 1) Walk-in DINE_IN + CASH order without any customer phone.
    await addMargherita(page)
    const [cashResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith('/api/v1/backoffice/orders/pos/') &&
          res.request().method() === 'POST'
      ),
      page
        .getByRole('button', { name: 'ثبت سفارش و دریافت پول' })
        .click(),
    ])
    expect(cashResponse.status()).toBe(201)
    const cashOrder = (await cashResponse.json()) as any
    expect(cashOrder.status).toBe('PROCESSING')
    expect(cashOrder.payment_method).toBe('CASH')
    expect(cashOrder.delivery_type).toBe('DINE_IN')
    expect(cashOrder.customer_phone).toBe('')
    expect(cashOrder.daily_number).toBeGreaterThan(0)
    await expect(
      page.getByText(`سفارش #${toPersianDigits(cashOrder.daily_number)} ثبت`)
    ).toBeVisible()

    await page.getByRole('button', { name: 'سفارش جدید' }).click()

    // 2) CARD_POS order with a customer phone.
    await addMargherita(page)
    await page.locator('#pos-payment').click()
    await page.getByRole('option', { name: 'کارت‌خوان حضوری' }).click()
    await page.locator('#pos-customer-phone').fill(CHECKOUT_PHONE)
    const [cardResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith('/api/v1/backoffice/orders/pos/') &&
          res.request().method() === 'POST'
      ),
      page
        .getByRole('button', { name: 'ثبت سفارش و دریافت پول' })
        .click(),
    ])
    expect(cardResponse.status()).toBe(201)
    const cardOrder = (await cardResponse.json()) as any
    expect(cardOrder.payment_method).toBe('CARD_POS')
    expect(cardOrder.customer_phone).toBe(CHECKOUT_PHONE)

    // 3) Dual receipt: kitchen ticket has no money, customer receipt does.
    const receipt = await backend(
      page,
      `/api/v1/backoffice/orders/${cardOrder.id}/receipt/`,
      { auth: 'backoffice' }
    )
    expect(receipt.status).toBe(200)
    const kitchen = receipt.json.kitchen_ticket
    const customer = receipt.json.customer_receipt
    expect(kitchen.items.length).toBeGreaterThan(0)
    expect(kitchen.items[0]).not.toHaveProperty('unit_price')
    expect(kitchen.items[0]).not.toHaveProperty('line_total')
    expect(kitchen.items[0].name).toBe('پیتزا مارگاریتا')
    expect(customer.items[0].unit_price).toBeGreaterThan(0)
    expect(customer.items[0].line_total).toBeGreaterThan(0)
    expect(customer.total_amount).toBe(cardOrder.total_amount)

    // 4) Kitchen monitor lists both paid orders and drives the status flow.
    await gotoHydrated(page, '/backoffice')
    const live = await backend(page, '/api/v1/backoffice/orders/live/', {
      auth: 'backoffice',
    })
    expect(live.status).toBe(200)
    const liveIds = (live.json as Array<{ id: number }>).map((row) => row.id)
    expect(liveIds).toContain(cashOrder.id)
    expect(liveIds).toContain(cardOrder.id)

    const cashArticle = page
      .locator('article')
      .filter({ hasText: `#${toPersianDigits(cashOrder.daily_number)}` })
      .first()
    await expect(cashArticle).toBeVisible()
    await cashArticle
      .getByRole('button', { name: 'آماده تحویل' })
      .click()
    await expect(
      page.getByText(
        `سفارش #${toPersianDigits(cashOrder.daily_number)} آماده تحویل شد`
      )
    ).toBeVisible()
    await expect(
      cashArticle.getByText('آماده تحویل').first()
    ).toBeVisible()

    await cashArticle
      .getByRole('button', { name: 'تکمیل سفارش' })
      .click()
    await expect(
      page.getByText(
        `سفارش #${toPersianDigits(cashOrder.daily_number)} تکمیل شد`
      )
    ).toBeVisible()
    await expect(cashArticle).toHaveCount(0)

    const completed = await backend(
      page,
      `/api/v1/backoffice/orders/${cashOrder.id}/`,
      { auth: 'backoffice' }
    )
    expect(completed.json.status).toBe('COMPLETED')
  })
})
