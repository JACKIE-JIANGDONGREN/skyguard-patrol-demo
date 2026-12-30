import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface ToastItem {
  id: number
  text: string
  type: 'success' | 'error' | 'info'
}

let seq = 0

export const useToastStore = defineStore('toast', () => {
  const toasts = ref<ToastItem[]>([])

  function push(text: string, type: ToastItem['type'] = 'success', duration = 2800): void {
    const id = ++seq
    toasts.value.push({ id, text, type })
    window.setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id)
    }, duration)
  }

  return { toasts, push }
})
