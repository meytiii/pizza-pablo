import { apiRequest, compactQuery } from '~/api/client'
import type {
  Customer360Detail,
  CustomerListParams,
  CustomerListRow,
  CustomerNote,
  CustomerRewardBackoffice,
  CustomerUpdatePayload,
  PaginatedResponse,
} from '~/types'

const BASE = '/api/v1/backoffice'

export const crmService = {
  listCustomers(
    params: CustomerListParams = {}
  ): Promise<PaginatedResponse<CustomerListRow>> {
    return apiRequest<PaginatedResponse<CustomerListRow>>(`${BASE}/customers/`, {
      area: 'backoffice',
      query: compactQuery({
        search: params.search,
        is_blocked: params.is_blocked,
        has_subscription: params.has_subscription,
        min_orders: params.min_orders,
        max_orders: params.max_orders,
        min_total_spent: params.min_total_spent,
        min_avg_orders_per_month: params.min_avg_orders_per_month,
        min_aov: params.min_aov,
        product_id: params.product_id,
        min_product_purchases: params.min_product_purchases,
        inactive_days: params.inactive_days,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },

  getCustomer360(customerId: number): Promise<Customer360Detail> {
    return apiRequest<Customer360Detail>(`${BASE}/crm/customers/${customerId}/`, {
      area: 'backoffice',
    })
  },

  updateCustomer(
    customerId: number,
    payload: CustomerUpdatePayload
  ): Promise<CustomerListRow> {
    return apiRequest<CustomerListRow>(`${BASE}/crm/customers/${customerId}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  issueSubscription(customerId: number): Promise<CustomerListRow> {
    return apiRequest<CustomerListRow>(
      `${BASE}/customers/${customerId}/issue-subscription/`,
      { area: 'backoffice', method: 'POST' }
    )
  },

  listCustomerRewards(customerId: number): Promise<CustomerRewardBackoffice[]> {
    return apiRequest<CustomerRewardBackoffice[]>(
      `${BASE}/customers/${customerId}/rewards/`,
      { area: 'backoffice' }
    )
  },

  createCustomerNote(customerId: number, text: string): Promise<CustomerNote> {
    return apiRequest<CustomerNote>(`${BASE}/crm/customers/${customerId}/notes/`, {
      area: 'backoffice',
      method: 'POST',
      body: { text },
    })
  },

  deleteCustomerNote(customerId: number, noteId: number): Promise<void> {
    return apiRequest<void>(
      `${BASE}/crm/customers/${customerId}/notes/${noteId}/`,
      { area: 'backoffice', method: 'DELETE' }
    )
  },
}
