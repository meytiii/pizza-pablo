import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const here = path.dirname(fileURLToPath(import.meta.url))
const backendDir = path.resolve(here, '../backend')
const frontendDir = path.resolve(here, '../frontend')
const python = path.join(backendDir, 'venv', 'Scripts', 'python.exe')

const backendEnv = {
  ...process.env,
  DEBUG: 'true',
  PYTHONIOENCODING: 'utf-8',
  CACHE_BACKEND: 'locmem',
  // Never contact Zarinpal from an E2E run: the browser intercepts the
  // gateway URL and the backend verifies through its DEBUG-only fake client.
  ZARINPAL_FAKE_GATEWAY: 'true',
  ZARINPAL_MERCHANT_ID: '',
  SMS_IR_API_KEY: '',
  SMS_IR_SENDER: '',
  PAYMENT_FRONTEND_RESULT_URL: 'http://127.0.0.1:3000/payment/result',
}

const frontendEnv = {
  ...process.env,
  NUXT_PUBLIC_API_BASE: 'http://127.0.0.1:8000',
  NUXT_PUBLIC_MOCK_PAYMENT: 'false',
  NUXT_PUBLIC_MOCK_OTP: 'false',
}

export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ['junit', { outputFile: 'test-results/e2e-junit.xml' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: `"${python}" manage.py runserver 127.0.0.1:8000 --noreload`,
      cwd: backendDir,
      env: backendEnv,
      url: 'http://127.0.0.1:8000/api/v1/storefront/',
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 3000',
      cwd: frontendDir,
      env: frontendEnv,
      url: 'http://127.0.0.1:3000/',
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
})
