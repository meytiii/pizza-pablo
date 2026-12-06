import { expect, test } from '@playwright/test'
import {
  API_BASE,
  backend,
  BLOCK_PHONE,
  FRONTEND_BASE,
  gotoHydrated,
  MANAGER,
  newCustomerPage,
  newStaffPage,
  toPersianDigits,
} from '../helpers/app'

const PRODUCT_SLUG = 'e2e-upload-discount-pizza'
const PRODUCT_NAME = 'پیتزا تخفیف E2E'
// 1x1 transparent PNG; a real image Pillow can decode and convert.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII='

test.describe('Scenario 10 — catalog image upload and customer blocking', () => {
  test('product appears with its uploaded image and a blocked customer gets 403', async ({
    browser,
  }) => {
    const { context: managerContext, page: manager } = await newStaffPage(
      browser,
      MANAGER
    )
    const storefrontContext = await browser.newContext({
      baseURL: FRONTEND_BASE,
      viewport: { width: 1440, height: 960 },
    })
    const storefront = await storefrontContext.newPage()

    let createdProductId: number | null = null
    let blockCustomerId: number | null = null
    let customerContext: Awaited<ReturnType<typeof newCustomerPage>>['context'] | null =
      null

    try {
      // --- Prime the cached menu while the product does not exist yet.
      const primed = await backend(
        manager,
        '/api/v1/storefront/catalog/menu/'
      )
      expect(primed.status).toBe(200)
      const primedProducts = flattenMenu(primed.json)
      expect(primedProducts.some((row) => row.slug === PRODUCT_SLUG)).toBe(false)

      // --- Create the product through the real Backoffice catalog form,
      // including a real PNG file upload.
      await gotoHydrated(manager, '/backoffice/catalog')
      await manager.getByRole('button', { name: 'محصول جدید' }).click()
      const dialog = manager.locator('dialog[open]').first()
      await expect(dialog).toBeVisible()

      await dialog.locator('#pf-name').fill(PRODUCT_NAME)
      await dialog.locator('#pf-slug').fill(PRODUCT_SLUG)
      await dialog.locator('#pf-price').fill('180000')
      await dialog.locator('#pf-compare').fill('220000')
      await dialog.locator('#pf-order').fill('0')
      await dialog.locator('#pf-img').setInputFiles({
        name: 'e2e-product.png',
        mimeType: 'image/png',
        buffer: Buffer.from(PNG_BASE64, 'base64'),
      })
      await expect(
        dialog.getByRole('img', { name: 'پیش‌نمایش تصویر محصول' })
      ).toBeVisible()

      const [createResponse] = await Promise.all([
        manager.waitForResponse(
          (res) =>
            res.url().endsWith('/api/v1/backoffice/catalog/products/') &&
            res.request().method() === 'POST'
        ),
        dialog.getByRole('button', { name: 'ذخیره محصول' }).click(),
      ])
      expect(createResponse.status()).toBe(201)
      const created = (await createResponse.json()) as any
      createdProductId = created.id
      await expect(manager.getByText('محصول جدید ایجاد شد')).toBeVisible()

      // The image was uploaded right after creation and converted to WebP.
      await expect
        .poll(async () => {
          const detail = await backend(
            manager,
            `/api/v1/backoffice/catalog/products/${createdProductId}/`,
            { auth: 'backoffice' }
          )
          return detail.json?.image_url as string | null
        })
        .toBeTruthy()

      const detail = await backend(
        manager,
        `/api/v1/backoffice/catalog/products/${createdProductId}/`,
        { auth: 'backoffice' }
      )
      expect(detail.status).toBe(200)
      expect(detail.json.price).toBe(180_000)
      expect(detail.json.compare_at_price).toBe(220_000)

      // --- The cached menu was primed before the write and must now contain
      // the new product: post-commit cache invalidation worked.
      const after = await backend(manager, '/api/v1/storefront/catalog/menu/')
      expect(after.status).toBe(200)
      const menuProduct = flattenMenu(after.json).find(
        (row) => row.slug === PRODUCT_SLUG
      )
      expect(menuProduct).toBeTruthy()
      expect(menuProduct.price).toBe(180_000)
      expect(menuProduct.compare_at_price).toBe(220_000)
      expect(menuProduct.image_url).toContain('/media/')

      const imageResponse = await storefront.request.get(
        new URL(menuProduct.image_url, API_BASE).toString()
      )
      expect(imageResponse.status()).toBe(200)
      expect(imageResponse.headers()['content-type']).toContain('image/')

      // --- The public storefront renders the product, both prices and the
      // uploaded image immediately after a reload.
      await gotoHydrated(storefront, '/menu')
      const card = storefront
        .locator('article')
        .filter({ hasText: PRODUCT_NAME })
        .first()
      await expect(card).toBeVisible()
      await expect(card.getByText('۱۸۰,۰۰۰ تومان')).toBeVisible()
      await expect(card.getByText('۲۲۰,۰۰۰ تومان')).toBeVisible()
      const cardImage = card.getByRole('img', { name: PRODUCT_NAME })
      await expect(cardImage).toBeVisible()
      await expect
        .poll(async () =>
          cardImage.evaluate((el) => (el as HTMLImageElement).naturalWidth)
        )
        .toBeGreaterThan(0)

      // --- Customer blocking: sign the dedicated customer in first, then
      // block the account from CRM while the storefront session is loaded.
      const blocked = await newCustomerPage(browser, BLOCK_PHONE)
      customerContext = blocked.context
      await gotoHydrated(blocked.page, '/account')
      await expect(blocked.page.locator('#profile-full-name')).toBeVisible()

      await gotoHydrated(manager, '/backoffice/customers')
      await manager.locator('#crm-search').fill(BLOCK_PHONE)
      await manager.locator('#crm-search').press('Enter')
      const customerRow = manager
        .getByRole('button')
        .filter({ hasText: toPersianDigits(BLOCK_PHONE) })
        .first()
      await expect(customerRow).toBeVisible()
      await customerRow.click()

      const customers = await backend(
        manager,
        `/api/v1/backoffice/customers/?search=${BLOCK_PHONE}`,
        { auth: 'backoffice' }
      )
      const matched = (customers.json?.results as any[]).find(
        (row) => row.phone === BLOCK_PHONE
      )
      expect(matched).toBeTruthy()
      blockCustomerId = matched.id

      await manager.getByRole('button', { name: 'مسدودسازی مشتری' }).click()
      await expect(manager.getByText('حساب مشتری مسدود شد')).toBeVisible()

      await blocked.page.locator('#profile-full-name').fill('مشتری مسدود E2E')
      const [denied] = await Promise.all([
        blocked.page.waitForResponse(
          (res) =>
            res.url().endsWith('/api/v1/storefront/auth/me/') &&
            res.request().method() === 'PATCH'
        ),
        blocked.page.getByRole('button', { name: 'ذخیره تغییرات' }).click(),
      ])
      expect(denied.status()).toBe(403)
      await expect(
        blocked.page.getByRole('alert').filter({
          hasText: 'حساب کاربری شما فعال نیست.',
        })
      ).toBeVisible()

      const blockedApi = await backend(
        blocked.page,
        '/api/v1/storefront/auth/me/',
        { method: 'PATCH', auth: 'customer', body: { full_name: 'تلاش دوم' } }
      )
      expect(blockedApi.status).toBe(403)
      expect(blockedApi.json.error.code).toBe('PERMISSION_DENIED')
    } finally {
      if (blockCustomerId !== null) {
        const unblocked = await backend(
          manager,
          `/api/v1/backoffice/crm/customers/${blockCustomerId}/`,
          {
            method: 'PATCH',
            auth: 'backoffice',
            body: { is_blocked: false },
          }
        )
        expect(unblocked.status).toBe(200)
      }
      if (createdProductId !== null) {
        const removed = await backend(
          manager,
          `/api/v1/backoffice/catalog/products/${createdProductId}/`,
          { method: 'DELETE', auth: 'backoffice' }
        )
        expect(removed.status).toBe(204)
      }
      if (customerContext) await customerContext.close()
      await storefrontContext.close()
      await managerContext.close()
    }
  })
})

function flattenMenu(payload: any): any[] {
  const categories = (payload?.categories ?? []) as any[]
  return categories.flatMap((category) => category.products ?? [])
}
