<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useFleetStore } from '@/stores/fleet'
import { DEMO_GEO, fmtLngLat, routeLengthKm, worldToLngLat } from '@/utils/geo'
import { DRONE_STATUS, DRONE_STATUS_ORDER } from '@/utils/labels'
import Panel from '@/components/base/Panel.vue'
import Icon from '@/components/base/Icon.vue'
import GaodePatrolMap from '@/components/map/GaodePatrolMap.vue'

type Basemap = 'vector' | 'satellite'
type TileStatus = 'loading' | 'online' | 'offline'

const fleet = useFleetStore()
const mapRef = ref<InstanceType<typeof GaodePatrolMap>>()

const basemap = ref<Basemap>('vector')
const tileStatus = ref<TileStatus>('loading')
const sheetOpen = ref(false)
const zoom = ref(13)
const follow = ref(false)
const keyword = ref('')
const activeRouteId = ref<string | null>(null)
const layers = reactive({ routes: true, fences: true, nests: true, drones: true, labels: true })

const basemaps: { key: Basemap; label: string; icon: string }[] = [
  { key: 'vector', label: '标准地图', icon: 'map' },
  { key: 'satellite', label: '卫星影像', icon: 'layers' },
]

const layerOptions = [
  { key: 'routes', label: '巡检航线', color: '#22d3ee' },
  { key: 'fences', label: '禁飞区', color: '#f87171' },
  { key: 'nests', label: '自动机巢', color: '#38bdf8' },
  { key: 'drones', label: '无人机', color: '#a78bfa' },
  { key: 'labels', label: '标注', color: '#94a3b8' },
] as const

const legendItems = DRONE_STATUS_ORDER.map((key) => ({ key, ...DRONE_STATUS[key] }))

const selected = computed(() => fleet.selectedDrone)
const selectedStatus = computed(() => (selected.value ? DRONE_STATUS[selected.value.status] : null))
const selectedTask = computed(() => fleet.taskById(selected.value?.taskId ?? null))
const selectedLngLat = computed(() => (selected.value ? worldToLngLat(selected.value.x, selected.value.y) : null))
const batteryColor = computed(() => {
  const b = selected.value?.battery ?? 0
  return b >= 50 ? '#34d399' : b >= 25 ? '#fbbf24' : '#f87171'
})

const tileStatusInfo = computed(() => {
  if (tileStatus.value === 'online') return { label: '高德瓦片 · 在线', cls: 'online' }
  if (tileStatus.value === 'loading') return { label: '高德瓦片 · 加载中', cls: 'loading' }
  return { label: '离线底图', cls: 'offline' }
})

const routeItems = computed(() =>
  fleet.routes.map((r) => ({
    id: r.id,
    name: r.name,
    color: r.color,
    closed: r.closed,
    km: routeLengthKm(r.points),
    running: fleet.tasks.filter((t) => t.routeId === r.id && t.status === 'running').length,
  })),
)

interface ResultItem {
  key: string
  kind: '无人机' | '航线' | '机巢'
  title: string
  sub: string
  color: string
  droneId?: string
  routeId?: string
  nest?: { x: number; y: number }
}

const searchResults = computed<ResultItem[] | null>(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return null
  const out: ResultItem[] = []
  for (const d of fleet.drones) {
    if (`${d.id} ${d.name} ${d.model}`.toLowerCase().includes(kw)) {
      out.push({
        key: `d-${d.id}`,
        kind: '无人机',
        title: `${d.name} · ${d.id}`,
        sub: `${DRONE_STATUS[d.status].label} · 电量 ${Math.round(d.battery)}% · 高度 ${Math.round(d.altitude)} m`,
        color: DRONE_STATUS[d.status].color,
        droneId: d.id,
      })
    }
  }
  for (const r of routeItems.value) {
    if (r.name.toLowerCase().includes(kw)) {
      out.push({
        key: `r-${r.id}`,
        kind: '航线',
        title: r.name,
        sub: `${r.km.toFixed(1)} km · ${r.closed ? '闭合环线' : '往返航线'}`,
        color: r.color,
        routeId: r.id,
      })
    }
  }
  for (const n of fleet.nests) {
    if (n.name.toLowerCase().includes(kw)) {
      out.push({
        key: `n-${n.id}`,
        kind: '机巢',
        title: n.name,
        sub: '自动机巢 · 点击定位',
        color: '#38bdf8',
        nest: { x: n.x, y: n.y },
      })
    }
  }
  return out.slice(0, 12)
})

