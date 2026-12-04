const STORAGE_KEY = 'pizza_pablo_session_v1'

export interface StoredSession {
  accessToken: string | null
  refreshToken: string | null
  csrfToken: string | null
}

const EMPTY: StoredSession = {
  accessToken: null,
  refreshToken: null,
  csrfToken: null,
}

function read(): StoredSession {
  if (!import.meta.client) return { ...EMPTY }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...EMPTY }
    const parsed = JSON.parse(raw) as Partial<StoredSession>
    return {
      accessToken: parsed.accessToken ?? null,
      refreshToken: parsed.refreshToken ?? null,
      csrfToken: parsed.csrfToken ?? null,
    }
  } catch {
    return { ...EMPTY }
  }
}

function write(next: StoredSession): void {
  if (!import.meta.client) return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
}

export const session = {
  read,
  write,

  setTokens(accessToken: string | null, refreshToken: string | null): void {
    write({ ...read(), accessToken, refreshToken })
  },

  setCsrfToken(csrfToken: string | null): void {
    write({ ...read(), csrfToken })
  },

  clearCustomer(): void {
    write({ ...read(), accessToken: null, refreshToken: null })
  },

  clearBackoffice(): void {
    write({ ...read(), csrfToken: null })
  },

  clear(): void {
    if (!import.meta.client) return
    localStorage.removeItem(STORAGE_KEY)
  },

  hasCustomerSession(): boolean {
    return Boolean(read().accessToken)
  },

  csrfFromCookie(): string | null {
    if (!import.meta.client) return null
    const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)
    return match ? decodeURIComponent(match[1] ?? '') : null
  },
}
