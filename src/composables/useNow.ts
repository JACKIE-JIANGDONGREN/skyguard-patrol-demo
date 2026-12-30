import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** 每秒刷新的响应式时间戳（时钟 / 相对时间展示） */
export function useNow(intervalMs = 1000): Ref<number> {
  const now = ref(Date.now())
  let timer: number | null = null
  onMounted(() => {
    timer = window.setInterval(() => {
      now.value = Date.now()
    }, intervalMs)
  })
  onBeforeUnmount(() => {
    if (timer) window.clearInterval(timer)
  })
  return now
}
