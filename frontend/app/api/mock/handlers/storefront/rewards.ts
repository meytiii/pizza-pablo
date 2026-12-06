import type { ApiRequestOptions } from '~/api/client'
import type { CustomerRewardStorefront } from '~/types'
import { getMockDb, requireCurrentCustomer } from '../../db'
import { apiNotFound, cloneValue } from '../../helpers'

export async function handleStorefrontRewards(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  if (subpath !== '/' || method !== 'GET') apiNotFound()
  const db = getMockDb()
  const customer = requireCurrentCustomer(db)
  const statusFilter = String(options.query?.status ?? 'available')

  const list: CustomerRewardStorefront[] = db.customerRewards
    .filter(r => r.customer_id === customer.profile.id)
    .filter(r => statusFilter === 'all' || (r.is_active && r.state === 'AVAILABLE'))
    .map(r => {
      const template = db.rewardTemplates.find(t => t.id === r.template_id)
      return {
        id: r.id,
        template_id: r.template_id,
        template_title: r.template_title,
        description: r.description,
        reward_type: r.reward_type,
        discount_type: template?.discount_type ?? 'FIXED',
        discount_value: r.discount_value,
        max_discount_amount: template?.max_discount_amount ?? null,
        target_product_id: r.target_product_id,
        target_product_name: r.target_product_name,
        free_quantity: r.free_quantity,
        min_order_amount: r.min_order_amount,
        valid_from: r.valid_from,
        valid_until: r.valid_until,
        max_uses: r.max_uses,
        uses_count: r.uses_count,
        is_active: r.is_active,
        state: r.state,
        created_at: r.created_at,
      }
    })

  return cloneValue(list)
}
