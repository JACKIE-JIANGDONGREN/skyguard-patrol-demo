<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { OverviewPayload } from '@shared/types'
import { api } from '@/services/api'
import { useFleetStore } from '@/stores/fleet'
import { useToastStore } from '@/stores/toast'
import { useNow } from '@/composables/useNow'
import { DRONE_STATUS, TASK_STATUS, ALARM_LEVEL } from '@/utils/labels'
import { fmtNum, timeAgo } from '@/utils/format'
import { C, tooltipStyle, axisLabel, splitLine } from '@/utils/palette'
import type { EChartsOption } from '@/utils/echarts'
import AirspaceMap from '@/components/map/AirspaceMap.vue'
import Panel from '@/components/base/Panel.vue'
import StatCard from '@/components/base/StatCard.vue'
import EChart from '@/components/base/EChart.vue'
import Icon from '@/components/base/Icon.vue'

const router = useRouter()
const fleet = useFleetStore()
const toast = useToastStore()
const now = useNow(15000)

const overview = ref<OverviewPayload | null>(null)
const error = ref('')
const acking = ref<string | null>(null)
let timer: number | null = null

async function load(): Promise<void> {
  try {
    overview.value = await api.getOverview()
    error.value = ''
  } catch (err) {
    error.value = err instanceof Error ? err.message : '数据加载失败'
  }
}

onMounted(() => {
  void load()
  timer = window.setInterval(() => void load(), 5000)
})
onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer)
})

const k = computed(() => overview.value?.kpis ?? null)
const trend = computed(() => overview.value?.trend ?? [])
const statusDist = computed(() => overview.value?.statusDist ?? [])
const totalDrones = computed(() => statusDist.value.reduce((s, d) => s + d.value, 0))

const kmDelta = computed<{ text: string; up: boolean } | null>(() => {
  const t = trend.value
  if (t.length < 2) return null
  const last = t[t.length - 1].km
  const prev = t[t.length - 2].km
  if (!prev) return null
  const diff = ((last - prev) / prev) * 100
  return { text: `${Math.abs(diff).toFixed(1)}%`, up: diff >= 0 }
})

const pendingCount = computed(() => fleet.tasks.filter((t) => t.status === 'pending').length)
const runningTasks = computed(() =>
  fleet.tasks
    .filter((t) => t.status === 'running')
    .sort((a, b) => b.progress - a.progress),
)
const recentAlarms = computed(() =>
  [...fleet.alarms].sort((a, b) => Number(a.handled) - Number(b.handled) || b.ts - a.ts).slice(0, 24),
)

const donutOption = computed<EChartsOption>(() => ({
  tooltip: { ...tooltipStyle, trigger: 'item', formatter: '{b}：{c} 架（{d}%）' },
  series: [
    {
      type: 'pie',
      radius: ['62%', '84%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: false,
      padAngle: 2,
      itemStyle: { borderRadius: 4, borderColor: 'rgba(10,19,34,.9)', borderWidth: 1 },
      label: { show: false },
      labelLine: { show: false },
      emphasis: { scaleSize: 4 },
      data: statusDist.value.map((d) => ({
        name: d.name,
        value: d.value,
        itemStyle: { color: DRONE_STATUS[d.key].color },
      })),
    },
  ],
}))

const trendOption = computed<EChartsOption>(() => ({
  tooltip: { ...tooltipStyle, trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(86,150,255,.05)' } } },
  legend: {
    right: 4,
    top: 0,
    itemWidth: 10,
    itemHeight: 4,
    icon: 'roundRect',
    textStyle: { color: '#9db2ce', fontSize: 11 },
  },
  grid: { left: 4, right: 4, top: 32, bottom: 2, containLabel: true },
  xAxis: {
    type: 'category',
    data: trend.value.map((p) => p.label),
    axisLine: { lineStyle: { color: 'rgba(86,150,255,.18)' } },
    axisTick: { show: false },
    axisLabel,
  },
  yAxis: [
    {
      type: 'value',
      name: 'km',
      nameTextStyle: { color: '#5f7694', fontSize: 10, padding: [0, 18, 0, 0] },
      axisLabel,
      splitLine,
    },
    {
      type: 'value',
      axisLabel,
      splitLine: { show: false },
    },
  ],
  series: [
    {
      name: '巡检里程',
      type: 'bar',
      barWidth: 12,
      data: trend.value.map((p) => Number(p.km.toFixed(1))),
      itemStyle: {
        borderRadius: [4, 4, 0, 0],
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: C.cyan },
            { offset: 1, color: 'rgba(34,211,238,.18)' },
          ],
        },
      },
    },
    {
      name: '飞行架次',
      type: 'line',
      yAxisIndex: 1,
      smooth: true,
      symbol: 'circle',
      symbolSize: 5,
      data: trend.value.map((p) => p.flights),
      lineStyle: { width: 2, color: C.amber },
      itemStyle: { color: C.amber, borderColor: '#0a1322', borderWidth: 1.5 },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(251,191,36,.18)' },
            { offset: 1, color: 'rgba(251,191,36,0)' },
          ],
        },
      },
    },
  ],
}))

