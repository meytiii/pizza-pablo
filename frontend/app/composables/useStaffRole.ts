import { computed } from 'vue'
import { useBackofficeStore } from '~/stores/backoffice'
import type { StaffRole } from '~/types'

const ROLE_RANK: Record<StaffRole, number> = {
  KITCHEN: 1,
  CASHIER: 2,
  MANAGER: 3,
}

export function useStaffRole() {
  const store = useBackofficeStore()

  const rank = computed(() => {
    const role = store.staff?.staff_role
    return role ? ROLE_RANK[role] : 0
  })

  return {
    rank,
    canKitchen: computed(() => rank.value >= ROLE_RANK.KITCHEN),
    canCashier: computed(() => rank.value >= ROLE_RANK.CASHIER),
    canManage: computed(() => rank.value >= ROLE_RANK.MANAGER),
  }
}
