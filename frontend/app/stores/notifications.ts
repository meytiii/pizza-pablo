import { defineStore } from 'pinia'
import { storefrontApi } from '~/services/api'
import { useAuthStore } from '~/stores/auth'
import type { CustomerNotification, OrderStreamEvent } from '~/types'

export const useNotificationsStore = defineStore('notifications', {
  state: () => ({
    items: [] as CustomerNotification[],
    unreadCount: 0,
    totalCount: 0,
    loading: false,
    markingAll: false,
    error: null as string | null,
    filter: 'all' as 'all' | 'unread',
    loaded: false,
  }),

  getters: {
    hasUnread: (state): boolean => state.unreadCount > 0,
  },

  actions: {
    async fetchUnreadCount() {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated) {
        this.unreadCount = 0
        return
      }
      try {
        const res = await storefrontApi.notifications.unreadCount()
        this.unreadCount = res.unread_count
      } catch {
        this.unreadCount = 0
      }
    },

    async fetchNotifications(options: { reset?: boolean; filter?: 'all' | 'unread'; limit?: number; offset?: number } = {}) {
      const authStore = useAuthStore()
      if (!authStore.isAuthenticated) {
        this.reset()
        return
      }
      if (options.filter) {
        this.filter = options.filter
      }
      const isReadParam = this.filter === 'unread' ? false : undefined
      this.loading = true
      this.error = null
      try {
        const res = await storefrontApi.notifications.list({
          is_read: isReadParam,
          limit: options.limit ?? 30,
          offset: options.offset ?? 0,
        })
        if (options.reset || !options.offset) {
          this.items = res.results
        } else {
          const existingIds = new Set(this.items.map(n => n.id))
          for (const item of res.results) {
            if (!existingIds.has(item.id)) {
              this.items.push(item)
            }
          }
        }
        this.totalCount = res.count
        this.loaded = true
        await this.fetchUnreadCount()
      } catch (err: unknown) {
        this.error = err instanceof Error ? err.message : 'خطا در دریافت اعلان‌ها'
      } finally {
        this.loading = false
      }
    },

    async markRead(notificationId: number) {
      const target = this.items.find(n => n.id === notificationId)
      const wasUnread = target ? !target.is_read : false
      const updated = await storefrontApi.notifications.markRead(notificationId)
      const idx = this.items.findIndex(n => n.id === notificationId)
      if (idx !== -1) {
        this.items[idx] = updated
      }
      if (wasUnread && this.unreadCount > 0) {
        this.unreadCount -= 1
      } else {
        await this.fetchUnreadCount()
      }
      return updated
    },

    async markAllRead() {
      this.markingAll = true
      try {
        const res = await storefrontApi.notifications.markAllRead()
        const nowIso = new Date().toISOString()
        this.items = this.items.map(n =>
          n.is_read ? n : { ...n, is_read: true, read_at: nowIso }
        )
        this.unreadCount = 0
        return res
      } finally {
        this.markingAll = false
      }
    },

    handleStreamEvent(event: OrderStreamEvent) {
      if (event.event_type !== 'notification.created' || !event.notification_id) return
      const existing = this.items.find(n => n.id === event.notification_id)
      if (existing) return
      const created: CustomerNotification = {
        id: event.notification_id,
        kind: event.kind ?? 'SYSTEM',
        title: event.title ?? 'اعلان جدید',
        message: event.message ?? '',
        order_id: event.order_id ?? null,
        is_read: Boolean(event.is_read),
        read_at: null,
        created_at: event.created_at ?? event.timestamp,
      }
      this.items.unshift(created)
      this.totalCount += 1
      if (!created.is_read) {
        this.unreadCount += 1
      }
    },

    reset() {
      this.items = []
      this.unreadCount = 0
      this.totalCount = 0
      this.loading = false
      this.markingAll = false
      this.error = null
      this.filter = 'all'
      this.loaded = false
    },
  },
})