function onMapSelect(id: string): void {
  fleet.select(id)
  router.push('/monitor')
}

async function ack(id: string): Promise<void> {
  acking.value = id
  try {
    await fleet.ackAlarm(id)
    toast.push('告警已确认处理', 'success')
  } catch (err) {
    toast.push(err instanceof Error ? err.message : '操作失败', 'error')
  } finally {
    acking.value = null
  }
}
</script>

<template>
  <div class="dash">
    <div class="dash-stats">
      <StatCard
        label="在线无人机"
        :value="k ? `${k.onlineDrones}/${k.totalDrones}` : '–'"
        unit="架"
        icon="drone"
        color="#22d3ee"
        :sub="k ? `平均电量 ${Math.round(k.avgBattery)}% · 利用率 ${Math.round(k.utilization)}%` : '正在同步机群数据…'"
        :spark="trend.map((p) => p.flights)"
      />
      <StatCard
        label="执行中任务"
        :value="k ? `${k.activeTasks}` : '–'"
        unit="项"
        icon="tasks"
        color="#818cf8"
        :sub="k ? `待执行 ${pendingCount} 项 · 今日飞行 ${k.todayFlights} 架次` : '正在同步任务数据…'"
      />
      <StatCard
        label="今日巡检里程"
        :value="k ? fmtNum(k.todayKm, 1) : '–'"
        unit="km"
        icon="activity"
        color="#34d399"
        :delta="kmDelta?.text ?? ''"
        :delta-up="kmDelta?.up ?? true"
        :sub="k ? `航线覆盖 ${Math.round(k.coverage)}% · 累计识别缺陷 ${k.defects} 处` : '正在同步里程数据…'"
        :spark="trend.map((p) => p.km)"
      />
      <StatCard
        label="今日告警"
        :value="k ? `${k.todayAlarms}` : '–'"
        unit="条"
        icon="alert"
        color="#fbbf24"
        :sub="k ? `严重 ${k.criticalAlarms} 条 · 未处理 ${k.unhandledAlarms} 条` : '正在同步告警数据…'"
        :spark="trend.map((p) => p.alarms)"
      />
    </div>

    <div class="dash-row dash-row-2">
      <Panel class="map-panel" title="全域空域态势" sub="1000 × 620 模拟空域 · 实时推送">
        <template #action>
          <RouterLink to="/monitor" class="panel-link">
            进入实时监控 <Icon name="arrow-right" :size="13" />
          </RouterLink>
        </template>
        <div class="map-wrap">
          <AirspaceMap compact :interactive="false" @select="onMapSelect" />
          <div class="map-live"><span class="pulse-dot" />LIVE · 1 Hz</div>
          <div class="map-hint">点击无人机标记查看实时遥测</div>
        </div>
      </Panel>

      <div class="side-col">
        <Panel class="donut-panel" title="机群状态分布" :sub="`${totalDrones} 架在册`">
          <div class="donut-wrap">
            <div class="donut-chart">
              <div class="donut-center">
                <div class="donut-num mono">{{ totalDrones }}</div>
                <div class="donut-cap">在册机群</div>
              </div>
              <EChart :option="donutOption" height="100%" />
            </div>
            <div class="donut-legend">
              <div v-for="d in statusDist" :key="d.key" class="dl-row">
                <span class="dl-dot" :style="{ background: DRONE_STATUS[d.key].color }" />
                <span class="dl-name">{{ d.name }}</span>
                <span class="dl-val mono">{{ d.value }}</span>
              </div>
            </div>
          </div>
        </Panel>

        <Panel class="alarm-panel" title="实时告警" :sub="`未处理 ${fleet.unhandledAlarms.length} 条`">
          <template #action>
            <span class="legend-dot"><i class="crit" />严重</span>
            <span class="legend-dot"><i class="warn" />预警</span>
          </template>
          <div class="alarm-list">
            <div v-for="a in recentAlarms" :key="a.id" class="alarm-item" :class="{ handled: a.handled }">
              <span
                class="a-level"
                :style="{ color: ALARM_LEVEL[a.level].color, background: `${ALARM_LEVEL[a.level].color}1a` }"
              >
                <i class="bdot" />{{ ALARM_LEVEL[a.level].label }}
              </span>
              <div class="a-main">
                <div class="a-msg">{{ a.message }}</div>
                <div class="a-meta">{{ a.type }} · {{ a.droneId ?? '系统' }} · {{ timeAgo(a.ts, now) }}</div>
              </div>
              <button v-if="!a.handled" class="btn sm ghost" :disabled="acking === a.id" @click="ack(a.id)">
                {{ acking === a.id ? '处理中' : '处理' }}
              </button>
              <span v-else class="a-done">已处理</span>
            </div>
            <div v-if="!recentAlarms.length" class="empty">暂无告警，系统运行平稳</div>
          </div>
        </Panel>
      </div>
    </div>

    <div class="dash-row dash-row-3">
      <Panel title="近 7 日巡检趋势" sub="里程 · 架次">
        <template #action>
          <button v-if="error" class="panel-link" @click="load"><Icon name="refresh" :size="12" /> 重试</button>
          <span v-else>数据每 5 秒刷新</span>
        </template>
        <div class="chart-fill">
          <EChart v-if="trend.length" :option="trendOption" height="100%" />
          <div v-else class="loading-block"><span class="spinner" />正在加载趋势数据…</div>
        </div>
      </Panel>

      <Panel title="执行中任务" :sub="`${runningTasks.length} 项正在执行`">
        <template #action>
          <RouterLink to="/tasks" class="panel-link">任务中心 <Icon name="arrow-right" :size="13" /></RouterLink>
        </template>
        <div class="run-list">
          <div v-for="t in runningTasks" :key="t.id" class="run-item">
            <div class="run-head">
              <span class="run-name">{{ t.name }}</span>
              <span class="run-pct mono" :style="{ color: TASK_STATUS[t.status].color }">{{ Math.round(t.progress) }}%</span>
            </div>
            <div class="progress"><i :style="{ width: `${t.progress}%` }" /></div>
            <div class="run-meta">
              <span>{{ t.id }} · {{ t.droneId ?? '待分配' }}</span>
              <span class="mono">{{ fmtNum(t.inspectedKm) }} / {{ fmtNum(t.distanceKm) }} km</span>
            </div>
          </div>
          <div v-if="!runningTasks.length" class="empty">
            <Icon name="tasks" :size="22" />当前没有执行中的任务
          </div>
        </div>
      </Panel>
    </div>
  </div>
