import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const backendDir = path.resolve(here, '../backend')
const python = path.join(backendDir, 'venv', 'Scripts', 'python.exe')

const env = {
  ...process.env,
  DEBUG: 'true',
  PYTHONIOENCODING: 'utf-8',
  CACHE_BACKEND: 'locmem',
  ZARINPAL_FAKE_GATEWAY: 'true',
  ZARINPAL_MERCHANT_ID: '',
  SMS_IR_API_KEY: '',
  SMS_IR_SENDER: '',
  PAYMENT_FRONTEND_RESULT_URL: 'http://127.0.0.1:3000/payment/result',
}

export default function globalSetup(): void {
  execFileSync(python, ['manage.py', 'migrate', '--noinput'], {
    cwd: backendDir,
    env,
    stdio: 'inherit',
  })
  execFileSync(python, ['manage.py', 'seed_e2e'], {
    cwd: backendDir,
    env,
    stdio: 'inherit',
  })
}
