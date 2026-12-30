<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{ data: number[]; color?: string; width?: number; height?: number }>(),
  { color: '#22d3ee', width: 96, height: 30 },
)

const gid = `sp-${Math.random().toString(36).slice(2, 9)}`

const pts = computed(() => {
  const d = props.data
  if (!d.length) return ''
  const min = Math.min(...d)
  const max = Math.max(...d)
  const span = max - min || 1
  return d
    .map((v, i) => {
      const x = (i / Math.max(1, d.length - 1)) * (props.width - 4) + 2
      const y = props.height - 3 - ((v - min) / span) * (props.height - 8)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
})

const area = computed(() =>
  pts.value ? `2,${props.height - 2} ${pts.value} ${props.width - 2},${props.height - 2}` : '',
)
</script>

<template>
  <svg :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" class="sparkline">
    <defs>
      <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="color" stop-opacity="0.32" />
        <stop offset="100%" :stop-color="color" stop-opacity="0" />
      </linearGradient>
    </defs>
    <polygon v-if="area" :points="area" :fill="`url(#${gid})`" />
    <polyline
      :points="pts"
      fill="none"
      :stroke="color"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>
