import { expect, type Browser, type Page } from '@playwright/test'

export const API_BASE = 'http://127.0.0.1:8000'
export const FRONTEND_BASE = 'http://127.0.0.1:3000'

export const MANAGER = { phone: '09120000001', password: 'TestPass123!' }
export const CASHIER = { phone: '09120000002', password: 'TestPass123!' }
export const CUSTOMER_PHONE = '09123456789'
export const CHECKOUT_PHONE = '09121111111'
export const CLOSED_STORE_PHONE = '09124444444'
export const BLOCK_PHONE = '09123333333'
export const PROMO_CODE = 'E2E10'
export const REWARD_TITLE = 'جایزه ۲۰٪ E2E'

const SESSION_KEY = 'pizza_pablo_session_v1'

export interface SessionSnapshot {
  accessToken: string | null
  refreshToken: string | null
  csrfToken: string | null
}

/**
 * Navigate and wait for Nuxt's client app to mount. On a cold Vite dev server
 * the HTML is served before hydration, so clicking immediately can fall back
 * to native browser behaviour (e.g. a GET form submission).
 */
export async function gotoHydrated(page: Page, path: string) {
  const response = await page.goto(path)
  await page.waitForFunction(
    () => {
      const app = (window as any).useNuxtApp?.()
      return (
        Boolean((document.querySelector('#__nuxt') as any)?.__vue_app__) &&
        app?.isHydrating === false
      )
    },
    undefined,
    { timeout: 45_000 }
  )
  return response
}

export async function readSession(page: Page): Promise<SessionSnapshot> {
  const raw = await page.evaluate(
    (key) => window.localStorage.getItem(key),
    SESSION_KEY
  )
  if (!raw) return { accessToken: null, refreshToken: null, csrfToken: null }
  try {
    const parsed = JSON.parse(raw) as Partial<SessionSnapshot>
    return {
      accessToken: parsed.accessToken ?? null,
      refreshToken: parsed.refreshToken ?? null,
      csrfToken: parsed.csrfToken ?? null,
    }
  } catch {
    return { accessToken: null, refreshToken: null, csrfToken: null }
  }
}

export async function csrfFromCookies(page: Page): Promise<string | null> {
  const cookies = await page.context().cookies(API_BASE)
  const cookie = cookies.find((item) => item.name === 'csrftoken')
  return cookie?.value ?? null
}

interface BackendOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  auth?: 'customer' | 'backoffice' | 'none'
}

export interface BackendResponse {
  status: number
  json: any
  text: string
}

/** Call the Django API through the browser context (cookies shared). */
export async function backend(
  page: Page,
  path: string,
  options: BackendOptions = {}
): Promise<BackendResponse> {
  const method = options.method ?? 'GET'
  const auth = options.auth ?? 'none'
  const headers: Record<string, string> = {}

  if (auth === 'customer') {
    const session = await readSession(page)
    if (session.accessToken) {
      headers.Authorization = `Bearer ${session.accessToken}`
    }
  }
  if (auth === 'backoffice' && method !== 'GET') {
    const csrf = (await readSession(page)).csrfToken ?? (await csrfFromCookies(page))
    if (csrf) headers['X-CSRFToken'] = csrf
  }

  const response = await page.request.fetch(`${API_BASE}${path}`, {
    method,
    headers,
    data: options.body,
    failOnStatusCode: false,
  })
  const text = await response.text()
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { status: response.status(), json, text }
}

export async function loginStaff(
  page: Page,
  account: { phone: string; password: string }
): Promise<void> {
  await gotoHydrated(page, '/backoffice/login')
  await page.locator('#staff-phone').fill(account.phone)
  await page.locator('#staff-password').fill(account.password)
  await page.getByRole('button', { name: 'ورود به پنل مدیریت' }).click()
  await page.waitForURL(/\/backoffice$/, { timeout: 30_000 })
  await expect(
    page.getByRole('button', { name: 'خروج' })
  ).toBeVisible({ timeout: 30_000 })
}

export async function logoutStaff(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'خروج' }).click()
  await page.waitForURL(/\/backoffice\/login/, { timeout: 30_000 })
}

