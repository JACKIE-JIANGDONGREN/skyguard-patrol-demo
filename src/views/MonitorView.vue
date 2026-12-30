<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { DroneStatus } from '@shared/types'
import { useFleetStore } from '@/stores/fleet'
import { DRONE_STATUS, DRONE_STATUS_ORDER } from '@/utils/labels'
import Panel from '@/components/base/Panel.vue'
import Icon from '@/components/base/Icon.vue'
import AirspaceMap from '@/components/map/AirspaceMap.vue'
import DroneTelemetryCard from '@/components/DroneTelemetryCard.vue'

const fleet = useFleetStore()
const mapRef = ref<InstanceType<typeof AirspaceMap>>()
const listRef = ref<HTMLDivElement>()

const keyword = ref('')
const filter = ref<'all' | DroneStatus>('all')

const filterChips = computed(() => {
  const counts = new Map<DroneStatus, number>()
  for (const d of fleet.drones) counts.set(d.status, (counts.get(d.status) ?? 0) + 1)
  return [
    { key: 'all' as const, label: '全部', color: '#9db2ce', count: fleet.drones.length },
    ...DRONE_STATUS_ORDER.map((s) => ({
      key: s,
      label: DRONE_STATUS[s].label,
      color: DRONE_STATUS[s].color,
      count: counts.get(s) ?? 0,
    })),
  ]
})

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return fleet.drones.filter((d) => {
    if (filter.value !== 'all' && d.status !== filter.value) return false
    if (!kw) return true
    return `${d.id} ${d.name} ${d.model}`.toLowerCase().includes(kw)
  })
})

function batColor(b: number): string {
  return b >= 50 ? '#34d399' : b >= 25 ? '#fbbf24' : '#f87171'
}

function pick(id: string): void {
  fleet.select(id)
  mapRef.value?.focusOn(id)
}

function onMapSelect(id: string): void {
  fleet.select(id)
}

/* 首次进入：默认选中一架作业中的无人机；若从其他页面带入选中项则自动聚焦 */
const hadSelection = !!fleet.selectedId
let initialFocusDone = false

onMounted(() => {
  if (!fleet.selectedId) {
    const first = fleet.drones.find((d) => d.status === 'patrol') ?? fleet.drones[0]
    if (first) fleet.select(first.id)
  }
})

watch(
  () => [fleet.selectedId, fleet.drones.length] as [string | null, number],
  ([id, len], oldVal) => {
    if (initialFocusDone) return
    if (id && len > 0) {
      initialFocusDone = true
      if (hadSelection && (!oldVal || oldVal[1] === 0)) {
        void nextTick(() => {
          if (id) mapRef.value?.focusOn(id)
        })
      }
    }
  },
  { immediate: true },
)

watch(
  () => fleet.selectedId,
  async () => {
    await nextTick()
    const el = listRef.value?.querySelector('.drone-item.active') as HTMLElement | null
    const list = listRef.value
    if (!el || !list) return
    const elRect = el.getBoundingClientRect()
    const listRect = list.getBoundingClientRect()
    if (elRect.top < listRect.top) list.scrollTop -= listRect.top - elRect.top
    else if (elRect.bottom > listRect.bottom) list.scrollTop += elRect.bottom - listRect.bottom
  },
)
</script>

<template>
  <div class="monitor">
    <Panel class="fleet-panel" title="机群列表" :sub="`${fleet.onlineCount}/${fleet.drones.length} 在线`">
      <div class="search-box">
        <Icon name="search" :size="14" />
        <input v-model="keyword" class="input" placeholder="搜索编号 / 名称 / 机型" />
      </div>
      <div class="chips">
        <button
          v-for="c in filterChips"
          :key="c.key"
          class="chip"
          :class="{ active: filter === c.key }"
          @click="filter = c.key"
        >
          <i class="chip-dot" :style="{ background: c.color }" />
          {{ c.label }}
          <span class="chip-count">{{ c.count }}</span>
        </button>
      </div>
      <div ref="listRef" class="dlist">
        <button
          v-for="d in filtered"
          :key="d.id"
          class="drone-item"
          :class="{ active: d.id === fleet.selectedId, offline: d.status === 'offline' }"
          @click="pick(d.id)"
        >
          <span
            class="status-dot"
            :style="{ background: DRONE_STATUS[d.status].color, boxShadow: `0 0 8px ${DRONE_STATUS[d.status].color}80` }"
          />
          <div class="di-main">
            <div class="di-top">
              <span class="di-id mono">{{ d.id }}</span>
              <span class="di-name">{{ d.name }}</span>
            </div>
            <div class="di-meta">
              {{ DRONE_STATUS[d.status].label }} · {{ d.speed.toFixed(1) }} m/s · {{ Math.round(d.altitude) }} m
            </div>
          </div>
          <div class="di-bat">
            <span class="di-bat-val mono" :style="{ color: batColor(d.battery) }">{{ Math.round(d.battery) }}%</span>
            <div class="di-bat-bar"><i :style="{ width: `${d.battery}%`, background: batColor(d.battery) }" /></div>
          </div>
        </button>
        <div v-if="!filtered.length" class="empty">
          <Icon name="search" :size="20" />没有符合条件的无人机
        </div>
        <div v-if="!fleet.drones.length" class="loading-block"><span class="spinner" />正在连接遥测链路…</div>
      </div>
    </Panel>

    <Panel class="map-panel" title="GIS 空域态势" sub="模拟矢量底图 · 实时轨迹">
      <template #action>
        <span class="map-sel">
          <span class="map-sel-dot" />
          {{ fleet.selectedDrone ? `${fleet.selectedDrone.name} · ${DRONE_STATUS[fleet.selectedDrone.status].label}` : '未选择目标' }}
        </span>
        <span class="map-tip-text">滚轮缩放 · 拖拽平移 · 双击放大</span>
      </template>
      <div class="map-wrap">
        <AirspaceMap
          ref="mapRef"
          interactive
          :selected-id="fleet.selectedId"
          :show-labels="true"
          @select="onMapSelect"
        />
      </div>
    </Panel>

    <Panel class="telemetry-panel" title="实时遥测" :sub="fleet.selectedDrone?.id">
      <template #action>
        <span class="live-chip"><i />1 Hz 实时</span>
      </template>
      <DroneTelemetryCard :drone="fleet.selectedDrone" />
    </Panel>
  </div>
