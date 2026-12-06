import { $fetch } from 'ofetch'
import { apiRuntimeConfig, type ApiArea } from './config'
import { normalizeError } from './errors'
import { resolveMediaIn } from './media'
import { session } from './session'
import type { TokenRefreshResponse } from '~/types'

type QueryValue = string | number | boolean | null | undefined

export interface ApiRequestOptions {
  area?: ApiArea
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: Record<string, QueryValue>
  body?: unknown
  headers?: Record<string, string>
  responseType?: 'json' | 'text' | 'blob'
  signal?: AbortSignal
  auth?: boolean
}

const unauthorizedHandlers = new Set<(area: ApiArea) => void>()

export function onUnauthorized(handler: (area: ApiArea) => void): () => void {
  unauthorizedHandlers.add(handler)
  return () => unauthorizedHandlers.delete(handler)
}

function notifyUnauthorized(area: ApiArea): void {
  for (const handler of unauthorizedHandlers) handler(area)
}

let refreshInFlight: Promise<boolean> | null = null

async function refreshAccessToken(baseURL: string): Promise<boolean> {
  const { refreshToken } = session.read()
  if (!refreshToken) return false
  try {
    const result = await $fetch<TokenRefreshResponse>(
      `${baseURL}/api/v1/storefront/auth/token/refresh/`,
      { method: 'POST', body: { refresh: refreshToken } }
    )
    session.setTokens(result.access, result.refresh ?? refreshToken)
    return true
  } catch {
    return false
  }
}

function clearArea(area: ApiArea): void {
  if (area === 'backoffice') {
    session.clearBackoffice()
  } else {
    session.clearCustomer()
  }
}

function refreshOnce(baseURL: string): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken(baseURL).finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

function buildHeaders(
  area: ApiArea,
  method: string,
  auth: boolean,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) }
  const stored = session.read()

  if (area === 'storefront' && auth && stored.accessToken) {
    headers.Authorization = `Bearer ${stored.accessToken}`
  }

  if (area === 'backoffice' && method !== 'GET') {
    const csrf = stored.csrfToken ?? session.csrfFromCookie()
    if (csrf) headers['X-CSRFToken'] = csrf
  }

  return headers
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const config = apiRuntimeConfig()
  const area = options.area ?? 'storefront'
  const method = options.method ?? 'GET'
  const authenticated = options.auth !== false

  if (import.meta.dev && config.mockApi) {
    try {
      const { handleMockRequest } = await import('./mock')
      return await handleMockRequest<T>(path, options)
    } catch (error) {
      const normalized = normalizeError(error)
      if (normalized.status === 401) {
        clearArea(area)
        notifyUnauthorized(area)
      }
      throw normalized
    }
  }

  const url = `${config.baseURL}${path.startsWith('/') ? path : `/${path}`}`

  const send = (): Promise<T> =>
    $fetch<T>(url, {
      method,
      query: options.query,
      body: options.body as Record<string, unknown> | undefined,
      headers: buildHeaders(area, method, authenticated, options.headers),
      credentials: 'include',
      responseType: options.responseType as never,
      signal: options.signal,
    }) as Promise<T>

  try {
    const result = await send()
    return options.responseType === 'text' || options.responseType === 'blob'
      ? result
      : resolveMediaIn(result)
  } catch (error) {
    const normalized = normalizeError(error)

    if (normalized.status !== 401) throw normalized

    const isTokenRoute =
      path.includes('/auth/token/') ||
      path.includes('/auth/otp/') ||
      path.includes('/auth/login/')

    if (area === 'storefront' && !isTokenRoute && session.read().refreshToken) {
      const refreshed = await refreshOnce(config.baseURL)
      if (refreshed) {
        try {
          const retried = await send()
          return options.responseType === 'text' || options.responseType === 'blob'
            ? retried
            : resolveMediaIn(retried)
        } catch (retryError) {
          const retryNormalized = normalizeError(retryError)
          if (retryNormalized.status !== 401) throw retryNormalized
          clearArea(area)
          notifyUnauthorized(area)
          throw retryNormalized
        }
      }
    }

    clearArea(area)
    notifyUnauthorized(area)
    throw normalized
  }
}

export function compactQuery(
  params: Record<string, QueryValue>
): Record<string, QueryValue> {
  const result: Record<string, QueryValue> = {}
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    result[key] = value
  }
  return result
}