</template>

<style scoped>
.dash {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.dash-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
.dash-row {
  display: grid;
  gap: 14px;
}
.dash-row-2 {
  grid-template-columns: minmax(0, 2.15fr) minmax(0, 1fr);
  height: 372px;
}
.dash-row-3 {
  grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr);
  height: 258px;
}

.map-panel :deep(.panel-body) {
  padding: 0 10px 10px;
}
.map-wrap {
  position: relative;
  height: 100%;
  border-radius: var(--radius);
  overflow: hidden;
}
.map-live {
  position: absolute;
  top: 10px;
  right: 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(6, 14, 26, 0.78);
  border: 1px solid rgba(52, 211, 153, 0.35);
  color: #a7f3d0;
  font-size: calc(10.5px * var(--site-type, 1));
  font-family: var(--mono);
  letter-spacing: 0.5px;
  pointer-events: none;
}
.pulse-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--green);
  animation: blink calc(1.6s * var(--site-motion, 1)) infinite;
}
.map-hint {
  position: absolute;
  right: 12px;
  bottom: 12px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  padding: 3px 8px;
  border-radius: calc(var(--site-radius) * 0.5);
  background: rgba(6, 14, 26, 0.7);
  pointer-events: none;
}

.side-col {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  min-width: 0;
}
.donut-panel {
  flex: 0 0 158px;
}
.donut-panel :deep(.panel-body) {
  padding: 0 14px 10px;
}
.donut-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 100%;
}
.donut-chart {
  position: relative;
  width: 118px;
  height: 118px;
  flex-shrink: 0;
}
.donut-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.donut-num {
  font-size: calc(22px * var(--site-type, 1));
  font-weight: 700;
  color: #f0f8ff;
  line-height: 1.1;
}
.donut-cap {
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
}
.donut-legend {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr;
  gap: 5px;
  min-width: 0;
}
.dl-row {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: calc(12px * var(--site-type, 1));
  color: var(--text-2);
}
.dl-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.dl-name {
  flex: 1;
}
.dl-val {
  color: #e6f2ff;
  font-weight: 600;
}