</template>

<style scoped>
.monitor {
  display: grid;
  grid-template-columns: 288px minmax(0, 1fr) 308px;
  gap: 14px;
  height: 100%;
  min-height: 640px;
}

/* 左侧机群列表 */
.fleet-panel :deep(.panel-body) {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-height: 0;
  padding-top: 4px;
}
.search-box {
  position: relative;
  flex-shrink: 0;
}
.search-box .icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-3);
  pointer-events: none;
}
.search-box .input {
  padding-left: 31px;
  height: 32px;
  font-size: calc(12.5px * var(--site-type, 1));
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  flex-shrink: 0;
}
.chip {
  height: 23px;
  padding: 0 7px;
  font-size: calc(11px * var(--site-type, 1));
  gap: 4px;
}
.chip-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.chip-count {
  font-family: var(--mono);
  opacity: 0.75;
}
.dlist {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0 -4px;
  padding: 0 4px 2px;
}
.drone-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 9px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: rgba(10, 22, 40, 0.45);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
  flex-shrink: 0;
}
.drone-item:hover {
  background: rgba(86, 150, 255, 0.09);
  border-color: var(--border);
}
.drone-item.active {
  background: linear-gradient(90deg, rgba(34, 211, 238, 0.14), rgba(76, 141, 255, 0.06));
  border-color: rgba(34, 211, 238, 0.4);
}
.drone-item.offline {
  opacity: 0.6;
}
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.di-main {
  flex: 1;
  min-width: 0;
}
.di-top {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.di-id {
  font-size: calc(12.5px * var(--site-type, 1));
  font-weight: 600;
  color: #e8f3ff;
}
.di-name {
  font-size: calc(11.5px * var(--site-type, 1));
  color: var(--text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.di-meta {
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-3);
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.di-bat {
  width: 48px;
  flex-shrink: 0;
  text-align: right;
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-end;
}
.di-bat-val {
  font-size: calc(11.5px * var(--site-type, 1));
  font-weight: 600;
}
.di-bat-bar {
  width: 100%;
  height: 3px;
  border-radius: 999px;
  background: rgba(86, 150, 255, 0.14);
  overflow: hidden;
}
.di-bat-bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width calc(0.6s * var(--site-motion, 1)) linear;
}

/* 中间地图 */
.map-panel :deep(.panel-body) {
  padding: 0 10px 10px;
}
.map-sel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(34, 211, 238, 0.1);
  border: 1px solid rgba(34, 211, 238, 0.3);
  color: #a5f3fc;
  font-size: calc(11.5px * var(--site-type, 1));
  white-space: nowrap;
}
.map-sel-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cyan);
  box-shadow: 0 0 6px var(--cyan);
}
.map-tip-text {
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
}
.map-wrap {
  height: 100%;
  border-radius: var(--radius);
  overflow: hidden;
}

/* 右侧遥测 */
.telemetry-panel :deep(.panel-body) {
  overflow-y: auto;
  padding-top: 6px;
}
.live-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: calc(11px * var(--site-type, 1));
  color: #a7f3d0;
  white-space: nowrap;
}
.live-chip i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--green);
  animation: blink calc(1.6s * var(--site-motion, 1)) infinite;
}

@media (max-width: 1480px) {
  .map-tip-text {
    display: none;
  }
}

@media (max-width: 768px) {
  .monitor {
    display: flex;
    flex-direction: column;
    height: auto;
    min-height: 0;
    gap: 12px;
  }
  .map-panel {
    order: 1;
    height: 320px;
  }
  .map-panel :deep(.panel-body) {
    padding: 0 8px 8px;
  }
  .telemetry-panel {
    order: 2;
  }
  .telemetry-panel :deep(.panel-body) {
    overflow: visible;
    padding: 4px 12px 12px;
  }
  .fleet-panel {
    order: 3;
  }
  .fleet-panel :deep(.panel-body) {
    padding: 4px 12px 12px;
  }
  .fleet-panel .dlist {
    flex: none;
    max-height: 320px;
  }
  .map-sel {
    font-size: 11px;
    padding: 3px 8px;
  }
  .search-box .input {
    height: 38px;
    font-size: 16px;
  }
  .chips {
    gap: 6px;
  }
}
</style>
