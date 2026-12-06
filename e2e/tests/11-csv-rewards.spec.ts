import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import {
  backend,
  CHECKOUT_PHONE,
  formatTomanFa,
  gotoHydrated,
  interceptZarinpal,
  MANAGER,
  newCustomerPage,
  newStaffPage,
  REWARD_TITLE,
  storefrontProduct,
} from '../helpers/app'

const ORDER_HEADERS =
  'شناسه سفارش,شماره روزانه,تاریخ ثبت,تاریخ پرداخت,نوع تحویل,روش پرداخت,وضعیت سفارش,وضعیت پرداخت,نام مشتری,شماره تماس,کد اشتراک,مبلغ اقلام,هزینه ارسال,هزینه بسته‌بندی,کد تخفیف,مبلغ تخفیف,عنوان جایزه,تخفیف جایزه,مبلغ نهایی'
const EXPENSE_HEADERS =
  'شناسه,تاریخ هزینه,دسته‌بندی,عنوان,مبلغ (تومان),توضیحات,ثبت‌کننده'

const BOM = Buffer.from([0xef, 0xbb, 0xbf])

async function downloadCsv(page: Page, buttonName: string) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: buttonName }).click(),
  ])
  const filePath = await download.path()
  expect(filePath).toBeTruthy()
  const bytes = await readFile(filePath as string)
  return { download, bytes }
}

function csvRows(bytes: Buffer): string[] {
  expect(bytes.subarray(0, 3).equals(BOM)).toBe(true)
  return bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
}

test.describe('Scenario 11 — CSV exports and loyalty reward checkout', () => {
  test('exports start with a UTF-8 BOM and a checkout reward discount is accepted', async ({
    browser,
  }) => {
    const { context: customerContext, page: customer } = await newCustomerPage(
      browser,
      CHECKOUT_PHONE
    )
    const { context: managerContext, page: manager } = await newStaffPage(
      browser,
      MANAGER
    )

    try {
      const product = await storefrontProduct(customer, 'پیتزا پپرونی')

      // --- Add the discounted pizza and go to checkout.
      await gotoHydrated(customer, '/menu')
      await customer
        .getByRole('button', { name: 'مشاهده جزئیات پیتزا پپرونی' })
        .click()
      const productDialog = customer.locator('dialog[open]').first()
      await expect(productDialog).toBeVisible()
      await productDialog
        .getByRole('button', { name: 'افزودن به سبد خرید' })
        .click()
      await expect(productDialog).toHaveCount(0)

      await customer.getByRole('button', { name: 'مشاهده سبد خرید' }).click()
      await customer
        .getByRole('button', { name: 'ادامه و تکمیل سفارش' })
        .click()
      await customer.waitForURL(/\/checkout$/)
      await customer
        .getByRole('radio', { name: /تحویل حضوری از رستوران/ })
        .check()

      // --- Apply the seeded loyalty reward and verify the summary discount.
      const rewardSelect = customer.locator('#checkout-reward-select')
      await expect(rewardSelect).toBeVisible({ timeout: 30_000 })
      await rewardSelect.click()
      await customer.getByRole('option', { name: REWARD_TITLE }).click()

      const expectedDiscount = Math.floor(product.price * 0.2)
      await expect(
        customer.getByText(`تخفیف جایزه (${REWARD_TITLE})`)
      ).toBeVisible()
      await expect(
        customer.getByText(`- ${formatTomanFa(expectedDiscount)}`)
      ).toBeVisible()

      const expectedTotal = product.price + 15_000 - expectedDiscount
      await expect(
        customer.getByRole('button', {
          name: `ثبت سفارش و پرداخت (${formatTomanFa(expectedTotal)})`,
        })
      ).toBeEnabled()

      const captured = await interceptZarinpal(customer, 'OK')
      const [createResponse] = await Promise.all([
        customer.waitForResponse(
          (res) =>
            res.url().endsWith('/api/v1/storefront/orders/') &&
            res.request().method() === 'POST'
        ),
        customer
          .getByRole('button', { name: /ثبت سفارش و پرداخت/ })
          .click(),
      ])
      expect(createResponse.status()).toBe(201)
      const created = (await createResponse.json()) as any
      expect(created.reward_title_snapshot).toBe(REWARD_TITLE)
      expect(created.reward_discount_amount).toBe(expectedDiscount)
      expect(created.total_amount).toBe(expectedTotal)

      await customer.waitForURL(/\/payment\/result\?/, { timeout: 60_000 })
      expect(captured.authority).toMatch(/^E2E[A-F0-9]+$/)
      await expect(
        customer.getByText('پرداخت با موفقیت انجام شد')
      ).toBeVisible({ timeout: 30_000 })

      const paid = await backend(
        customer,
        `/api/v1/storefront/orders/${created.id}/`,
        { auth: 'customer' }
      )
      expect(paid.status).toBe(200)
      expect(paid.json.payment_status).toBe('PAID')
      expect(paid.json.reward_title_snapshot).toBe(REWARD_TITLE)
      expect(paid.json.reward_discount_amount).toBe(expectedDiscount)

      // --- Create an expense to make the expenses export deterministic even
      // when this spec runs alone.
      const expenseTitle = `هزینه صادرات CSV ${Date.now()}`
      const expense = await backend(manager, '/api/v1/backoffice/expenses/', {
        method: 'POST',
        auth: 'backoffice',
        body: {
          title: expenseTitle,
          category: 'INGREDIENTS',
          amount: 150_000,
          expense_date: new Date().toISOString().slice(0, 10),
          notes: 'ثبت‌شده برای سناریوی E2E خروجی CSV',
        },
      })
      expect(expense.status).toBe(201)

      // --- Both exports from the finance page.
      await gotoHydrated(manager, '/backoffice/finance')
      await manager.getByRole('tab', { name: 'سود و زیان دوره' }).click()
      await expect(
        manager.getByRole('button', { name: 'CSV سفارش‌ها' })
      ).toBeVisible()

      const ordersCsv = await downloadCsv(manager, 'CSV سفارش‌ها')
      expect(ordersCsv.download.suggestedFilename()).toBe('orders-export.csv')
      const orderRows = csvRows(ordersCsv.bytes)
      expect(orderRows[0]).toBe(ORDER_HEADERS)
      expect(orderRows.length).toBeGreaterThan(1)
      const createdRow = orderRows.find((line) =>
        line.startsWith(`${created.id},`)
      )
      expect(createdRow).toBeTruthy()
      expect(createdRow!).toContain(`,${product.price},`)

      const expensesCsv = await downloadCsv(manager, 'CSV هزینه‌ها')
      expect(expensesCsv.download.suggestedFilename()).toBe(
        'expenses-export.csv'
      )
      const expenseRows = csvRows(expensesCsv.bytes)
      expect(expenseRows[0]).toBe(EXPENSE_HEADERS)
      expect(
        expenseRows.some(
          (line) =>
            line.includes(expenseTitle) && line.includes('150000')
        )
      ).toBe(true)
    } finally {
      await customerContext.close()
      await managerContext.close()
    }
  })
})