function onMapSelect(id: string): void {
  fleet.select(id)
  activeRouteId.value = null
}

function selectDrone(id: string): void {
  fleet.select(id)
  activeRouteId.value = null
  mapRef.value?.focusOn(id)
}

function onPickRoute(id: string): void {
  const r = fleet.routes.find((x) => x.id === id)
  if (!r) return
  activeRouteId.value = id
  mapRef.value?.focusRoute(r.points)
}

function onPickResult(item: ResultItem): void {
  if (item.droneId) {
    selectDrone(item.droneId)
  } else if (item.routeId) {
    onPickRoute(item.routeId)
  } else if (item.nest) {
    activeRouteId.value = null
    mapRef.value?.focusWorld(item.nest.x, item.nest.y)
  }
}

function focusSelected(): void {
  if (fleet.selectedId) mapRef.value?.focusOn(fleet.selectedId)
}

function toggleFollow(): void {
  follow.value = !follow.value
  if (follow.value && fleet.selectedId) mapRef.value?.focusOn(fleet.selectedId)
}

function onMapInteract(): void {
  if (follow.value) follow.value = false
}

function resetView(): void {
  follow.value = false
  activeRouteId.value = null
  mapRef.value?.resetView()
}

watch(
  () => fleet.drones.length,
  (len) => {
    if (len > 0 && !fleet.selectedId) {
      const first = fleet.drones.find((d) => d.status === 'patrol') ?? fleet.drones[0]
      if (first) fleet.select(first.id)
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="map-patrol">
    <Panel class="stage-panel">
      <div class="stage-host" :class="{ 'sheet-open': sheetOpen }">
        <GaodePatrolMap
          ref="mapRef"
          :basemap="basemap"
          :selected-id="fleet.selectedId"
          :follow-selected="follow"
          :highlight-route-id="activeRouteId"
          :layers="layers"
          @select="onMapSelect"
          @status="tileStatus = $event"
          @zoom="zoom = $event"
          @interact="onMapInteract"
        />

        <!-- 左上：地图接入 / 底图 / 图层 / 搜索 -->
        <div class="hud hud-tl" :class="{ open: sheetOpen }">
          <div class="provider-head">
            <div class="provider-name">
              <span class="panel-tick" />
              高德地图
              <span class="provider-tag">AMap</span>
            </div>
            <span class="tile-status" :class="tileStatusInfo.cls">
              <i />{{ tileStatusInfo.label }}
            </span>
            <button class="sheet-toggle" :class="{ open: sheetOpen }" @click="sheetOpen = !sheetOpen">
              <Icon :name="sheetOpen ? 'close' : 'layers'" :size="12" />{{ sheetOpen ? '收起' : '图层/航线' }}
            </button>
          </div>
          <div class="provider-meta">
            <span>{{ DEMO_GEO.region }}</span>
            <span class="dot-sep">·</span>
            <span class="mono">{{ DEMO_GEO.crs }}</span>
            <button v-if="tileStatus === 'offline'" class="retry-link" @click="mapRef?.retryTiles()">重新加载</button>
          </div>

          <div class="seg basemap-seg">
            <button
              v-for="b in basemaps"
              :key="b.key"
              class="seg-btn"
              :class="{ active: basemap === b.key }"
              @click="basemap = b.key"
            >
              <Icon :name="b.icon" :size="13" />{{ b.label }}
            </button>
          </div>

          <div class="layer-grid">
            <button
              v-for="l in layerOptions"
              :key="l.key"
              class="layer-chip"
              :class="{ on: layers[l.key] }"
              @click="layers[l.key] = !layers[l.key]"
            >
              <i :style="{ background: l.color }" />{{ l.label }}
            </button>
          </div>

          <div class="search-box">
            <Icon name="search" :size="14" />
            <input v-model="keyword" class="input" placeholder="搜索无人机 / 航线 / 机巢" />
            <button v-if="keyword" class="clear-btn" title="清空" @click="keyword = ''">
              <Icon name="close" :size="12" />
            </button>
          </div>

          <div class="result-list">
            <template v-if="searchResults">
              <button v-for="item in searchResults" :key="item.key" class="result-item" @click="onPickResult(item)">
                <i class="result-dot" :style="{ background: item.color }" />
                <div class="ri-main">
                  <div class="ri-top">
                    <span class="ri-title">{{ item.title }}</span>
                    <span class="ri-kind">{{ item.kind }}</span>
                  </div>
                  <div class="ri-sub">{{ item.sub }}</div>
                </div>
              </button>
              <div v-if="!searchResults.length" class="empty-tip">
                <Icon name="search" :size="18" />未找到匹配的巡检目标
              </div>
            </template>
            <template v-else>
              <div class="list-caption">
                <span>巡检航线</span>
                <span class="mono">{{ routeItems.length }} 条</span>
              </div>
              <button
                v-for="r in routeItems"
                :key="r.id"
                class="route-item"
                :class="{ active: activeRouteId === r.id }"
                @click="onPickRoute(r.id)"
              >
                <i class="route-swatch" :style="{ background: r.color }" />
                <div class="ri-main">
                  <div class="ri-top">
                    <span class="ri-title">{{ r.name }}</span>
                    <span v-if="r.running > 0" class="running-tag">{{ r.running }} 执行中</span>
                  </div>
                  <div class="ri-sub">{{ r.km.toFixed(1) }} km · {{ r.closed ? '闭合环线' : '往返航线' }}</div>
                </div>
              </button>
            </template>
          </div>

          <div class="legend-row">
            <span v-for="s in legendItems" :key="s.key" class="lg-item">
              <i :style="{ background: s.color }" />{{ s.label }}
            </span>
          </div>
        </div>

        <!-- 顶部中间：KPI -->
        <div class="hud hud-tc">
          <div class="chip-stat">
            <span class="k">在线无人机</span>
            <span class="v cyan">{{ fleet.onlineCount }}<em>/ {{ fleet.drones.length }}</em></span>
          </div>
          <div class="chip-stat">
            <span class="k">执行中任务</span>
            <span class="v">{{ fleet.activeTasks }}</span>
          </div>
          <div class="chip-stat">
            <span class="k">巡检航线</span>
            <span class="v">{{ fleet.routes.length }}</span>
          </div>
          <div class="chip-stat">
            <span class="k">禁飞区</span>
            <span class="v red">{{ fleet.fences.length }}</span>
          </div>
        </div>

        <!-- 右上：控制 -->
        <div class="hud hud-tr">
          <button class="hbtn" :class="{ on: follow }" :disabled="!selected" @click="toggleFollow">
            <Icon name="locate" :size="14" />{{ follow ? '跟随中' : '跟随选中' }}
          </button>
          <button class="hbtn" :disabled="!selected" @click="focusSelected">
            <Icon name="map-pin" :size="14" />定位选中
          </button>
          <button class="hbtn" @click="resetView"><Icon name="refresh" :size="14" />复位视图</button>
        </div>

        <!-- 左下：选中无人机 -->
        <div v-if="selected && selectedStatus && selectedLngLat" class="hud hud-bl">
          <div class="sel-card">
            <div class="sel-main">
              <div class="sel-name">
                {{ selected.name }}
                <span class="mono">{{ selected.id }}</span>
              </div>
              <div class="sel-sub">
                <span
                  class="badge"
                  :style="{
                    color: selectedStatus.color,
                    background: `${selectedStatus.color}1a`,
                    borderColor: `${selectedStatus.color}40`,
                  }"
                >
                  <i class="bdot" />{{ selectedStatus.label }}
                </span>
                <span>{{ selected.model }}</span>
              </div>
            </div>
            <div class="sel-metrics">
              <div class="sm">
                <span class="k">电量</span>
                <span class="v" :style="{ color: batteryColor }">{{ Math.round(selected.battery) }}%</span>
              </div>
              <div class="sm">
                <span class="k">高度</span>
                <span class="v">{{ Math.round(selected.altitude) }} m</span>
              </div>
              <div class="sm">
                <span class="k">速度</span>
                <span class="v">{{ selected.speed.toFixed(1) }} m/s</span>
              </div>
            </div>
          </div>
          <div class="sel-pos">
            <span class="pos-k"><Icon name="map-pin" :size="12" />{{ DEMO_GEO.crs }}</span>
            <span class="mono">{{ fmtLngLat(selectedLngLat) }}</span>
            <span class="pos-sep" />
            <span class="pos-k">信号</span>
            <span class="mono">{{ Math.round(selected.signal) }}%</span>
          </div>
          <div v-if="selectedTask" class="sel-task">
            <span class="sel-task-name">{{ selectedTask.name }}</span>
            <div class="progress"><i :style="{ width: `${selectedTask.progress}%` }" /></div>
            <span class="mono">{{ Math.round(selectedTask.progress) }}%</span>
          </div>
        </div>

        <!-- 右下：缩放与版权 -->
        <div class="hud hud-br">
          <div class="zoom-tools">
            <button class="zbtn" title="放大" @click="mapRef?.zoomBy(1)"><Icon name="zoom-in" :size="16" /></button>
            <button class="zbtn" title="缩小" @click="mapRef?.zoomBy(-1)"><Icon name="zoom-out" :size="16" /></button>
          </div>
          <div class="attr">
            © 高德地图 AutoNavi · 瓦片 z{{ zoom.toFixed(1) }} · 左键拖拽 · 滚轮缩放 · 双击放大
          </div>
        </div>
      </div>
    </Panel>
  </div>
</template>

<style scoped>
.map-patrol {
  height: 100%;
  min-height: 600px;
}
.stage-panel {
  height: 100%;
  overflow: hidden;
}
.stage-panel :deep(.panel-body) {
  padding: 0;
  border-radius: var(--radius);
  overflow: hidden;
}
.stage-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 480px;
  background: #060f1c;
  overflow: hidden;
}

/* HUD 公共 */
.hud {
  position: absolute;
  z-index: 3;
  color: var(--text-2);
  font-size: calc(12px * var(--site-type, 1));
  pointer-events: none;
}

/* 左上：地图接入面板 */
.hud-tl {
  left: 14px;
  top: 14px;
  width: 248px;
  max-height: calc(100% - 174px);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 11px;
  border-radius: var(--radius);
  background: rgba(7, 15, 28, 0.84);
  border: 1px solid var(--border);
  backdrop-filter: blur(10px);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.28);
  pointer-events: auto;
}
.provider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.provider-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: calc(12.5px * var(--site-type, 1));
  font-weight: 600;
  color: #e6f3ff;
  white-space: nowrap;
}
.provider-tag {
  font-family: var(--mono);
  font-size: calc(9px * var(--site-type, 1));
  font-weight: 400;
  letter-spacing: 0.4px;
  color: #93c5fd;
  padding: 1px 4px;
  border-radius: 4px;
  border: 1px solid rgba(96, 165, 250, 0.35);
  background: rgba(59, 130, 246, 0.12);
}
.tile-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: 999px;
  font-size: calc(10px * var(--site-type, 1));
  white-space: nowrap;
  border: 1px solid transparent;
}
.tile-status i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}
.tile-status.online {
  color: #86efac;
  background: rgba(52, 211, 153, 0.1);
  border-color: rgba(52, 211, 153, 0.26);
}
.tile-status.loading {
  color: #fde68a;
  background: rgba(251, 191, 36, 0.1);
  border-color: rgba(251, 191, 36, 0.26);
}
.tile-status.loading i {
  animation: blink calc(1s * var(--site-motion, 1)) infinite;
}
.tile-status.offline {
  color: #fca5a5;
  background: rgba(248, 113, 113, 0.1);
  border-color: rgba(248, 113, 113, 0.3);
}
.provider-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: -3px;
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
}
.dot-sep {
  opacity: 0.6;
}
.retry-link {
  margin-left: auto;
  padding: 0;
  border: none;
  background: none;
  color: var(--cyan);
  font-size: calc(10.5px * var(--site-type, 1));
  cursor: pointer;
  text-decoration: underline;
}
.basemap-seg {
  width: 100%;
}
.basemap-seg .seg-btn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 5px 6px;
}
.layer-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.layer-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 7px;
  border-radius: calc(var(--site-radius) * 0.5);
  border: 1px solid var(--border);
  background: rgba(8, 16, 30, 0.6);
  color: var(--text-3);
  font-size: calc(10.5px * var(--site-type, 1));
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
  white-space: nowrap;
}
.layer-chip i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  opacity: 0.45;
}
.layer-chip:hover {
  color: var(--text-1);
  border-color: var(--border-strong);
}
.layer-chip.on {
  color: #dcecff;
  border-color: rgba(34, 211, 238, 0.38);
  background: rgba(34, 211, 238, 0.09);
}
.layer-chip.on i {
  opacity: 1;
}
.search-box {
  position: relative;
  flex-shrink: 0;
}
.search-box .icon {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-3);
  pointer-events: none;
}
.search-box .input {
  height: 31px;
  padding-left: 29px;
  padding-right: 26px;
  font-size: calc(12px * var(--site-type, 1));
}
.clear-btn {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  padding: 3px;
  border: none;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.clear-btn:hover {
  color: var(--text-1);
}
.result-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-height: 0;
  overflow-y: auto;
  margin: 0 -3px;
  padding: 0 3px 2px;
}
.list-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 2px 4px;
  font-size: calc(10.5px * var(--site-type, 1));
  letter-spacing: 0.5px;
  color: var(--text-3);
}
.route-item,
.result-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  flex-shrink: 0;
  padding: 6px 7px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: rgba(10, 22, 40, 0.45);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
}
.route-item:hover,
.result-item:hover {
  background: rgba(86, 150, 255, 0.1);
  border-color: var(--border);
}
.route-item.active {
  background: linear-gradient(90deg, rgba(34, 211, 238, 0.15), rgba(76, 141, 255, 0.06));
  border-color: rgba(34, 211, 238, 0.42);
}
.route-swatch {
  width: 4px;
  height: 24px;
  border-radius: 3px;
  flex-shrink: 0;
  box-shadow: 0 0 6px rgba(34, 211, 238, 0.35);
}
.result-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.ri-main {
  flex: 1;
  min-width: 0;
}
.ri-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ri-title {
  font-size: calc(11.5px * var(--site-type, 1));
  font-weight: 600;
  color: #e4f1ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ri-kind {
  flex-shrink: 0;
  padding: 0 4px;
  border-radius: 4px;
  border: 1px solid var(--border);
  font-size: calc(9.5px * var(--site-type, 1));
  color: var(--text-3);
}
.running-tag {
  flex-shrink: 0;
  padding: 0 4px;
  border-radius: 4px;
  border: 1px solid rgba(34, 211, 238, 0.28);
  background: rgba(34, 211, 238, 0.12);
  font-size: calc(9.5px * var(--site-type, 1));
  color: #a5f3fc;
  white-space: nowrap;
}
.ri-sub {
  margin-top: 2px;
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.empty-tip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 16px 0;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.legend-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 9px;
  padding-top: 7px;
  border-top: 1px solid var(--border);
}
.lg-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-2);
  white-space: nowrap;
}
.lg-item i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}

