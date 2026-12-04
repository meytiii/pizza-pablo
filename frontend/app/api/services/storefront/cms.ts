import { apiRequest, compactQuery } from '~/api/client'
import type {
  MediaAssetKind,
  MediaAssetPublic,
  RestaurantStatus,
  SiteSectionsMap,
} from '~/types'

const BASE = '/api/v1/storefront/cms'

export const cmsService = {
  getRestaurantStatus(): Promise<RestaurantStatus> {
    return apiRequest<RestaurantStatus>(`${BASE}/restaurant-status/`)
  },

  getSiteSections(): Promise<SiteSectionsMap> {
    return apiRequest<SiteSectionsMap>(`${BASE}/site-sections/`)
  },

  getMediaAssets(kind?: MediaAssetKind): Promise<MediaAssetPublic[]> {
    return apiRequest<MediaAssetPublic[]>(`${BASE}/media-assets/`, {
      query: compactQuery({ kind }),
    })
  },
}
