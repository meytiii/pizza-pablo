import { onBeforeUnmount, onMounted } from 'vue'

const handlers = new Set<() => void | Promise<void>>()

export function useBackofficeReload(handler: () => void | Promise<void>) {
  if (!import.meta.client) return

  onMounted(() => {
    handlers.add(handler)
  })

  onBeforeUnmount(() => {
    handlers.delete(handler)
  })
}

export async function runBackofficeReload() {
  await Promise.all([...handlers].map(handler => handler()))
}
