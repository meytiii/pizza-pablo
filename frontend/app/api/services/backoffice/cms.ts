import { apiRequest, compactQuery } from '~/api/client'
import { dataUrlToFile } from '~/api/media'
import type {
  MediaAssetAdmin,
  MediaAssetKind,
  RestaurantSettings,
  SiteSectionKey,
  SiteSectionsMap,
} from '~/types'

const BASE = '/api/v1/backoffice/cms'

export const backofficeCmsService = {
  getRestaurantSettings(): Promise<RestaurantSettings> {
    return apiRequest<RestaurantSettings>(`${BASE}/restaurant-settings/`, {
      area: 'backoffice',
    })
  },

  updateRestaurantSettings(
    payload: Partial<RestaurantSettings>
  ): Promise<RestaurantSettings> {
    return apiRequest<RestaurantSettings>(`${BASE}/restaurant-settings/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  getAllSiteSections(): Promise<SiteSectionsMap> {
    return apiRequest<SiteSectionsMap>(`${BASE}/site-sections/`, { area: 'backoffice' })
  },

  updateSiteSection<K extends SiteSectionKey>(
    key: K,
    content: SiteSectionsMap[K]
  ): Promise<{ key: K; content: SiteSectionsMap[K] }> {
    return apiRequest<{ key: K; content: SiteSectionsMap[K] }>(
      `${BASE}/site-sections/${key}/`,
      { area: 'backoffice', method: 'PUT', body: { content } }
    )
  },

  listMediaAssets(kind?: MediaAssetKind): Promise<MediaAssetAdmin[]> {
    return apiRequest<MediaAssetAdmin[]>(`${BASE}/media-assets/`, {
      area: 'backoffice',
      query: compactQuery({ kind }),
    })
  },

  async createMediaAsset(payload: {
    kind: MediaAssetKind
    fileUrl: string
    title?: string
    alt_text?: string
  }): Promise<MediaAssetAdmin> {
    const form = new FormData()
    form.append('kind', payload.kind)
    form.append('file', dataUrlToFile(payload.fileUrl, 'asset'))
    if (payload.title) form.append('title', payload.title)
    if (payload.alt_text) form.append('alt_text', payload.alt_text)
    return apiRequest<MediaAssetAdmin>(`${BASE}/media-assets/`, {
      area: 'backoffice',
      method: 'POST',
      body: form,
    })
  },

  updateMediaAsset(
    id: number,
    payload: { title?: string; alt_text?: string }
  ): Promise<MediaAssetAdmin> {
    return apiRequest<MediaAssetAdmin>(`${BASE}/media-assets/${id}/`, {
      area: 'backoffice',
      method: 'PATCH',
      body: payload,
    })
  },

  deleteMediaAsset(id: number): Promise<void> {
    return apiRequest<void>(`${BASE}/media-assets/${id}/`, {
      area: 'backoffice',
      method: 'DELETE',
    })
  },
}
