import { apiRequest, compactQuery } from '~/api/client'
import type {
  CustomerNotification,
  NotificationReadAllResponse,
  NotificationUnreadCountResponse,
  PaginatedResponse,
} from '~/types'

const BASE = '/api/v1/storefront/notifications'

export interface NotificationListParams {
  is_read?: boolean
  limit?: number
  offset?: number
}

export const notificationsService = {
  list(params: NotificationListParams = {}): Promise<PaginatedResponse<CustomerNotification>> {
    return apiRequest<PaginatedResponse<CustomerNotification>>(`${BASE}/`, {
      query: compactQuery({
        is_read: params.is_read,
        limit: params.limit,
        offset: params.offset,
      }),
    })
  },

  unreadCount(): Promise<NotificationUnreadCountResponse> {
    return apiRequest<NotificationUnreadCountResponse>(`${BASE}/unread-count/`)
  },

  markRead(notificationId: number): Promise<CustomerNotification> {
    return apiRequest<CustomerNotification>(`${BASE}/${notificationId}/read/`, {
      method: 'POST',
    })
  },

  markAllRead(): Promise<NotificationReadAllResponse> {
    return apiRequest<NotificationReadAllResponse>(`${BASE}/read-all/`, {
      method: 'POST',
    })
  },
}
