import { expect, test } from '@playwright/test'
import {
  backend,
  CASHIER,
  gotoHydrated,
  loginStaff,
  MANAGER,
} from '../helpers/app'

test.describe('Scenario 4 — backoffice cookies, CSRF and RBAC', () => {
  test('cashier is blocked from manager-only pages and APIs', async ({
    page,
  }) => {
    await loginStaff(page, CASHIER)

    // The sidebar is role-filtered: manager links are not rendered.
    await expect(
      page.getByRole('link', { name: 'صندوق فروش' })
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'هزینه‌های روزانه' })
    ).toHaveCount(0)

    for (const path of [
      '/backoffice/expenses',
      '/backoffice/finance',
      '/backoffice/staff',
    ]) {
      await gotoHydrated(page, path)
      await expect(page.getByText('دسترسی محدود')).toBeVisible()
    }

    // The API enforces the same rule, not just the UI.
    const list = await backend(page, '/api/v1/backoffice/expenses/', {
      auth: 'backoffice',
    })
    expect(list.status).toBe(403)

    const create = await backend(page, '/api/v1/backoffice/expenses/', {
      method: 'POST',
      auth: 'backoffice',
      body: {
        title: 'تلاش غیرمجاز',
        category: 'INGREDIENTS',
        amount: 1000,
        expense_date: new Date().toISOString().slice(0, 10),
        notes: '',
      },
    })
    expect(create.status).toBe(403)

    const reports = await backend(
      page,
      '/api/v1/backoffice/reports/profit-loss/?period=7d',
      { auth: 'backoffice' }
    )
    expect(reports.status).toBe(403)
  })

  test('manager gets full access and CSRF-protected writes succeed', async ({
    page,
  }) => {
    await loginStaff(page, MANAGER)

    for (const label of [
      'صندوق فروش',
      'هزینه‌های روزانه',
      'گزارش‌های مالی',
      'کارمندان',
    ]) {
      await expect(page.getByRole('link', { name: label })).toBeVisible()
    }

    await gotoHydrated(page, '/backoffice/expenses')
    await expect(
      page.getByRole('button', { name: 'ثبت هزینه جدید' })
    ).toBeVisible()

    await gotoHydrated(page, '/backoffice/finance')
    await expect(
      page.getByRole('tab', { name: 'تسویه روزانه' })
    ).toBeVisible()

    await gotoHydrated(page, '/backoffice/staff')
    await expect(
      page.getByRole('button', { name: 'افزودن کارمند' })
    ).toBeVisible()

    // Session cookie + X-CSRFToken: a real PATCH through the CMS form.
    await gotoHydrated(page, '/backoffice/cms')
    await expect(page.locator('#rs-support-phone')).toBeVisible()
    await page.locator('#rs-support-phone').fill('021-99887766')
    const [patch] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/backoffice/cms/restaurant-settings/') &&
          ['PATCH', 'PUT'].includes(res.request().method())
      ),
      page
        .getByRole('button', { name: 'ذخیره تنظیمات رستوران' })
        .click(),
    ])
    expect(patch.status()).toBe(200)
    await expect(
      page.getByText('تنظیمات رستوران ذخیره و در فروشگاه اعمال شد')
    ).toBeVisible()

    const settings = await backend(
      page,
      '/api/v1/backoffice/cms/restaurant-settings/',
      { auth: 'backoffice' }
    )
    expect(settings.status).toBe(200)
    expect(settings.json.support_phone).toBe('021-99887766')
  })
})
