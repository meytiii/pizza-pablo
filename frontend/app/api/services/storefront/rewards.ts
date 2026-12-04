import { apiRequest, compactQuery } from '~/api/client'
import type { CustomerRewardStorefront } from '~/types'

const BASE = '/api/v1/storefront/rewards'

export type RewardFilter = 'available' | 'all'

export const rewardsService = {
  list(status: RewardFilter = 'available'): Promise<CustomerRewardStorefront[]> {
    return apiRequest<CustomerRewardStorefront[]>(`${BASE}/`, {
      query: compactQuery({ status }),
    })
  },
}
