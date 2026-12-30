<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { AnalyticsPayload, AnalyticsRange } from '@shared/types'
import { api } from '@/services/api'
import { ALARM_LEVEL } from '@/utils/labels'
import { tooltipStyle, axisLabel, splitLine, C } from '@/utils/palette'
import type { EChartsOption } from '@/utils/echarts'
import Panel from '@/components/base/Panel.vue'
import EChart from '@/components/base/EChart.vue'
import Sparkline from '@/components/base/Sparkline.vue'
import Icon from '@/components/base/Icon.vue'

const RANGES: { key: AnalyticsRange; label: string }[] = [
  { key: 'day', label: '今日' },
  { key: 'week', label: '近 7 日' },
  { key: 'month', label: '近 30 日' },
]

const range = ref<AnalyticsRange>('week')
const data = ref<AnalyticsPayload | null>(null)
const loading = ref(false)
const error = ref('')
let reqSeq = 0

async function load(): Promise<void> {
  const seq = ++reqSeq
  loading.value = true
  error.value = ''
  try {
    const res = await api.getAnalytics(range.value)
    if (seq === reqSeq) data.value = res
  } catch (err) {
    if (seq === reqSeq) error.value = err instanceof Error ? err.message : '数据加载失败'
  } finally {
    if (seq === reqSeq) loading.value = false
  }
}

onMounted(() => void load())
watch(range, () => void load())

/* ------------------------- KPI 概览 ------------------------- */
const trend = computed(() => data.value?.trend ?? [])
const totalKm = computed(() => trend.value.reduce((s, p) => s + p.km, 0))
const totalFlights = computed(() => trend.value.reduce((s, p) => s + p.flights, 0))
const totalDefects = computed(() => trend.value.reduce((s, p) => s + p.defects, 0))
const avgKm = computed(() => (trend.value.length ? totalKm.value / trend.value.length : 0))

function kmText(v: number): string {
  return v >= 1000 ? v.toFixed(0) : v.toFixed(1)
}

const rangeLabel = computed(() => RANGES.find((r) => r.key === range.value)?.label ?? '')
const rangeSub = computed(() => {
  if (range.value === 'day') return '今日 · 按小时聚合'
  if (range.value === 'week') return '近 7 天 · 按日聚合'
  return '近 30 天 · 5 天聚合'
})
const avgLabel = computed(() => (range.value === 'day' ? '时均里程' : range.value === 'week' ? '日均里程' : '段均里程'))

const kpiCards = computed(() => [
  { label: '区间巡检里程', value: kmText(totalKm.value), unit: 'km', icon: 'activity', color: '#22d3ee', spark: trend.value.map((p) => p.km) },
  { label: '飞行架次', value: `${totalFlights.value}`, unit: '架次', icon: 'drone', color: '#818cf8', spark: trend.value.map((p) => p.flights) },
  { label: '识别缺陷', value: `${totalDefects.value}`, unit: '处', icon: 'alert', color: '#fbbf24', spark: trend.value.map((p) => p.defects) },
  { label: avgLabel.value, value: kmText(avgKm.value), unit: 'km', icon: 'chart', color: '#34d399', spark: [] as number[] },
])

/* ------------------------- 图表配置 ------------------------- */
const trendOption = computed<EChartsOption>(() => ({
  tooltip: {
    ...tooltipStyle,
    trigger: 'axis',
    axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(86,150,255,.05)' } },
  },
  legend: {
    right: 4,
    top: 0,
    itemWidth: 10,
    itemHeight: 4,
    icon: 'roundRect',
    textStyle: { color: '#9db2ce', fontSize: 11 },
  },
  grid: { left: 4, right: 4, top: 34, bottom: 2, containLabel: true },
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
      barMaxWidth: 22,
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
            { offset: 1, color: 'rgba(34,211,238,.16)' },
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
            { offset: 0, color: 'rgba(251,191,36,.16)' },
            { offset: 1, color: 'rgba(251,191,36,0)' },
          ],
        },
      },
    },
  ],
}))

