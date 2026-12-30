<script setup lang="ts">
import { computed } from 'vue'
import type { Drone } from '@shared/types'
import { useFleetStore } from '@/stores/fleet'
import { DRONE_STATUS, TASK_STATUS } from '@/utils/labels'
import Icon from '@/components/base/Icon.vue'

const props = withDefaults(defineProps<{ drone: Drone | null; compact?: boolean }>(), { compact: false })

const fleet = useFleetStore()

const R = 26
const CIRC = 2 * Math.PI * R

const status = computed(() => (props.drone ? DRONE_STATUS[props.drone.status] : null))
const batteryColor = computed(() => {
  const b = props.drone?.battery ?? 0
  return b >= 50 ? '#34d399' : b >= 25 ? '#fbbf24' : '#f87171'
})
const dashOffset = computed(() => CIRC * (1 - Math.max(0, Math.min(100, props.drone?.battery ?? 0)) / 100))
const remainMin = computed(() => Math.max(1, Math.round((props.drone?.battery ?? 0) * 0.46)))
const task = computed(() => fleet.taskById(props.drone?.taskId ?? null))
const route = computed(() => fleet.routes.find((r) => r.id === props.drone?.routeId) ?? null)

const metrics = computed(() => {
  const d = props.drone
  if (!d) return []
  return [
    { icon: 'altitude', label: '相对高度', value: `${Math.round(d.altitude)}`, unit: 'm' },
    { icon: 'speed', label: '飞行速度', value: d.speed.toFixed(1), unit: 'm/s' },
    { icon: 'signal', label: '链路信号', value: `${Math.round(d.signal)}`, unit: '%' },
    { icon: 'temp', label: '电池温度', value: `${Math.round(d.temp)}`, unit: '℃' },
  ]
})
</script>

<template>
  <div v-if="drone && status" class="tc" :class="{ compact }">
    <div class="tc-head">
      <div class="tc-title">
        <div class="tc-name">
          {{ drone.name }}
          <span class="tc-id mono">{{ drone.id }}</span>
        </div>
        <div class="tc-model">{{ drone.model }} · {{ drone.payload }}</div>
      </div>
      <span
        class="badge"
        :style="{ color: status.color, background: `${status.color}1a`, borderColor: `${status.color}40` }"
      >
        <i class="bdot" />{{ status.label }}
      </span>
    </div>

    <div class="tc-battery">
      <div class="ring">
        <svg viewBox="0 0 64 64" width="72" height="72">
          <circle cx="32" cy="32" :r="R" class="ring-track" />
          <circle
            cx="32"
            cy="32"
            :r="R"
            class="ring-bar"
            :stroke="batteryColor"
            :stroke-dasharray="CIRC"
            :stroke-dashoffset="dashOffset"
          />
        </svg>
        <div class="ring-text">
          <span class="ring-val" :style="{ color: batteryColor }">{{ Math.round(drone.battery) }}</span>
          <span class="ring-unit">%</span>
        </div>
      </div>
      <div class="tc-bat-info">
        <div class="info-row">
          <span class="k">剩余电量</span>
          <span class="v" :style="{ color: batteryColor }">{{ Math.round(drone.battery) }}%</span>
        </div>
        <div class="info-row">
          <span class="k">预计续航</span>
          <span class="v">约 {{ remainMin }} 分钟</span>
        </div>
        <div class="info-row">
          <span class="k">电池状态</span>
          <span class="v">{{ drone.battery >= 50 ? '健康' : drone.battery >= 25 ? '偏低' : '需返航充电' }}</span>
        </div>
      </div>
    </div>

    <div class="tc-metrics">
      <div v-for="m in metrics" :key="m.label" class="metric">
        <div class="metric-label"><Icon :name="m.icon" :size="13" />{{ m.label }}</div>
        <div class="metric-value">
          {{ m.value }}<span class="metric-unit">{{ m.unit }}</span>
        </div>
      </div>
    </div>

    <div class="tc-block">
      <div class="block-label"><Icon name="tasks" :size="13" />当前任务</div>
      <template v-if="task">
        <div class="task-line">
          <span class="task-name">{{ task.name }}</span>
          <span class="badge" :style="{ color: TASK_STATUS[task.status].color, background: `${TASK_STATUS[task.status].color}1a` }">
            {{ TASK_STATUS[task.status].label }}
          </span>
        </div>
        <div class="task-progress">
          <div class="progress"><i :style="{ width: `${task.progress}%` }" /></div>
          <span class="mono">{{ Math.round(task.progress) }}%</span>
        </div>
      </template>
      <div v-else class="block-empty">当前无关联任务</div>
    </div>

    <div class="tc-block">
      <div class="block-label"><Icon name="layers" :size="13" />执行航线</div>
      <template v-if="route">
        <div class="task-line">
          <span class="route-name"><i class="route-dot" :style="{ background: route.color }" />{{ route.name }}</span>
          <span class="muted">{{ route.closed ? '闭环航线' : '往返航线' }}</span>
        </div>
      </template>
      <div v-else class="block-empty">未分配航线（待命 / 充电）</div>
    </div>

    <div class="tc-foot mono">
      <span>POS {{ drone.x.toFixed(0) }}, {{ drone.y.toFixed(0) }}</span>
      <span>HDG {{ Math.round(drone.heading) }}°</span>
      <span>LINK {{ Math.round(drone.signal) }}%</span>
    </div>
  </div>

  <div v-else class="empty">
    <Icon name="drone" :size="26" />
    <div>未选择无人机<br />在地图或左侧机群列表中选择一架查看实时遥测</div>
  </div>
