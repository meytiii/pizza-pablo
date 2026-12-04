import { apiRequest, compactQuery } from '~/api/client'
import type {
  CustomerRewardBackoffice,
  PaginatedResponse,
  RewardAssignPayload,
  RewardAssignResponse,
  RewardTemplateAdmin,
  RewardTemplateWritePayload,
} from '~/types'

const BASE = '/api/v1/backoffice'

export interface RewardTemplateListParams {
  is_active?: boolean
  search?: string
  limit?: number
  offset?: number
}

export const rewardService = {
  listTemplates(
    params: RewardTemplateListParams = {}
  ): Promise<PaginatedResponse<RewardTemplateAdmin>> {
    return apiRequest<PaginatedResponse<RewardTemplateAdmin>>(
      `${BASE}/reward-templates/`,
      {
        area: 'backoffice',
        query: compactQuery({
          is_active: params.is_active,
          search: params.search,
          limit: params.limit,
          offset: params.offset,
        }),
      }
    )
  },

  createTemplate(payload: RewardTemplateWritePayload): Promise<RewardTemplateAdmin> {
    return apiRequest<RewardTemplateAdmin>(`${BASE}/reward-templates/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  updateTemplate(
    templateId: number,
    payload: Partial<RewardTemplateWritePayload>
  ): Promise<RewardTemplateAdmin> {
    return apiRequest<RewardTemplateAdmin>(`${BASE}/reward-templates/${templateId}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  deleteTemplate(templateId: number): Promise<void> {
    return apiRequest<void>(`${BASE}/reward-templates/${templateId}/`, {
      area: 'backoffice',
      method: 'DELETE',
    })
  },

  assignReward(payload: RewardAssignPayload): Promise<RewardAssignResponse> {
    return apiRequest<RewardAssignResponse>(`${BASE}/rewards/assign/`, {
      area: 'backoffice',
      method: 'POST',
      body: payload,
    })
  },

  revokeCustomerReward(rewardId: number): Promise<CustomerRewardBackoffice> {
    return apiRequest<CustomerRewardBackoffice>(
      `${BASE}/customer-rewards/${rewardId}/revoke/`,
      { area: 'backoffice', method: 'POST' }
    )
  },
}