const defectOption = computed<EChartsOption>(() => {
  const list = data.value?.defectTypes ?? []
  const total = list.reduce((s, d) => s + d.value, 0)
  return {
    tooltip: { ...tooltipStyle, trigger: 'item', formatter: '{b}：{c} 处（{d}%）' },
    title: {
      text: `${total}`,
      subtext: '缺陷总数',
      left: '30%',
      top: '38%',
      textAlign: 'center',
      textStyle: { color: '#f0f8ff', fontSize: 22, fontWeight: 700, fontFamily: 'monospace' },
      subtextStyle: { color: '#5f7694', fontSize: 10.5 },
      itemGap: 2,
    },
    legend: {
      orient: 'vertical',
      right: 6,
      top: 'middle',
      icon: 'circle',
      itemWidth: 7,
      itemHeight: 7,
      itemGap: 9,
      formatter: (name: string) => {
        const it = list.find((d) => d.name === name)
        return `{n|${name}}{v|${it?.value ?? 0}}`
      },
      textStyle: {
        rich: {
          n: { color: '#9db2ce', fontSize: 11.5, width: 76 },
          v: { color: '#e6f2ff', fontSize: 11.5, fontWeight: 600, fontFamily: 'monospace', align: 'right', width: 22 },
        },
      },
    },
    color: ['#22d3ee', '#4c8dff', '#818cf8', '#34d399', '#fbbf24', '#fb923c', '#f472b6', '#a78bfa'],
    series: [
      {
        name: '缺陷类型',
        type: 'pie',
        radius: ['54%', '78%'],
        center: ['30%', '52%'],
        padAngle: 2,
        itemStyle: { borderRadius: 4, borderColor: 'rgba(10,19,34,.9)', borderWidth: 1 },
        label: { show: false },
        labelLine: { show: false },
        data: list,
      },
    ],
  }
})

const radarOption = computed<EChartsOption>(() => {
  const list = data.value?.radar ?? []
  return {
    tooltip: { ...tooltipStyle, trigger: 'item' },
    radar: {
      center: ['50%', '54%'],
      radius: '64%',
      indicator: list.map((r) => ({ name: r.name, max: 100 })),
      axisName: { color: '#9db2ce', fontSize: 11 },
      splitNumber: 4,
      splitLine: { lineStyle: { color: 'rgba(86,150,255,.15)' } },
      splitArea: { areaStyle: { color: ['rgba(10,25,45,.25)', 'rgba(13,35,60,.3)'] } },
      axisLine: { lineStyle: { color: 'rgba(86,150,255,.18)' } },
    },
    series: [
      {
        name: '多源感知能力',
        type: 'radar',
        symbol: 'circle',
        symbolSize: 4,
        data: [
          {
            value: list.map((r) => r.value),
            name: '识别准确率',
            lineStyle: { color: C.cyan, width: 2 },
            itemStyle: { color: C.cyan },
            areaStyle: { color: 'rgba(34,211,238,.22)' },
          },
        ],
      },
    ],
  }
})

const heatmapOption = computed<EChartsOption>(() => {
  const hm = data.value?.heatmap
  if (!hm) return {}
  return {
    tooltip: {
      ...tooltipStyle,
      position: 'top',
      formatter: (p: { value: [number, number, number] }) => {
        const [xi, yi, v] = p.value
        return `${hm.regions[yi]} · ${hm.days[xi]}<br/>风险指数：<b style="color:#67e8f9">${v}</b>`
      },
    },
    grid: { left: 6, right: 6, top: 6, bottom: 46, containLabel: true },
    xAxis: {
      type: 'category',
      data: hm.days,
      splitArea: { show: true, areaStyle: { color: ['rgba(10,25,45,.2)', 'rgba(13,35,60,.2)'] } },
      axisLine: { lineStyle: { color: 'rgba(86,150,255,.18)' } },
      axisTick: { show: false },
      axisLabel,
    },
    yAxis: {
      type: 'category',
      data: hm.regions,
      inverse: true,
      splitArea: { show: true, areaStyle: { color: ['rgba(10,25,45,.2)', 'rgba(13,35,60,.2)'] } },
      axisLine: { lineStyle: { color: 'rgba(86,150,255,.18)' } },
      axisTick: { show: false },
      axisLabel,
    },
    visualMap: {
      min: 0,
      max: 10,
      orient: 'horizontal',
      left: 'center',
      bottom: 2,
      itemWidth: 10,
      itemHeight: 100,
      calculable: false,
      textStyle: { color: '#7e94b3', fontSize: 10 },
      inRange: { color: ['#0f2a4a', '#155e75', '#22d3ee', '#fbbf24', '#f87171'] },
    },
    series: [
      {
        name: '风险指数',
        type: 'heatmap',
        data: hm.data,
        label: { show: true, color: 'rgba(240,248,255,.85)', fontSize: 10.5, fontFamily: 'monospace' },
        itemStyle: { borderColor: 'rgba(8,17,31,.9)', borderWidth: 2, borderRadius: 4 },
        emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(34,211,238,.5)' } },
      },
    ],
  }
})