.alarm-panel {
  flex: 1;
}
.alarm-list {
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding-right: 2px;
}
.legend-dot {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.legend-dot i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}
.legend-dot i.crit {
  background: #f87171;
}
.legend-dot i.warn {
  background: #fbbf24;
}
.alarm-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 4px;
  border-bottom: 1px solid rgba(86, 150, 255, 0.07);
}
.alarm-item:last-child {
  border-bottom: none;
}
.alarm-item.handled {
  opacity: 0.55;
}
.a-level {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: calc(10.5px * var(--site-type, 1));
  flex-shrink: 0;
}
.a-level .bdot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}
.a-main {
  flex: 1;
  min-width: 0;
}
.a-msg {
  font-size: calc(12.5px * var(--site-type, 1));
  color: #dce9fb;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.a-meta {
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.a-done {
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  flex-shrink: 0;
  padding: 0 6px;
}

.chart-fill {
  height: 100%;
}
.run-list {
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding-right: 2px;
}
.run-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.run-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.run-name {
  font-size: calc(12.5px * var(--site-type, 1));
  color: #e6f2ff;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.run-pct {
  font-size: calc(12px * var(--site-type, 1));
  font-weight: 600;
}
.run-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}

@media (max-width: 768px) {
  .dash {
    gap: 12px;
  }
  .dash-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .dash-stats :deep(.stat-card) {
    padding: 10px 10px 9px;
    gap: 6px;
  }
  .dash-stats :deep(.stat-top) {
    gap: 7px;
  }
  .dash-stats :deep(.stat-icon) {
    width: 28px;
    height: 28px;
  }
  .dash-stats :deep(.stat-icon .icon) {
    width: 16px;
    height: 16px;
  }
  .dash-stats :deep(.stat-label) {
    font-size: 11.5px;
    white-space: normal;
    line-height: 1.25;
  }
  .dash-stats :deep(.stat-delta) {
    font-size: 10px;
  }
  .dash-stats :deep(.stat-value) {
    font-size: 21px;
  }
  .dash-stats :deep(.stat-unit) {
    font-size: 10.5px;
    margin-left: 2px;
  }
  .dash-stats :deep(.sparkline) {
    display: none;
  }
  .dash-stats :deep(.stat-sub) {
    font-size: 10px;
    white-space: normal;
    line-height: 1.4;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .dash-row-2,
  .dash-row-3 {
    grid-template-columns: minmax(0, 1fr);
    height: auto;
    gap: 12px;
  }
  .map-panel {
    height: 300px;
  }
  .map-panel :deep(.panel-body) {
    padding: 0 8px 8px;
  }
  .map-hint {
    right: 8px;
    bottom: 8px;
    font-size: 10px;
  }
  .side-col {
    gap: 12px;
  }
  .donut-panel {
    flex: none;
  }
  .donut-panel :deep(.panel-body) {
    padding: 0 12px 10px;
  }
  .donut-wrap {
    gap: 14px;
  }
  .donut-chart {
    width: 104px;
    height: 104px;
  }
  .donut-num {
    font-size: 20px;
  }
  .alarm-panel {
    flex: none;
    height: 292px;
  }
  .alarm-item {
    padding: 8px 2px;
  }
  .a-msg {
    font-size: 12px;
  }

  .dash-row-3 > .panel:first-child {
    height: 240px;
  }
  .dash-row-3 > .panel:last-child {
    height: 232px;
  }
  .dash-row-3 > .panel:last-child :deep(.panel-body) {
    overflow-y: auto;
  }
  .run-list {
    height: auto;
    overflow: visible;
  }
}
</style>
