import { expect, test } from '@playwright/test'
import {
  API_BASE,
  backend,
  CHECKOUT_PHONE,
  collectIssues,
  gotoHydrated,
  interceptZarinpal,
  loginCustomer,
  PROMO_CODE,
} from '../helpers/app'

test.describe('Scenario 3 — cart, promos, checkout, payment, live tracking', () => {
  test('invalid promo is rejected, valid promo pays and tracking works', async ({
    page,
  }) => {
    const issues = collectIssues(page)

    await loginCustomer(page, CHECKOUT_PHONE)
    await gotoHydrated(page, '/menu')

    // Main product + add-on through the real product modal.
    await page
      .getByRole('button', { name: 'مشاهده جزئیات پیتزا پپرونی' })
      .click()
    const productDialog = page.locator('dialog[open]').first()
    await expect(productDialog).toBeVisible()
    await productDialog
      .getByRole('button', { name: 'افزایش پنیر اضافه' })
      .click()
    await productDialog
      .getByRole('button', { name: 'افزودن به سبد خرید' })
      .click()
    await expect(productDialog).toHaveCount(0)

    await page.getByRole('button', { name: 'مشاهده سبد خرید' }).click()
    await expect(
      page.getByRole('dialog', { name: 'سبد خرید شما' })
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'ادامه و تکمیل سفارش' })
      .click()
    await page.waitForURL(/\/checkout$/)

    // --- Negative: unknown promo code keeps the backend's Persian message.
    await page.locator('#checkout-promo-code').fill('INVALID999')
    await page.getByRole('button', { name: 'اعمال', exact: true }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'کد تخفیف' })).toContainText(
      'کد تخفیف یافت نشد.'
    )
    await expect(page.getByText('کد تخفیف یافت نشد.')).toBeVisible()

    // --- Happy path: valid reusable promo.
    await page.locator('#checkout-promo-code').fill(PROMO_CODE)
    await page.getByRole('button', { name: 'اعمال', exact: true }).click()
    await expect(
      page.getByText(`کد ${PROMO_CODE} اعمال شد`)
    ).toBeVisible()

    // Delivery address (the seed clears this customer's addresses).
    await page.locator('#addr-title').fill('خانه E2E')
    await page.locator('#addr-recipient').fill('مشتری آزمایشی')
    await page.locator('#addr-phone').fill(CHECKOUT_PHONE)
    await page
      .locator('#addr-text')
      .fill('تهران، خیابان ولیعصر، کوچه آزمایشی، پلاک ۱۰، واحد ۲')
    await page.getByRole('button', { name: 'ذخیره آدرس' }).click()
    await expect(page.getByText('آدرس جدید ثبت شد')).toBeVisible()
    await expect(
      page.getByText('تهران، خیابان ولیعصر، کوچه آزمایشی، پلاک ۱۰، واحد ۲')
    ).toBeVisible()

    const captured = await interceptZarinpal(page, 'OK')
    await page
      .getByRole('button', { name: /ثبت سفارش و پرداخت/ })
      .click()

    await page.waitForURL(/\/payment\/result\?/, { timeout: 60_000 })
    expect(captured.authority).toMatch(/^E2E[A-F0-9]+$/)

    await expect(
      page.getByText('پرداخت با موفقیت انجام شد')
    ).toBeVisible({ timeout: 30_000 })

    const resultUrl = new URL(page.url())
    expect(resultUrl.searchParams.get('status')).toBe('success')
    const orderId = Number(resultUrl.searchParams.get('order_id'))
    expect(orderId).toBeGreaterThan(0)

    // The paid order is visible to the customer and the detail page polls it.
    await page
      .getByRole('button', { name: 'پیگیری زنده سفارش' })
      .click()
    await page.waitForURL(new RegExp(`/orders/${orderId}$`))
    await expect(page.locator('h1').first()).toContainText('سفارش نوبت')
    await expect(page.getByText('در حال آماده‌سازی').first()).toBeVisible()

    // B-8: short-lived stream token opens the SSE stream without a 401.
    const tokenResponse = await backend(
      page,
      `/api/v1/storefront/orders/${orderId}/stream-token/`,
      { method: 'POST', auth: 'customer' }
    )
    expect(tokenResponse.status).toBe(200)
    const streamToken = tokenResponse.json?.stream_token as string
    expect(streamToken).toBeTruthy()

    const streamStatus = await page.evaluate(
      async ({ base, id, token }) => {
        return await new Promise<number>((resolve) => {
          const source = new EventSource(
            `${base}/api/v1/storefront/orders/${id}/stream/?stream_token=${encodeURIComponent(
              token
            )}`
          )
          const timer = window.setTimeout(() => {
            source.close()
            resolve(0)
          }, 15_000)
          source.onopen = () => {
            window.clearTimeout(timer)
            source.close()
            resolve(200)
          }
          source.onerror = () => {
            window.clearTimeout(timer)
            source.close()
            resolve(500)
          }
        })
      },
      { base: API_BASE, id: orderId, token: streamToken }
    )
    expect(streamStatus).toBe(200)

    // The token is bound to this order: a token for another order is refused
    // with the standard authentication error (401), not treated as valid.
    const mismatched = await page.request.get(
      `${API_BASE}/api/v1/storefront/orders/${orderId + 1}/stream/?stream_token=${encodeURIComponent(
        streamToken
      )}`,
      { headers: { Accept: 'text/event-stream' } }
    )
    expect(mismatched.status()).toBe(401)

    const unauthorized = issues.unauthorized.filter(
      (url) => !url.includes('/auth/me/')
    )
    expect(unauthorized).toEqual([])
    expect(issues.forbidden).toEqual([])
    expect(issues.serverErrors).toEqual([])
  })
})