/* ------------------------- 大数据量渲染性能测试 ------------------------- */
const POINT_OPTIONS = [10000, 50000, 100000]
const pointCount = ref(50000)
const renderMs = ref<number | null>(null)
const scatterRef = ref<InstanceType<typeof EChart>>()
const emptyOption: EChartsOption = {}
let scatterRaf = 0

function pointLabel(n: number): string {
  return n >= 10000 ? `${n / 10000} 万点` : `${n} 点`
}

function mulberry32(a: number): () => number {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function genPoints(n: number): [number, number][] {
  const rand = mulberry32(20261229 + n)
  const centers: [number, number, number][] = [
    [-52, 38, 12],
    [38, 46, 14],
    [-34, -38, 11],
    [48, -30, 13],
    [4, 4, 16],
    [-68, -12, 8],
    [70, 14, 9],
    [10, -66, 10],
  ]
  const pts: [number, number][] = new Array(n)
  for (let i = 0; i < n; i++) {
    if (i % 10 === 9) {
      pts[i] = [rand() * 200 - 100, rand() * 200 - 100]
    } else {
      const c = centers[i % centers.length]
      // 近似高斯分布（两次均匀分布相加）
      const g1 = (rand() + rand() - 1) * c[2] * 1.9
      const g2 = (rand() + rand() - 1) * c[2] * 1.9
      pts[i] = [c[0] + g1, c[1] + g2]
    }
  }
  return pts
}

function runScatter(): void {
  const inst = scatterRef.value?.getInstance()
  if (!inst) return
  const n = pointCount.value
  const data = genPoints(n)
  renderMs.value = null
  const opt: EChartsOption = {
    animation: false,
    grid: { left: 0, right: 0, top: 0, bottom: 0 },
    xAxis: { type: 'value', show: false, min: -100, max: 100 },
    yAxis: { type: 'value', show: false, min: -100, max: 100 },
    series: [
      {
        type: 'scatter',
        data,
        symbolSize: 1.6,
        large: true,
        largeThreshold: 2000,
        progressive: 0,
        animation: false,
        silent: true,
        itemStyle: { color: '#22d3ee', opacity: 0.55 },
      },
    ],
  }
  const t0 = performance.now()
  inst.setOption(opt, { notMerge: true })
  const zr = inst.getZr() as unknown as { flush?: () => void }
  zr.flush?.()
  const cost = performance.now() - t0
  cancelAnimationFrame(scatterRaf)
  scatterRaf = requestAnimationFrame(() => {
    renderMs.value = cost
  })
}

watch(pointCount, () => {
  void nextTick(() => runScatter())
})

onMounted(() => {
  void nextTick(() => runScatter())
})
onBeforeUnmount(() => cancelAnimationFrame(scatterRaf))

function statusClass(status: string): string {
  if (status === '已处置') return 'done'
  if (status === '已派单' || status === '处理中') return 'doing'
  return 'todo'
}
</script>

<template>
  <div class="analytics">
    <div class="ana-top">
      <div class="ana-kpis">
        <div v-for="c in kpiCards" :key="c.label" class="ana-kpi">
          <div class="ak-icon" :style="{ color: c.color, background: `${c.color}1a` }">
            <Icon :name="c.icon" :size="16" />
          </div>
          <div class="ak-main">
            <div class="ak-label">{{ c.label }}</div>
            <div class="ak-value mono">{{ c.value }}<span>{{ c.unit }}</span></div>
          </div>
          <Sparkline v-if="c.spark.length" :data="c.spark" :color="c.color" :width="70" :height="26" />
        </div>
      </div>
      <div class="seg ana-seg">
        <button
          v-for="r in RANGES"
          :key="r.key"
          class="seg-btn"
          :class="{ active: range === r.key }"
          @click="range = r.key"
        >
          {{ r.label }}
        </button>
      </div>
    </div>

    <div v-if="error && !data" class="loading-block ana-error">
      <Icon name="alert" :size="18" />{{ error }}
      <button class="btn sm" @click="load"><Icon name="refresh" :size="12" />重试</button>
    </div>

    <template v-else>
      <div class="ana-row ana-row-2">
        <Panel title="巡检趋势分析" :sub="rangeSub">
          <template #action>
            <span v-if="loading" class="upd"><span class="spinner" style="width: 12px; height: 12px" />更新中</span>
            <span v-else>{{ rangeLabel }} · 里程 / 架次</span>
          </template>
          <div class="chart-fill">
            <EChart v-if="data" :option="trendOption" height="100%" />
            <div v-else class="loading-block"><span class="spinner" />加载中…</div>
          </div>
        </Panel>
        <Panel title="缺陷类型分布" sub="AI 多源识别结果">
          <div class="chart-fill">
            <EChart v-if="data" :option="defectOption" height="100%" />
            <div v-else class="loading-block"><span class="spinner" />加载中…</div>
          </div>
        </Panel>
      </div>

      <div class="ana-row ana-row-3">
        <Panel title="多源感知能力" sub="识别准确率 %">
          <div class="chart-fill">
            <EChart v-if="data" :option="radarOption" height="100%" />
            <div v-else class="loading-block"><span class="spinner" />加载中…</div>
          </div>
        </Panel>
        <Panel title="区域风险热力" sub="区域 × 星期">
          <div class="chart-fill">
            <EChart v-if="data" :option="heatmapOption" height="100%" />
            <div v-else class="loading-block"><span class="spinner" />加载中…</div>
          </div>
        </Panel>
        <Panel title="风险隐患清单" :sub="`${data?.risks.length ?? 0} 项待跟踪`">
          <div class="risk-list">
            <div v-for="(r, i) in data?.risks ?? []" :key="i" class="risk-item">
              <span
                class="badge risk-badge"
                :style="{
                  color: ALARM_LEVEL[r.level].color,
                  background: `${ALARM_LEVEL[r.level].color}1a`,
                  borderColor: `${ALARM_LEVEL[r.level].color}33`,
                }"
              >
                <i class="bdot" />{{ ALARM_LEVEL[r.level].label }}
              </span>
              <div class="risk-main">
                <div class="risk-title">{{ r.risk }}</div>
                <div class="risk-meta">{{ r.area }} · {{ r.foundAt }}</div>
              </div>
              <span class="risk-status" :class="statusClass(r.status)">{{ r.status }}</span>
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="大数据量渲染性能" sub="Canvas 直绘 · large 模式 · 关闭动画">
        <template #action>
          <span v-if="renderMs !== null" class="perf-badge">
            <i />{{ pointLabel(pointCount) }} · 耗时 {{ renderMs.toFixed(0) }} ms
          </span>
          <div class="seg">
            <button
              v-for="n in POINT_OPTIONS"
              :key="n"
              class="seg-btn"
              :class="{ active: pointCount === n }"
              @click="pointCount = n"
            >
              {{ pointLabel(n) }}
            </button>
          </div>
        </template>
        <div class="perf-wrap">
          <div class="scatter-box">
            <EChart ref="scatterRef" :option="emptyOption" height="100%" />
          </div>
          <div class="perf-side">
            <div class="perf-title">海量点位渲染演示</div>
            <p class="perf-desc">
              在浏览器内实时生成 <b class="mono">{{ pointCount.toLocaleString() }}</b> 个坐标点并交由
              ECharts Canvas 渲染，模拟无人机激光点云 / 多光谱巡检结果等海量数据上屏场景。
            </p>
            <ul class="perf-list">
              <li><b>large 模式</b>：关闭逐点状态管理，批量绘制</li>
              <li><b>关闭动画</b>：避免大数据量下的插值开销</li>
              <li><b>去交互</b>：静默渲染，仅保留必要事件</li>
              <li><b>耗时实测</b>：<span class="perf-num mono">{{ renderMs !== null ? `${renderMs.toFixed(0)} ms` : '测量中…' }}</span></li>
            </ul>
            <div class="perf-tip">提示：点击右上角切换 1 万 / 5 万 / 10 万点，观察渲染耗时变化。</div>
          </div>
        </div>
      </Panel>
    </template>
  </div>
