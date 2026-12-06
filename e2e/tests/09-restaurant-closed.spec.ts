import { expect, test, type Page } from '@playwright/test'
import {
  backend,
  CASHIER,
  CLOSED_STORE_PHONE,
  gotoHydrated,
  MANAGER,
  newCustomerPage,
  newStaffPage,
  storefrontProduct,
  toPersianDigits,
} from '../helpers/app'

const CLOSURE_NOTICE =
  'رستوران موقتاً بسته است و در حال حاضر سفارش جدید ثبت نمی‌شود.'

async function addPepperoniToCart(page: Page) {
  await page
    .getByRole('button', { name: 'مشاهده جزئیات پیتزا پپرونی' })
    .click()
  const dialog = page.locator('dialog[open]').first()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'افزودن به سبد خرید' }).click()
  await expect(dialog).toHaveCount(0)
}

test.describe('Scenario 9 — closed storefront vs active POS', () => {
  test('is_open=false rejects online checkout but DINE_IN + CASH POS still succeeds', async ({
    browser,
  }) => {
    const { context: customerContext, page: customer } = await newCustomerPage(
      browser,
      CLOSED_STORE_PHONE
    )
    const product = await storefrontProduct(customer, 'پیتزا پپرونی')

    // Build a cart while the restaurant is still open.
    await gotoHydrated(customer, '/menu')
    await addPepperoniToCart(customer)
    await customer.getByRole('button', { name: 'مشاهده سبد خرید' }).click()
    await customer
      .getByRole('button', { name: 'ادامه و تکمیل سفارش' })
      .click()
    await customer.waitForURL(/\/checkout$/)
    await customer
      .getByRole('radio', { name: /تحویل حضوری از رستوران/ })
      .check()

    const { context: managerContext, page: manager } = await newStaffPage(
      browser,
      MANAGER
    )
    const { context: cashierContext, page: cashier } = await newStaffPage(
      browser,
      CASHIER
    )

    try {
      // --- Manager closes online ordering through the real CMS form.
      await gotoHydrated(manager, '/backoffice/cms')
      const closureToggle = manager
        .locator('label')
        .filter({ hasText: 'بستن اضطراری سفارش‌گیری (موقت)' })
        .locator('input[type="checkbox"]')
      await closureToggle.check()
      await manager
        .getByRole('button', { name: 'ذخیره تنظیمات رستوران' })
        .click()
      await expect(
        manager.getByText('تنظیمات رستوران ذخیره و در فروشگاه اعمال شد')
      ).toBeVisible()

      const settings = await backend(
        manager,
        '/api/v1/backoffice/cms/restaurant-settings/',
        { auth: 'backoffice' }
      )
      expect(settings.status).toBe(200)
      expect(settings.json.is_temporarily_closed).toBe(true)

      // --- Storefront reload shows the Persian closure notice and the
      // checkout page disables the submit button.
      await gotoHydrated(customer, '/')
      await expect(customer.getByText(CLOSURE_NOTICE)).toBeVisible()
      await expect(
        customer.getByText(/در حال حاضر بسته است/)
      ).toBeVisible()

      await gotoHydrated(customer, '/checkout')
      await expect(
        customer.getByText(
          'رستوران در حال حاضر بسته است و امکان ثبت سفارش جدید وجود ندارد.'
        )
      ).toBeVisible()
      const submit = customer.getByRole('button', {
        name: /ثبت سفارش و پرداخت/,
      })
      await expect(submit).toBeVisible()
      await expect(submit).toBeDisabled()

      // --- The backend contract, not just the UI, refuses the order.
      const rejected = await backend(customer, '/api/v1/storefront/orders/', {
        method: 'POST',
        auth: 'customer',
        body: {
          delivery_type: 'PICKUP',
          address_id: null,
          items: [{ product_id: product.id, quantity: 1 }],
        },
      })
      expect(rejected.status).toBe(409)
      expect(rejected.json.error.code).toBe('RESTAURANT_CLOSED')
      expect(rejected.json.error.message).toBe(
        'رستوران در حال حاضر سفارش نمی‌پذیرد.'
      )

      // --- In-store DINE_IN + CASH still succeeds while online is closed.
      await gotoHydrated(cashier, '/backoffice/pos')
      const openShiftButton = cashier.getByRole('button', {
        name: 'باز کردن شیفت',
      })
      if (await openShiftButton.isVisible()) {
        await cashier
          .getByRole('spinbutton', { name: 'تنخواه اولیه صندوق' })
          .fill('500000')
        await openShiftButton.click()
        await expect(cashier.getByText('شیفت صندوق باز شد')).toBeVisible()
      }

      await cashier
        .getByRole('button', { name: /پیتزا مارگاریتا/ })
        .first()
        .click()
      await expect(cashier.getByText('پیتزا مارگاریتا').first()).toBeVisible()

      const [posResponse] = await Promise.all([
        cashier.waitForResponse(
          (res) =>
            res.url().endsWith('/api/v1/backoffice/orders/pos/') &&
            res.request().method() === 'POST'
        ),
        cashier
          .getByRole('button', { name: 'ثبت سفارش و دریافت پول' })
          .click(),
      ])
      expect(posResponse.status()).toBe(201)
      const posOrder = (await posResponse.json()) as any
      expect(posOrder.delivery_type).toBe('DINE_IN')
      expect(posOrder.payment_method).toBe('CASH')
      expect(posOrder.status).toBe('PROCESSING')
      await expect(
        cashier.getByText(
          `سفارش #${toPersianDigits(posOrder.daily_number)} ثبت`
        )
      ).toBeVisible()

      const persisted = await backend(
        cashier,
        `/api/v1/backoffice/orders/${posOrder.id}/`,
        { auth: 'backoffice' }
      )
      expect(persisted.status).toBe(200)
      expect(persisted.json.payment_status).toBe('PAID')
    } finally {
      // Always reopen online ordering, even when an assertion failed.
      const reopened = await backend(
        manager,
        '/api/v1/backoffice/cms/restaurant-settings/',
        {
          method: 'PATCH',
          auth: 'backoffice',
          body: { is_temporarily_closed: false },
        }
      )
      expect(reopened.status).toBe(200)
      expect(reopened.json.is_temporarily_closed).toBe(false)

      await customerContext.close()
      await managerContext.close()
      await cashierContext.close()
    }
  })
})