</template>

<style scoped>
.tc {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tc.compact {
  gap: 9px;
}

.tc-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.tc-name {
  font-size: calc(15px * var(--site-type, 1));
  font-weight: 600;
  color: #f0f8ff;
  display: flex;
  align-items: baseline;
  gap: 7px;
}
.tc-id {
  font-size: calc(11px * var(--site-type, 1));
  font-weight: 400;
  color: var(--text-3);
}
.tc-model {
  font-size: calc(11.5px * var(--site-type, 1));
  color: var(--text-3);
  margin-top: 2px;
}

.tc-battery {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 12px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: rgba(6, 13, 25, 0.55);
}
.ring {
  position: relative;
  width: 72px;
  height: 72px;
  flex-shrink: 0;
}
.ring svg {
  transform: rotate(-90deg);
  display: block;
}
.ring-track {
  fill: none;
  stroke: rgba(86, 150, 255, 0.14);
  stroke-width: 5;
}
.ring-bar {
  fill: none;
  stroke-width: 5;
  stroke-linecap: round;
  transition: stroke-dashoffset calc(0.6s * var(--site-motion, 1)) linear, stroke calc(0.3s * var(--site-motion, 1));
  filter: drop-shadow(0 0 4px rgba(34, 211, 238, 0.35));
}
.ring-text {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: baseline;
  justify-content: center;
  padding-top: 22px;
}
.ring-val {
  font-family: var(--mono);
  font-size: calc(21px * var(--site-type, 1));
  font-weight: 700;
  line-height: 1;
}
.ring-unit {
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
  margin-left: 1px;
}
.tc-bat-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: calc(12px * var(--site-type, 1));
}
.info-row .k {
  color: var(--text-3);
}
.info-row .v {
  color: var(--text-1);
  font-family: var(--mono);
  font-size: calc(11.5px * var(--site-type, 1));
}

.tc-metrics {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.metric {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(86, 150, 255, 0.1);
  background: rgba(10, 22, 40, 0.5);
}
.metric-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.metric-label .icon {
  color: var(--cyan);
  opacity: 0.8;
}
.metric-value {
  font-family: var(--mono);
  font-size: calc(18px * var(--site-type, 1));
  font-weight: 600;
  color: #eef7ff;
  line-height: 1.3;
  margin-top: 2px;
}
.metric-unit {
  font-size: calc(11px * var(--site-type, 1));
  font-weight: 400;
  color: var(--text-3);
  margin-left: 3px;
}

.tc-block {
  padding: 9px 11px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(86, 150, 255, 0.1);
  background: rgba(10, 22, 40, 0.42);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.block-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.block-label .icon {
  color: var(--cyan);
  opacity: 0.8;
}
.block-empty {
  font-size: calc(12px * var(--site-type, 1));
  color: var(--text-3);
}
.task-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: calc(12.5px * var(--site-type, 1));
}
.task-name {
  color: #e6f2ff;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.task-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-2);
}
.task-progress .mono {
  width: 34px;
  text-align: right;
}
.task-progress .progress {
  flex: 1;
}
.route-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #e6f2ff;
  font-weight: 500;
  font-size: calc(12.5px * var(--site-type, 1));
}
.route-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}
.tc-block .muted {
  font-size: calc(11px * var(--site-type, 1));
}

.tc-foot {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-3);
  letter-spacing: 0.4px;
  padding: 0 2px;
}
</style>