/* 顶部中间 KPI */
.hud-tc {
  left: 50%;
  top: 14px;
  transform: translateX(-50%);
  display: flex;
  gap: 8px;
}
.chip-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  min-width: 78px;
  padding: 6px 12px 7px;
  border-radius: var(--radius);
  background: rgba(7, 15, 28, 0.76);
  border: 1px solid var(--border);
  backdrop-filter: blur(8px);
}
.chip-stat .k {
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
}
.chip-stat .v {
  font-family: var(--mono);
  font-size: calc(16px * var(--site-type, 1));
  font-weight: 700;
  color: #f0f8ff;
  line-height: 1.2;
}
.chip-stat .v em {
  margin-left: 3px;
  font-style: normal;
  font-size: calc(10px * var(--site-type, 1));
  font-weight: 400;
  color: var(--text-3);
}
.chip-stat .v.cyan {
  color: var(--cyan);
}
.chip-stat .v.red {
  color: #fca5a5;
}

/* 右上控制 */
.hud-tr {
  right: 14px;
  top: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  pointer-events: auto;
}
.hbtn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 11px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: rgba(7, 15, 28, 0.8);
  color: var(--text-2);
  font-size: calc(12px * var(--site-type, 1));
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
  backdrop-filter: blur(8px);
  white-space: nowrap;
}
.hbtn:hover {
  color: #e6f6ff;
  border-color: var(--border-strong);
}
.hbtn.on {
  color: var(--cyan);
  border-color: rgba(34, 211, 238, 0.5);
  background: rgba(34, 211, 238, 0.12);
}
.hbtn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 左下选中卡片 */
.hud-bl {
  left: 14px;
  bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 310px;
  max-width: 388px;
}
.sel-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 13px;
  border-radius: var(--radius);
  background: rgba(7, 15, 28, 0.82);
  border: 1px solid var(--border);
  backdrop-filter: blur(8px);
}
.sel-name {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: calc(13.5px * var(--site-type, 1));
  font-weight: 600;
  color: #f0f8ff;
}
.sel-name .mono {
  font-size: calc(10.5px * var(--site-type, 1));
  font-weight: 400;
  color: var(--text-3);
}
.sel-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.sel-metrics {
  display: flex;
  gap: 12px;
}
.sm {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
}
.sm .k {
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
}
.sm .v {
  font-family: var(--mono);
  font-size: calc(12.5px * var(--site-type, 1));
  font-weight: 600;
  color: #e8f2ff;
  white-space: nowrap;
}
.sel-pos {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 12px;
  border-radius: var(--radius-sm);
  background: rgba(7, 15, 28, 0.82);
  border: 1px solid var(--border);
  backdrop-filter: blur(8px);
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-2);
  white-space: nowrap;
}
.pos-k {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--cyan);
}
.sel-pos .mono {
  font-size: calc(11px * var(--site-type, 1));
  color: #dbeafe;
}
.pos-sep {
  width: 1px;
  height: 12px;
  margin: 0 1px;
  background: var(--border);
}
.sel-task {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 12px;
  border-radius: var(--radius-sm);
  background: rgba(7, 15, 28, 0.82);
  border: 1px solid var(--border);
  backdrop-filter: blur(8px);
  font-size: calc(11.5px * var(--site-type, 1));
  color: var(--text-2);
}
.sel-task-name {
  max-width: 170px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #dcecff;
}
.sel-task .progress {
  flex: 1;
}
.sel-task .mono {
  width: 34px;
  text-align: right;
  color: var(--cyan);
}

