import type { ApiRequestOptions } from '~/api/client'
import type { MediaAssetKind, MediaAssetPublic, RestaurantStatus } from '~/types'
import { getMockDb } from '../../db'
import { apiNotFound, cloneValue } from '../../helpers'

export async function handleStorefrontCms(
  subpath: string,
  method: string,
  options: ApiRequestOptions
): Promise<unknown> {
  if (method !== 'GET') apiNotFound()
  const db = getMockDb()

  if (subpath === '/restaurant-status/') {
    const s = db.restaurantSettings
    const status: RestaurantStatus = {
      is_open: !s.is_temporarily_closed,
      is_temporarily_closed: s.is_temporarily_closed,
      open_time: s.open_time,
      close_time: s.close_time,
      support_phone: s.support_phone,
      in_zone_delivery_fee: s.in_zone_delivery_fee,
      out_zone_delivery_fee: s.out_zone_delivery_fee,
      min_delivery_order_amount: s.min_delivery_order_amount,
      packaging_fee: s.packaging_fee,
      prep_time_buffer_minutes: s.prep_time_buffer_minutes,
      subscription_min_orders: s.subscription_min_orders,
    }
    return cloneValue(status)
  }

  if (subpath === '/site-sections/') {
    return cloneValue(db.siteSections)
  }

  if (subpath === '/media-assets/') {
    const kind = options.query?.kind as MediaAssetKind | undefined
    const items: MediaAssetPublic[] = db.mediaAssets
      .filter(asset => !kind || asset.kind === kind)
      .map(asset => ({
        kind: asset.kind,
        title: asset.title,
        alt_text: asset.alt_text,
        url: asset.webp_file ?? asset.file ?? null,
      }))
    return cloneValue(items)
  }

  apiNotFound()
}
