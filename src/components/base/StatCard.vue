<script setup lang="ts">
import Icon from './Icon.vue'
import Sparkline from './Sparkline.vue'

withDefaults(
  defineProps<{
    label: string
    value: string
    unit?: string
    icon: string
    color?: string
    delta?: string
    deltaUp?: boolean
    sub?: string
    spark?: number[]
  }>(),
  { color: '#22d3ee', unit: '', delta: '', sub: '', deltaUp: true },
)
</script>

<template>
  <div class="stat-card panel">
    <div class="stat-top">
      <div
        class="stat-icon"
        :style="{ color, background: `${color}1a`, boxShadow: `inset 0 0 0 1px ${color}33` }"
      >
        <Icon :name="icon" :size="19" />
      </div>
      <div class="stat-label">{{ label }}</div>
      <span v-if="delta" class="stat-delta" :class="{ down: !deltaUp }">
        {{ deltaUp ? '▲' : '▼' }} {{ delta }}
      </span>
    </div>
    <div class="stat-value-row">
      <div class="stat-value">
        {{ value }}<span v-if="unit" class="stat-unit">{{ unit }}</span>
      </div>
      <Sparkline v-if="spark && spark.length" :data="spark" :color="color" :width="92" :height="30" />
    </div>
    <div v-if="sub" class="stat-sub">{{ sub }}</div>
  </div>
</template>
