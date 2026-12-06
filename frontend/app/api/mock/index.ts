import type { ApiRequestOptions } from '~/api/client'
import { apiNotFound } from './helpers'
import { handleBackofficeAuth, handleBackofficeAuditLogs, handleBackofficeStaff } from './handlers/backoffice/auth'
import { handleBackofficeCatalog } from './handlers/backoffice/catalog'
import { handleBackofficeCms } from './handlers/backoffice/cms'
import { handleBackofficeCrm } from './handlers/backoffice/crm'
import { handleBackofficeFinance } from './handlers/backoffice/finance'
import { handleBackofficeOrders } from './handlers/backoffice/orders'
import { handleStorefrontAuth } from './handlers/storefront/auth'
import { handleStorefrontCatalog } from './handlers/storefront/catalog'
import { handleStorefrontCms } from './handlers/storefront/cms'
import { handleStorefrontNotifications } from './handlers/storefront/notifications'
import { handleStorefrontOrders, handleStorefrontPayments } from './handlers/storefront/orders'
import { handleStorefrontRewards } from './handlers/storefront/rewards'

const STOREFRONT_PREFIX = '/api/v1/storefront'
const BACKOFFICE_PREFIX = '/api/v1/backoffice'

function stripPrefix(path: string, prefix: string): string {
  return path.slice(prefix.length) || '/'
}

async function simulateDelay(): Promise<void> {
  if (!import.meta.client) return
  await new Promise(resolve => setTimeout(resolve, 60))
}

export async function handleMockRequest<T>(
  rawPath: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  await simulateDelay()

  const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`
  const method = (options.method ?? 'GET').toUpperCase()

  if (path.startsWith(`${STOREFRONT_PREFIX}/auth`)) {
    return (await handleStorefrontAuth(
      stripPrefix(path, `${STOREFRONT_PREFIX}/auth`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${STOREFRONT_PREFIX}/catalog`)) {
    return (await handleStorefrontCatalog(
      stripPrefix(path, `${STOREFRONT_PREFIX}/catalog`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${STOREFRONT_PREFIX}/cms`)) {
    return (await handleStorefrontCms(
      stripPrefix(path, `${STOREFRONT_PREFIX}/cms`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${STOREFRONT_PREFIX}/notifications`)) {
    return (await handleStorefrontNotifications(
      stripPrefix(path, `${STOREFRONT_PREFIX}/notifications`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${STOREFRONT_PREFIX}/orders`)) {
    return (await handleStorefrontOrders(
      stripPrefix(path, `${STOREFRONT_PREFIX}/orders`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${STOREFRONT_PREFIX}/payments`)) {
    return (await handleStorefrontPayments(
      stripPrefix(path, `${STOREFRONT_PREFIX}/payments`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${STOREFRONT_PREFIX}/rewards`)) {
    return (await handleStorefrontRewards(
      stripPrefix(path, `${STOREFRONT_PREFIX}/rewards`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${BACKOFFICE_PREFIX}/auth`)) {
    return (await handleBackofficeAuth(
      stripPrefix(path, `${BACKOFFICE_PREFIX}/auth`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${BACKOFFICE_PREFIX}/staff`)) {
    return (await handleBackofficeStaff(
      stripPrefix(path, `${BACKOFFICE_PREFIX}/staff`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${BACKOFFICE_PREFIX}/audit-logs`)) {
    return (await handleBackofficeAuditLogs(
      stripPrefix(path, `${BACKOFFICE_PREFIX}/audit-logs`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${BACKOFFICE_PREFIX}/catalog`)) {
    return (await handleBackofficeCatalog(
      stripPrefix(path, `${BACKOFFICE_PREFIX}/catalog`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${BACKOFFICE_PREFIX}/cms`)) {
    return (await handleBackofficeCms(
      stripPrefix(path, `${BACKOFFICE_PREFIX}/cms`),
      method,
      options
    )) as T
  }

  if (path.startsWith(`${BACKOFFICE_PREFIX}/orders`)) {
    return (await handleBackofficeOrders(
      stripPrefix(path, `${BACKOFFICE_PREFIX}/orders`),
      method,
      options
    )) as T
  }

  if (
    path.startsWith(`${BACKOFFICE_PREFIX}/customers`) ||
    path.startsWith(`${BACKOFFICE_PREFIX}/crm/`) ||
    path.startsWith(`${BACKOFFICE_PREFIX}/reward-templates`) ||
    path.startsWith(`${BACKOFFICE_PREFIX}/rewards/`) ||
    path.startsWith(`${BACKOFFICE_PREFIX}/customer-rewards`) ||
    path.startsWith(`${BACKOFFICE_PREFIX}/promo-codes`)
  ) {
    return (await handleBackofficeCrm(path, method, options)) as T
  }

  if (
    path.startsWith(`${BACKOFFICE_PREFIX}/analytics`) ||
    path.startsWith(`${BACKOFFICE_PREFIX}/expenses`) ||
    path.startsWith(`${BACKOFFICE_PREFIX}/shifts`) ||
    path.startsWith(`${BACKOFFICE_PREFIX}/reports`)
  ) {
    return (await handleBackofficeFinance(path, method, options)) as T
  }

  apiNotFound()
}
