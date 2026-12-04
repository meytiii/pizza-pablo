import { apiRequest, compactQuery } from '~/api/client'
import type { AuditLogEntry, AuditLogListParams, PaginatedResponse } from '~/types'

const BASE = '/api/v1/backoffice/audit-logs'

export const auditLogService = {
  list(params: AuditLogListParams = {}): Promise<PaginatedResponse<AuditLogEntry>> {
    return apiRequest<PaginatedResponse<AuditLogEntry>>(`${BASE}/`, {
      area: 'backoffice',
      query: compactQuery({
        action: params.action,
        target_type: params.target_type,
        target_id: params.target_id,
        actor_id: params.actor_id,
        date_from: params.date_from,
        date_to: params.date_to,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },
}
