import { expect, test } from '@playwright/test'
import {
  backend,
  CHECKOUT_PHONE,
  createPaidOnlineOrder,
  gotoHydrated,
  MANAGER,
  newCustomerPage,
  newStaffPage,
  storefrontProduct,
  toPersianDigits,
} from '../helpers/app'

test.describe('Scenario 7 — order cancellation and refund receipt', () => {
  test('manager cancels a paid order and the customer sees the refund metadata', async ({
    browser,
  }) => {
    const { context: customerContext, page: customer } = await newCustomerPage(
      browser,
      CHECKOUT_PHONE
    )
    const product = await storefrontProduct(customer, 'پیتزا پپرونی')
    const order = await createPaidOnlineOrder(customer, product.id)

    expect(order.payment_status).toBe('PAID')
    expect(order.status).toBe('PROCESSING')
    expect(order.daily_number).toBeGreaterThan(0)

    const { context: staffContext, page: manager } = await newStaffPage(
      browser,
      MANAGER
    )

    try {
      await gotoHydrated(manager, '/backoffice/orders')
      await manager
        .locator('#ord-search')
        .fill(String(order.daily_number))
      await manager.getByRole('button', { name: 'اعمال فیلتر' }).click()

      const row = manager
        .locator('tr')
        .filter({
          hasText: `نوبت ${toPersianDigits(order.daily_number)}`,
        })
        .first()
      await expect(row).toBeVisible()
      await row.getByRole('button', { name: 'جزئیات' }).click()

      const dialog = manager.locator('dialog[open]').first()
      await expect(dialog).toBeVisible()
      await expect(
        dialog.getByRole('heading', { name: /جزئیات سفارش/ })
      ).toBeVisible()

      // --- Cancel the paid order: payment moves to AWAITING_REFUND.
      await dialog.locator('#detail-cancel-reason').fill('انصراف مشتری در E2E')
      await dialog.getByRole('button', { name: 'لغو سفارش' }).click()
      await expect(manager.getByText('سفارش لغو شد').first()).toBeVisible()

      const refundCard = dialog.locator('#refund-card')
      await expect(refundCard).toBeVisible()
      await refundCard.fill('6037991122334455')
      await dialog.locator('#refund-trace').fill('REF-998877')
      await dialog
        .getByRole('button', { name: 'ثبت نهایی عودت وجه' })
        .click()
      await expect(
        manager.getByText('اطلاعات عودت وجه ثبت شد').first()
      ).toBeVisible()

      await expect(dialog.getByText('6037991122334455')).toBeVisible()
      await expect(dialog.getByText('REF-998877')).toBeVisible()
      await expect(
        dialog.getByText(/عودت وجه به شماره کارت/)
      ).toBeVisible()

      // --- The customer's own order page shows REFUNDED plus the same
      // card number and tracking code, without any staff context.
      await gotoHydrated(customer, `/orders/${order.id}`)
      await expect(
        customer.getByText('این سفارش لغو شده است').first()
      ).toBeVisible()
      await expect(
        customer.getByText('مبلغ سفارش به حساب شما بازگردانده شد.')
      ).toBeVisible()
      await expect(customer.getByText('6037991122334455')).toBeVisible()
      await expect(customer.getByText('REF-998877')).toBeVisible()

      const refunded = await backend(
        customer,
        `/api/v1/storefront/orders/${order.id}/`,
        { auth: 'customer' }
      )
      expect(refunded.status).toBe(200)
      expect(refunded.json.status).toBe('CANCELED')
      expect(refunded.json.payment_status).toBe('REFUNDED')
      expect(refunded.json.refund_card_number).toBe('6037991122334455')
      expect(refunded.json.refund_tracking_code).toBe('REF-998877')
    } finally {
      await customerContext.close()
      await staffContext.close()
    }
  })
})
