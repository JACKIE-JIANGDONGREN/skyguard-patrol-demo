<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { initChart, type EChartsInstance, type EChartsOption } from '@/utils/echarts'

const props = withDefaults(defineProps<{ option: EChartsOption; height?: string }>(), {
  height: '100%',
})

const el = ref<HTMLDivElement>()
let chart: EChartsInstance | null = null
let ro: ResizeObserver | null = null

onMounted(() => {
  if (!el.value) return
  chart = initChart(el.value)
  chart.setOption(props.option)
  ro = new ResizeObserver(() => chart?.resize())
  ro.observe(el.value)
})

watch(
  () => props.option,
  (opt) => {
    chart?.setOption(opt, { notMerge: true })
  },
  { deep: true },
)

onBeforeUnmount(() => {
  ro?.disconnect()
  ro = null
  chart?.dispose()
  chart = null
})

defineExpose({ getInstance: () => chart })
</script>

<template>
  <div ref="el" class="echart" :style="{ height }" />
</template>

<style scoped>
.echart {
  width: 100%;
  min-height: 60px;
}
</style>