/**
 * Open the storefront login modal, request an OTP and return the sandbox
 * `dev_code` echoed by the backend. Leaves the modal on the OTP step.
 */
export async function requestOtp(
  page: Page,
  phone: string
): Promise<{ code: string }> {
  const loginButton = page
    .getByRole('button', { name: 'ورود', exact: true })
    .first()
  await loginButton.click()

  const dialog = page.locator('dialog[open]').first()
  await expect(dialog).toBeVisible()

  await page.locator('#auth-phone-input').fill(phone)
  const [response] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().includes('/api/v1/storefront/auth/otp/request/') &&
        res.request().method() === 'POST'
    ),
    page.getByRole('button', { name: 'ارسال کد تایید' }).click(),
  ])

  expect(response.status()).toBe(200)
  const payload = (await response.json()) as { dev_code?: string }
  expect(payload.dev_code, 'DEBUG + sandbox must return dev_code').toMatch(
    /^\d{6}$/
  )

  await expect(
    page.getByRole('group', { name: 'کد تایید ۶ رقمی' })
  ).toBeVisible()
  return { code: payload.dev_code as string }
}

export async function fillOtp(page: Page, code: string): Promise<void> {
  const group = page.getByRole('group', { name: 'کد تایید ۶ رقمی' })
  await group.locator('input').first().fill(code)
}

export async function loginCustomer(page: Page, phone: string): Promise<void> {
  await gotoHydrated(page, '/menu')
  const { code } = await requestOtp(page, phone)
  await fillOtp(page, code)

  await expect(page.locator('dialog[open]')).toHaveCount(0, {
    timeout: 30_000,
  })
  await expect
    .poll(async () => (await readSession(page)).accessToken, {
      timeout: 20_000,
    })
    .toBeTruthy()
}

/**
 * Intercept the outbound Zarinpal StartPay redirect and send the browser
 * straight to the real backend callback. Returns the captured authority.
 */
