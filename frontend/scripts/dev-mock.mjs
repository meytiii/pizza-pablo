import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const nuxtBin = resolve(process.cwd(), 'node_modules/nuxt/bin/nuxt.mjs')

const child = spawn(process.execPath, [nuxtBin, 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NUXT_PUBLIC_MOCK_API: 'true',
    NUXT_PUBLIC_MOCK_OTP: 'true',
    NUXT_PUBLIC_MOCK_PAYMENT: 'true',
  },
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