/* 右下缩放与版权 */
.hud-br {
  right: 14px;
  bottom: 14px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 7px;
}
.zoom-tools {
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-sm);
  overflow: hidden;
  border: 1px solid var(--border);
  background: rgba(7, 15, 28, 0.82);
  backdrop-filter: blur(8px);
  pointer-events: auto;
}
.zbtn {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
}
.zbtn + .zbtn {
  border-top: 1px solid var(--border);
}
.zbtn:hover {
  color: var(--cyan);
  background: rgba(34, 211, 238, 0.1);
}
.attr {
  padding: 4px 10px;
  border-radius: calc(var(--site-radius) * 0.5833);
  background: rgba(7, 15, 28, 0.72);
  border: 1px solid rgba(86, 150, 255, 0.1);
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
}

@media (max-width: 1360px) {
  .attr {
    max-width: 300px;
    white-space: normal;
    text-align: right;
    line-height: 1.5;
  }
  .hud-tc {
    left: auto;
    right: 14px;
    top: 130px;
    transform: none;
    flex-direction: column;
    gap: 6px;
  }
  .chip-stat {
    flex-direction: row;
    justify-content: space-between;
    min-width: 116px;
    padding: 5px 10px;
  }
}

/* 移动端：HUD 折叠为底部抽屉 */
.sheet-toggle {
  display: none;
}
@media (max-width: 768px) {
  .map-patrol {
    height: 100%;
    min-height: 0;
  }
  .stage-host {
    min-height: 0;
  }
  .hud-tc {
    display: none;
  }
  .hud-tl {
    left: 8px;
    right: 8px;
    top: auto;
    bottom: 8px;
    width: auto;
    max-height: 54%;
    padding: 9px 10px;
    gap: 7px;
  }
  .hud-tl:not(.open) {
    padding: 8px 10px;
  }
  .hud-tl:not(.open) > :not(.provider-head) {
    display: none;
  }
  .hud-tl.open {
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }
  .provider-head {
    gap: 6px;
  }
  .provider-name {
    font-size: 12px;
  }
  .tile-status {
    font-size: 10px;
    padding: 2px 6px;
  }
  .sheet-toggle {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 8px;
    margin-left: auto;
    border-radius: calc(var(--site-radius) * 0.5);
    border: 1px solid rgba(34, 211, 238, 0.35);
    background: rgba(34, 211, 238, 0.1);
    color: #a5f3fc;
    font-size: 11px;
    white-space: nowrap;
    cursor: pointer;
  }
  .sheet-toggle.open {
    border-color: var(--border-strong);
    background: rgba(86, 150, 255, 0.1);
    color: var(--text-2);
  }
  .basemap-seg .seg-btn {
    padding: 6px 6px;
    font-size: 12px;
  }
  .layer-chip {
    height: 26px;
    padding: 0 8px;
    font-size: 11px;
  }
  .search-box .input {
    height: 38px;
    padding-left: 30px;
    padding-right: 30px;
    font-size: 16px;
  }
  .result-list {
    max-height: 150px;
  }
  .list-caption {
    font-size: 11px;
  }
  .route-item,
  .result-item {
    padding: 8px;
  }
  .ri-title {
    font-size: 12px;
  }
  .ri-sub {
    font-size: 10.5px;
  }
  .legend-row {
    padding-top: 6px;
  }

  .hud-tr {
    right: 8px;
    top: 8px;
    gap: 5px;
  }
  .hbtn {
    height: 32px;
    padding: 0 9px;
    font-size: 11px;
    gap: 4px;
  }

  .hud-bl {
    left: 8px;
    right: 8px;
    bottom: 62px;
    min-width: 0;
    max-width: none;
    gap: 5px;
  }
  .sheet-open .hud-bl,
  .sheet-open .hud-br {
    display: none;
  }
  .sel-card {
    gap: 8px;
    padding: 8px 10px;
  }
  .sel-name {
    font-size: 12.5px;
  }
  .sel-sub {
    font-size: 10.5px;
  }
  .sel-metrics {
    gap: 10px;
  }
  .sm .v {
    font-size: 12px;
  }
  .sel-pos {
    padding: 5px 10px;
    font-size: 10.5px;
    gap: 6px;
    overflow: hidden;
  }
  .sel-task {
    padding: 6px 10px;
    font-size: 11px;
  }
  .sel-task-name {
    max-width: 130px;
  }

  .hud-br {
    right: 8px;
    top: 122px;
    bottom: auto;
    gap: 0;
  }
  .attr {
    display: none;
  }
  .zbtn {
    width: 36px;
    height: 36px;
  }
}
</style>
