import { apiRequest, compactQuery } from '~/api/client'
import type {
  CsvExportFile,
  DailyReconciliationResponse,
  ExpenseListParams,
  OrderBackofficeListParams,
  ProfitLossResponse,
  ProfitLossSeriesParams,
  ProfitLossSeriesResponse,
  SalesAnalyticsParams,
} from '~/types'

const BASE = '/api/v1/backoffice/reports'

export const reportService = {
  getDailyReconciliation(date?: string): Promise<DailyReconciliationResponse> {
    return apiRequest<DailyReconciliationResponse>(`${BASE}/daily-reconciliation/`, {
      area: 'backoffice',
      query: compactQuery({ date }),
    })
  },

  getProfitLoss(params: SalesAnalyticsParams = {}): Promise<ProfitLossResponse> {
    return apiRequest<ProfitLossResponse>(`${BASE}/profit-loss/`, {
      area: 'backoffice',
      query: compactQuery({
        period: params.period,
        date_from: params.date_from,
        date_to: params.date_to,
      }),
    })
  },

  getProfitLossSeries(
    params: ProfitLossSeriesParams = {}
  ): Promise<ProfitLossSeriesResponse> {
    return apiRequest<ProfitLossSeriesResponse>(`${BASE}/profit-loss/series/`, {
      area: 'backoffice',
      query: compactQuery({
        granularity: params.granularity,
        months: params.months,
        period: params.period,
        date_from: params.date_from,
        date_to: params.date_to,
      }),
    })
  },

  async exportOrdersCsv(
    params: OrderBackofficeListParams = {}
  ): Promise<CsvExportFile> {
    const content = await apiRequest<string>(`${BASE}/export/orders.csv`, {
      area: 'backoffice',
      responseType: 'text',
      query: compactQuery({
        status: params.status,
        payment_status: params.payment_status,
        delivery_type: params.delivery_type,
        payment_method: params.payment_method,
        search: params.search,
        date_from: params.date_from,
        date_to: params.date_to,
        customer_id: params.customer_id,
        cancellation_requested: params.cancellation_requested,
        is_printed: params.is_printed,
      }),
    })
    return { filename: 'orders-export.csv', content }
  },

  async exportExpensesCsv(params: ExpenseListParams = {}): Promise<CsvExportFile> {
    const content = await apiRequest<string>(`${BASE}/export/expenses.csv`, {
      area: 'backoffice',
      responseType: 'text',
      query: compactQuery({
        category: params.category,
        search: params.search,
        date_from: params.date_from,
        date_to: params.date_to,
      }),
    })
    return { filename: 'expenses-export.csv', content }
  },
}