export async function interceptZarinpal(page: Page, status: 'OK' | 'NOK' = 'OK') {
  const captured: { authority: string | null } = { authority: null }
  await page.route('**/pg/StartPay/**', async (route) => {
    const url = route.request().url()
    const authority = url.split('/pg/StartPay/')[1]?.split(/[?#]/)[0] ?? ''
    captured.authority = authority
    const callback =
      `${API_BASE}/api/v1/storefront/payments/callback/` +
      `?Authority=${encodeURIComponent(authority)}&Status=${status}`
    await route.fulfill({
      status: 302,
      headers: { location: callback },
    })
  })
  return captured
}

export interface PageIssues {
  consoleErrors: string[]
  serverErrors: string[]
  pageErrors: string[]
  unauthorized: string[]
  forbidden: string[]
}

/** Record console errors, uncaught exceptions and 5xx/401 responses. */
export function collectIssues(page: Page): PageIssues {
  const issues: PageIssues = {
    consoleErrors: [],
    serverErrors: [],
    pageErrors: [],
    unauthorized: [],
    forbidden: [],
  }
  page.on('console', (message) => {
    if (message.type() === 'error') issues.consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => issues.pageErrors.push(String(error)))
  page.on('response', (response) => {
    if (response.status() >= 500) {
      issues.serverErrors.push(`${response.status()} ${response.url()}`)
    }
    if (response.status() === 401) {
      issues.unauthorized.push(response.url())
    }
    if (response.status() === 403) {
      issues.forbidden.push(response.url())
    }
  })
  return issues
}

export function toPersianDigits(value: number | string): string {
  const digits = '۰۱۲۳۴۵۶۷۸۹'
  return String(value).replace(/[0-9]/g, (ch) => digits[Number(ch)] ?? ch)
}

export function formatTomanFa(amount: number): string {
  // Mirrors the frontend's formatToman(): en-US grouping + Persian digits.
  const grouped = new Intl.NumberFormat('en-US').format(amount)
  return `${toPersianDigits(grouped)} تومان`
}

export function toEnglishDigits(value: string): string {
  return value
    .replace(/[\u06f0-\u06f9]/g, (ch) =>
      String(ch.charCodeAt(0) - 0x06f0)
    )
    .replace(/[\u0660-\u0669]/g, (ch) =>
      String(ch.charCodeAt(0) - 0x0660)
    )
}

export interface BrowserPage {
  context: Awaited<ReturnType<Browser['newContext']>>
  page: Page
}

/** A dedicated browser context so two roles can act concurrently. */
export async function newCustomerPage(
  browser: Browser,
  phone: string
): Promise<BrowserPage> {
  const context = await browser.newContext({
    baseURL: FRONTEND_BASE,
    viewport: { width: 1440, height: 960 },
  })
  const page = await context.newPage()
  await loginCustomer(page, phone)
  return { context, page }
}

export async function newStaffPage(
  browser: Browser,
  account: { phone: string; password: string }
): Promise<BrowserPage> {
  const context = await browser.newContext({
    baseURL: FRONTEND_BASE,
    viewport: { width: 1440, height: 960 },
  })
  const page = await context.newPage()
  await loginStaff(page, account)
  return { context, page }
}

export interface StorefrontProduct {
  id: number
  name: string
  slug: string
  price: number
}

/** Look up a seeded product through the public catalog API. */
export async function storefrontProduct(
  page: Page,
  name: string
): Promise<StorefrontProduct> {
  const response = await backend(
    page,
    '/api/v1/storefront/catalog/products/?limit=100'
  )
  expect(response.status).toBe(200)
  const product = (response.json?.results as StorefrontProduct[]).find(
    (row) => row.name === name
  )
  expect(product, `seeded product ${name} must exist`).toBeTruthy()
  return product as StorefrontProduct
}

/**
 * Create and pay an online order as the signed-in customer, without leaving
 * the browser context. Uses the DEBUG-only fake gateway through the real
 * callback endpoint, exactly like the browser checkout flow does.
 */
export async function createPaidOnlineOrder(
  page: Page,
  productId: number,
  quantity = 1
): Promise<any> {
  const created = await backend(page, '/api/v1/storefront/orders/', {
    method: 'POST',
    auth: 'customer',
    body: {
      delivery_type: 'PICKUP',
      address_id: null,
      items: [{ product_id: productId, quantity }],
    },
  })
  expect(created.status).toBe(201)

  const started = await backend(page, '/api/v1/storefront/payments/request/', {
    method: 'POST',
    auth: 'customer',
    body: { order_id: created.json.id },
  })
  expect(started.status).toBe(201)
  expect(String(started.json.authority)).toMatch(/^E2E[A-F0-9]+$/)

  const callback = await backend(
    page,
    `/api/v1/storefront/payments/callback/?Authority=${encodeURIComponent(
      started.json.authority
    )}&Status=OK&format=json`
  )
  expect(callback.status).toBe(200)

  const detail = await backend(
    page,
    `/api/v1/storefront/orders/${created.json.id}/`,
    { auth: 'customer' }
  )
  expect(detail.status).toBe(200)
  expect(detail.json.payment_status).toBe('PAID')
  return detail.json
}

/** Open a shift when none is active so POS order creation is allowed. */
export async function ensureOpenShift(page: Page): Promise<any> {
  const current = await backend(
    page,
    '/api/v1/backoffice/shifts/current/',
    { auth: 'backoffice' }
  )
  expect(current.status).toBe(200)
  if (current.json?.active_shift) return current.json.active_shift

  const opened = await backend(page, '/api/v1/backoffice/shifts/open/', {
    method: 'POST',
    auth: 'backoffice',
    body: { opening_float: 500_000 },
  })
  expect(opened.status).toBe(201)
  return opened.json
}

/** Create a paid in-store POS order through the Backoffice API. */
export async function createPosOrder(
  page: Page,
  productId: number,
  options: { delivery_type?: string; payment_method?: string } = {}
): Promise<any> {
  await ensureOpenShift(page)
  const response = await backend(page, '/api/v1/backoffice/orders/pos/', {
    method: 'POST',
    auth: 'backoffice',
    body: {
      delivery_type: options.delivery_type ?? 'DINE_IN',
      payment_method: options.payment_method ?? 'CASH',
      items: [{ product_id: productId, quantity: 1 }],
    },
  })
  expect(response.status).toBe(201)
  return response.json
}
