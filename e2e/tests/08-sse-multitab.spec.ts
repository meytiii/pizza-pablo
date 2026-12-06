import { expect, test } from '@playwright/test'
import {
  CHECKOUT_PHONE,
  createPaidOnlineOrder,
  createPosOrder,
  gotoHydrated,
  MANAGER,
  newCustomerPage,
  newStaffPage,
  storefrontProduct,
  toPersianDigits,
} from '../helpers/app'

test.describe('Scenario 8 — multi-tab real-time SSE synchronization', () => {
  test('kitchen status changes and new POS orders reach the live monitor and the customer page', async ({
    browser,
  }) => {
    const { context: customerContext, page: customer } = await newCustomerPage(
      browser,
      CHECKOUT_PHONE
    )
    const product = await storefrontProduct(customer, 'پیتزا پپرونی')
    const order = await createPaidOnlineOrder(customer, product.id)

    const { context: kitchenContext, page: kitchen } = await newStaffPage(
      browser,
      MANAGER
    )

    try {
      await gotoHydrated(kitchen, '/backoffice')
      const article = kitchen
        .locator('article')
        .filter({ hasText: `#${toPersianDigits(order.daily_number)}` })
        .first()
      await expect(article).toBeVisible()
      await expect(article.getByText('در حال پخت')).toBeVisible()

      // --- Page B: the customer's live tracking page.
      await gotoHydrated(customer, `/orders/${order.id}`)
      await expect(
        customer.getByText('پیگیری زنده متصل است')
      ).toBeVisible({ timeout: 30_000 })

      const stepThree = customer
        .locator('div.rounded-2xl.border')
        .filter({ hasText: 'مرحله ۳' })
        .first()
      await expect(stepThree).not.toHaveClass(/font-bold/)

      let navigations = 0
      customer.on('framenavigated', () => {
        navigations += 1
      })

      // --- Page A advances PROCESSING -> READY; page B must follow via SSE.
      await article.getByRole('button', { name: 'آماده تحویل' }).click()
      await expect(
        kitchen.getByText(
          `سفارش #${toPersianDigits(order.daily_number)} آماده تحویل شد`
        )
      ).toBeVisible()
      await expect(stepThree).toHaveClass(/font-bold/, { timeout: 20_000 })
      await expect(article.getByText('آماده تحویل')).toBeVisible()

      // No reload happened: the URL never changed and the document was not
      // re-navigated while the SSE event updated the rendered state.
      expect(navigations).toBe(0)
      expect(new URL(customer.url()).pathname).toBe(`/orders/${order.id}`)

      // --- A brand-new paid POS order appears on the kitchen monitor without
      // a manual refresh. Shorter than the 10s polling fallback so a stale
      // list would not pass this assertion.
      const posOrder = await createPosOrder(kitchen, product.id)
      const posArticle = kitchen
        .locator('article')
        .filter({ hasText: `#${toPersianDigits(posOrder.daily_number)}` })
        .first()
      await expect(posArticle).toBeVisible({ timeout: 7_000 })
      await expect(posArticle.getByText('نقدی')).toBeVisible()
      await expect(posArticle.getByText('در حال پخت')).toBeVisible()
    } finally {
      await customerContext.close()
      await kitchenContext.close()
    }
  })
})