</template>

<style scoped>
.analytics {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.ana-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}
.ana-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  flex: 1;
  min-width: 0;
}
.ana-kpi {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: linear-gradient(180deg, rgba(15, 28, 48, 0.9), rgba(9, 18, 33, 0.86));
  min-width: 0;
}
.ak-icon {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.ak-main {
  flex: 1;
  min-width: 0;
}
.ak-label {
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
}
.ak-value {
  font-size: calc(18px * var(--site-type, 1));
  font-weight: 700;
  color: #f0f8ff;
  line-height: 1.25;
  white-space: nowrap;
}
.ak-value span {
  font-size: calc(10.5px * var(--site-type, 1));
  font-weight: 400;
  color: var(--text-3);
  margin-left: 4px;
}
.ana-seg {
  flex-shrink: 0;
}

.ana-error {
  height: 240px;
  gap: 10px;
  color: var(--text-2);
}

.ana-row {
  display: grid;
  gap: 14px;
}
.ana-row-2 {
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  height: 286px;
}
.ana-row-3 {
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.2fr) minmax(0, 1.05fr);
  height: 300px;
}
.chart-fill {
  height: 100%;
}
.upd {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--cyan);
}

.risk-list {
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 2px;
}
.risk-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 6px;
  border-radius: var(--radius-sm);
  border-bottom: 1px solid rgba(86, 150, 255, 0.07);
}
.risk-item:last-child {
  border-bottom: none;
}
.risk-item:hover {
  background: rgba(86, 150, 255, 0.05);
}
.risk-badge {
  flex-shrink: 0;
}
.risk-main {
  flex: 1;
  min-width: 0;
}
.risk-title {
  font-size: calc(12.5px * var(--site-type, 1));
  color: #e6f2ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.risk-meta {
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.risk-status {
  font-size: calc(11px * var(--site-type, 1));
  padding: 2px 7px;
  border-radius: 999px;
  flex-shrink: 0;
  white-space: nowrap;
}
.risk-status.todo {
  color: #fca5a5;
  background: rgba(248, 113, 113, 0.1);
}
.risk-status.doing {
  color: #fde68a;
  background: rgba(251, 191, 36, 0.1);
}
.risk-status.done {
  color: #a7f3d0;
  background: rgba(52, 211, 153, 0.1);
}

/* 性能测试 */
.perf-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(34, 211, 238, 0.1);
  border: 1px solid rgba(34, 211, 238, 0.3);
  color: #a5f3fc;
  font-size: calc(11.5px * var(--site-type, 1));
  font-family: var(--mono);
  white-space: nowrap;
}
.perf-badge i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cyan);
  box-shadow: 0 0 6px var(--cyan);
}
.perf-wrap {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: 16px;
  height: 236px;
}
.scatter-box {
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background:
    radial-gradient(circle at 30% 35%, rgba(34, 211, 238, 0.08), transparent 55%),
    radial-gradient(circle at 72% 68%, rgba(76, 141, 255, 0.08), transparent 55%),
    #071322;
  overflow: hidden;
  height: 100%;
}
.perf-side {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  min-width: 0;
  padding-right: 4px;
}
.perf-title {
  font-size: calc(14px * var(--site-type, 1));
  font-weight: 600;
  color: #e8f3ff;
}
.perf-desc {
  font-size: calc(12.5px * var(--site-type, 1));
  line-height: 1.7;
  color: var(--text-2);
  margin: 0;
}
.perf-desc b {
  color: #67e8f9;
  font-weight: 600;
}
.perf-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: calc(12px * var(--site-type, 1));
  color: var(--text-2);
}
.perf-list li::marker {
  color: var(--cyan);
}
.perf-list b {
  color: #dcecff;
  font-weight: 600;
}
.perf-num {
  color: var(--cyan);
  font-weight: 600;
}
.perf-tip {
  font-size: calc(11.5px * var(--site-type, 1));
  color: var(--text-3);
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  background: rgba(8, 17, 31, 0.6);
  border: 1px dashed rgba(86, 150, 255, 0.2);
}

@media (max-width: 768px) {
  .analytics {
    gap: 12px;
  }
  .ana-top {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .ana-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .ana-kpi {
    padding: 9px 10px;
    gap: 8px;
  }
  .ana-kpi :deep(.sparkline) {
    display: none;
  }
  .ak-icon {
    width: 28px;
    height: 28px;
  }
  .ak-label {
    font-size: 10.5px;
  }
  .ak-value {
    font-size: 16px;
  }
  .ana-seg {
    align-self: flex-start;
  }
  .ana-row-2,
  .ana-row-3 {
    grid-template-columns: minmax(0, 1fr);
    height: auto;
    gap: 12px;
  }
  .ana-row-2 > .panel {
    height: 268px;
  }
  .ana-row-3 > .panel {
    height: 268px;
  }
  .ana-row-3 > .panel:nth-child(2) {
    height: 292px;
  }
  .ana-row-3 > .panel:last-child {
    height: 252px;
  }
  .risk-item {
    padding: 8px 4px;
  }
  .perf-wrap {
    grid-template-columns: minmax(0, 1fr);
    height: auto;
    gap: 12px;
  }
  .scatter-box {
    height: 220px;
  }
  .perf-side {
    padding-right: 0;
  }
}
</style>
