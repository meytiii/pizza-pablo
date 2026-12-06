import { expect, test } from '@playwright/test'
import { collectIssues, gotoHydrated, readSession } from '../helpers/app'

const SESSION_KEY = 'pizza_pablo_session_v1'

test.describe('Scenario 1 — public storefront, discounts, stale JWT', () => {
  test('home and menu render categories and discounted pricing without 5xx', async ({
    page,
  }) => {
    const issues = collectIssues(page)

    const home = await gotoHydrated(page, '/')
    expect(home?.status()).toBe(200)
    await expect(
      page.getByRole('img', { name: 'میز غذاهای دست‌ساز پیتزا پابلو' })
    ).toBeVisible()

    const menu = await gotoHydrated(page, '/menu')
    expect(menu?.status()).toBe(200)

    const categories = page.getByRole('group', {
      name: 'دسته‌بندی‌های اصلی منو',
    })
    await expect(categories).toBeVisible()
    await expect(
      categories.getByRole('button', { name: /پیتزا/ })
    ).toBeVisible()
    await expect(
      categories.getByRole('button', { name: /نوشیدنی/ })
    ).toBeVisible()

    await expect(page.getByText('پیتزا پپرونی').first()).toBeVisible()
    // Discount badge + struck-through compare-at price come from the backend
    // contract (compare_at_price / discount_percent / is_discounted).
    await expect(page.getByText(/[۰-۹]+٪ تخفیف/).first()).toBeVisible()
    await expect(page.getByText('۲۶۵,۰۰۰ تومان').first()).toBeVisible()

    expect(issues.serverErrors).toEqual([])
    expect(issues.pageErrors).toEqual([])
    expect(
      issues.consoleErrors.filter((text) => /\b500\b|Internal Server Error/i.test(text))
    ).toEqual([])
  })

  test('product detail page renders the discounted price', async ({ page }) => {
    const issues = collectIssues(page)
    const response = await gotoHydrated(page, '/products/pepperoni-pizza')
    expect(response?.status()).toBe(200)

    await expect(page.locator('h1').first()).toContainText('پیتزا پپرونی')
    await expect(page.getByText(/[۰-۹]+٪ تخفیف/).first()).toBeVisible()
    await expect(page.getByText('۲۳۵,۰۰۰ تومان').first()).toBeVisible()
    await expect(page.getByText('۲۶۵,۰۰۰ تومان').first()).toBeVisible()

    expect(issues.serverErrors).toEqual([])
    expect(issues.pageErrors).toEqual([])
  })

  test('garbage stored JWT does not break public pages', async ({ page }) => {
    await page.addInitScript((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          accessToken: 'not.a.valid.jwt',
          refreshToken: 'also-not-a-valid-refresh',
          csrfToken: null,
        })
      )
    }, SESSION_KEY)

    const issues = collectIssues(page)

    const menuResponse = await gotoHydrated(page, '/menu')
    expect(menuResponse?.status()).toBe(200)
    await expect(page.getByText('پیتزا پپرونی').first()).toBeVisible()

    // Let the failed /auth/me/ hydration settle.
    await expect
      .poll(async () => (await readSession(page)).accessToken, {
        timeout: 20_000,
      })
      .toBeNull()

    const detailResponse = await gotoHydrated(page, '/products/pepperoni-pizza')
    expect(detailResponse?.status()).toBe(200)
    await expect(page.locator('h1').first()).toContainText('پیتزا پپرونی')

    // Public catalog calls must never be rejected for the stale token.
    expect(
      issues.unauthorized.filter((url) => url.includes('/catalog/'))
    ).toEqual([])
    expect(issues.serverErrors).toEqual([])
    expect(issues.pageErrors).toEqual([])
  })
})
