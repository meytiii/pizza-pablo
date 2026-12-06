import { expect, test } from '@playwright/test'
import {
  backend,
  CUSTOMER_PHONE,
  fillOtp,
  gotoHydrated,
  readSession,
  requestOtp,
} from '../helpers/app'

test.describe('Scenario 2 — customer OTP auth and form errors', () => {
  test('invalid phone shows a readable Persian validation error', async ({
    page,
  }) => {
    await gotoHydrated(page, '/menu')
    await page
      .getByRole('button', { name: 'ورود', exact: true })
      .first()
      .click()

    const dialog = page.locator('dialog[open]').first()
    await expect(dialog).toBeVisible()

    await page.locator('#auth-phone-input').fill('12345')
    const [response] = await Promise.all([
      page.waitForResponse((res) =>
        res.url().includes('/api/v1/storefront/auth/otp/request/')
      ),
      page.getByRole('button', { name: 'ارسال کد تایید' }).click(),
    ])

    expect(response.status()).toBe(422)
    const error = page.locator('#auth-phone-error')
    await expect(error).toBeVisible()
    await expect(error).toContainText('شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.')
    // The modal must stay usable rather than crash or close.
    await expect(page.locator('#auth-phone-input')).toBeVisible()
    await expect(page.locator('#auth-phone-input')).toHaveAttribute(
      'aria-invalid',
      'true'
    )
  })

  test('wrong OTP shows error, correct dev_code logs the customer in', async ({
    page,
  }) => {
    await gotoHydrated(page, '/menu')
    const { code } = await requestOtp(page, CUSTOMER_PHONE)

    const wrongCode =
      String((Number(code[0]) + 1) % 10) + code.slice(1)
    await fillOtp(page, wrongCode)

    const codeError = page.locator('#auth-code-error')
    await expect(codeError).toBeVisible()
    await expect(codeError).toContainText('کد تایید نادرست است.')
    // Still on the OTP step.
    await expect(
      page.getByRole('group', { name: 'کد تایید ۶ رقمی' })
    ).toBeVisible()

    await fillOtp(page, code)
    await expect(page.locator('dialog[open]')).toHaveCount(0, {
      timeout: 30_000,
    })

    await expect
      .poll(async () => (await readSession(page)).accessToken)
      .toBeTruthy()

    // Mehydrate: /auth/me/ returns the profile and the account page shows it.
    const me = await backend(page, '/api/v1/storefront/auth/me/', {
      auth: 'customer',
    })
    expect(me.status).toBe(200)
    expect(me.json.phone).toBe(CUSTOMER_PHONE)

    await gotoHydrated(page, '/account')
    await expect(
      page.getByText('۰۹۱۲۳۴۵۶۷۸۹').first()
    ).toBeVisible()
  })
})
