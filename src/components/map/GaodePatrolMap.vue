<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useFleetStore } from '@/stores/fleet'
import { DRONE_STATUS } from '@/utils/labels'
import { DEMO_GEO, fmtLngLat, worldGeoBounds, worldToLngLat, type LngLat } from '@/utils/geo'

type Basemap = 'vector' | 'satellite'
type TileStatus = 'loading' | 'online' | 'offline'

interface MapLayers {
  routes: boolean
  fences: boolean
  nests: boolean
  drones: boolean
  labels: boolean
}

const props = withDefaults(
  defineProps<{
    selectedId?: string | null
    basemap?: Basemap
    followSelected?: boolean
    highlightRouteId?: string | null
    layers?: MapLayers
  }>(),
  {
    selectedId: null,
    basemap: 'vector',
    followSelected: false,
    highlightRouteId: null,
    layers: () => ({ routes: true, fences: true, nests: true, drones: true, labels: true }),
  },
)

const emit = defineEmits<{
  select: [id: string]
  status: [status: TileStatus]
  zoom: [zoom: number]
  interact: []
}>()

const fleet = useFleetStore()

/* ------------------------- Web Mercator 投影（高德瓦片） ------------------------- */
const TILE = 256
const MIN_ZOOM = 11.2
const MAX_ZOOM = 17.6
const FOCUS_ZOOM = 15.2

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function mercY(lat: number): number {
  const phi = (clamp(lat, -85, 85) * Math.PI) / 180
  return (1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2
}

function lngLatToWorldPx(lng: number, lat: number, zoom: number): { x: number; y: number } {
  const world = TILE * Math.pow(2, zoom)
  return {
    x: ((lng + 180) / 360) * world,
    y: mercY(lat) * world,
  }
}

function worldPxToLngLat(x: number, y: number, zoom: number): LngLat {
  const world = TILE * Math.pow(2, zoom)
  const lng = (x / world) * 360 - 180
  const n = Math.PI - (2 * Math.PI * y) / world
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
  return { lng, lat }
}

function clampCenter(ll: LngLat): LngLat {
  const b = worldGeoBounds()
  return {
    lng: clamp(ll.lng, b.minLng - 0.16, b.maxLng + 0.16),
    lat: clamp(ll.lat, b.minLat - 0.09, b.maxLat + 0.09),
  }
}

/* ------------------------- 视图与容器尺寸 ------------------------- */
const hostRef = ref<HTMLDivElement>()
const canvasRef = ref<HTMLCanvasElement>()
const size = reactive({ w: 0, h: 0 })
const view = reactive({ lng: DEMO_GEO.centerLng as number, lat: DEMO_GEO.centerLat as number, zoom: 13 })
const dragging = ref(false)
const hoverId = ref<string | null>(null)
const tileStatus = ref<TileStatus>('loading')

function fitWorldZoom(): number {
  const b = worldGeoBounds()
  const spanX0 = ((b.maxLng - b.minLng) / 360) * TILE
  const spanY0 = (mercY(b.minLat) - mercY(b.maxLat)) * TILE
  const zx = Math.log2(Math.max(1, size.w - 260) / spanX0)
  const zy = Math.log2(Math.max(1, size.h - 96) / spanY0)
  return clamp(Math.min(zx, zy), MIN_ZOOM, 15.4)
}

/* ------------------------- 瓦片加载与绘制 ------------------------- */
interface TileEntry {
  img: HTMLImageElement
  state: 'loading' | 'ok' | 'error'
}

const tiles = new Map<string, TileEntry>()
let ctx: CanvasRenderingContext2D | null = null
let rafId = 0
let okCount = 0
let errCount = 0
let offlineTimer: number | null = null
let usedKeys = new Set<string>()
let hasFit = false

function tileUrl(x: number, y: number, z: number, basemap: Basemap): string {
  const sub = 1 + ((x + y) % 4)
  if (basemap === 'satellite') {
    return `https://webst0${sub}.is.autonavi.com/appmaptile?style=6&x=${x}&y=${y}&z=${z}`
  }
  return `https://webrd0${sub}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x=${x}&y=${y}&z=${z}`
}

function clearOfflineTimer(): void {
  if (offlineTimer) {
    window.clearTimeout(offlineTimer)
    offlineTimer = null
  }
}

function loadTile(key: string, x: number, y: number, z: number, basemap: Basemap): TileEntry {
  const entry: TileEntry = { img: new Image(), state: 'loading' }
  entry.img.decoding = 'async'
  entry.img.referrerPolicy = 'no-referrer'
  entry.img.onload = () => {
    entry.state = 'ok'
    okCount += 1
    clearOfflineTimer()
    if (tileStatus.value !== 'online') tileStatus.value = 'online'
    scheduleDraw()
  }
  entry.img.onerror = () => {
    entry.state = 'error'
    errCount += 1
    if (okCount === 0 && errCount >= 5 && tileStatus.value === 'loading') {
      clearOfflineTimer()
      tileStatus.value = 'offline'
    }
    scheduleDraw()
  }
  entry.img.src = tileUrl(x, y, z, basemap)
  tiles.set(key, entry)
  return entry
}

function startProbe(): void {
  okCount = 0
  errCount = 0
  clearOfflineTimer()
  tileStatus.value = 'loading'
  offlineTimer = window.setTimeout(() => {
    if (okCount > 0 || tileStatus.value === 'offline') return
    let cachedOk = false
    for (const [key, entry] of tiles) {
      if (key.startsWith(`${props.basemap}:`) && entry.state === 'ok') {
        cachedOk = true
        break
      }
    }
    tileStatus.value = cachedOk ? 'online' : 'offline'
  }, 6000)
  scheduleDraw()
}

function retryTiles(): void {
  for (const [key, entry] of tiles) {
    if (entry.state !== 'ok') {
      entry.img.onload = null
      entry.img.onerror = null
      tiles.delete(key)
    }
  }
  startProbe()
}

function scheduleDraw(): void {
  if (rafId) return
  rafId = requestAnimationFrame(draw)
}

function drawOfflineBase(w: number, h: number): void {
  if (!ctx) return
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#0b1b30')
  g.addColorStop(0.55, '#081625')
  g.addColorStop(1, '#06111e')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = 'rgba(86, 150, 255, 0.09)'
  ctx.lineWidth = 1
  const step = 56
  ctx.beginPath()
  for (let x = Math.floor(0.5); x < w; x += step) {
    ctx.moveTo(x + 0.5, 0)
    ctx.lineTo(x + 0.5, h)
  }
  for (let y = 0; y < h; y += step) {
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(w, y + 0.5)
  }
  ctx.stroke()
}

function draw(): void {
  rafId = 0
  const canvas = canvasRef.value
  if (!canvas || !ctx) return
  const w = size.w
  const h = size.h
  if (w <= 0 || h <= 0) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const pw = Math.round(w * dpr)
  const ph = Math.round(h * dpr)
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw
    canvas.height = ph
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#08141f'
  ctx.fillRect(0, 0, w, h)

  if (tileStatus.value === 'offline') {
    drawOfflineBase(w, h)
    return
  }

  const tz = clamp(Math.round(view.zoom), 12, 18)
  const scale = Math.pow(2, view.zoom - tz)
  const center = lngLatToWorldPx(view.lng, view.lat, tz)
  const halfW = w / 2
  const halfH = h / 2
  const minTx = Math.floor((center.x - halfW / scale) / TILE)
  const maxTx = Math.floor((center.x + halfW / scale) / TILE)
  const minTy = Math.floor((center.y - halfH / scale) / TILE)
  const maxTy = Math.floor((center.y + halfH / scale) / TILE)
  const maxIndex = Math.pow(2, tz)
  const drawSize = TILE * scale
  usedKeys = new Set<string>()

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    if (ty < 0 || ty >= maxIndex) continue
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (tx < 0 || tx >= maxIndex) continue
      const key = `${props.basemap}:${tz}:${tx}:${ty}`
      usedKeys.add(key)
      let entry = tiles.get(key)
      if (!entry) entry = loadTile(key, tx, ty, tz, props.basemap)
      if (entry.state !== 'ok') continue
      const left = (tx * TILE - center.x) * scale + halfW
      const top = (ty * TILE - center.y) * scale + halfH
      if (entry.img.naturalWidth > 0) {
        if (tileStatus.value === 'loading') {
          clearOfflineTimer()
          tileStatus.value = 'online'
        }
        ctx.drawImage(entry.img, left, top, drawSize + 0.6, drawSize + 0.6)
      }
    }
  }

  if (tiles.size > 320) {
    for (const [key, entry] of tiles) {
      if (!usedKeys.has(key) && entry.state !== 'loading') tiles.delete(key)
    }
  }
}

/* ------------------------- 交互：拖拽 / 缩放 / 双击 ------------------------- */
function screenToLngLat(px: number, py: number): LngLat {
  const c = lngLatToWorldPx(view.lng, view.lat, view.zoom)
  return worldPxToLngLat(c.x + px - size.w / 2, c.y + py - size.h / 2, view.zoom)
}

function zoomAtPoint(px: number, py: number, delta: number): void {
  const anchor = screenToLngLat(px, py)
  const nz = clamp(view.zoom + delta, MIN_ZOOM, MAX_ZOOM)
  if (Math.abs(nz - view.zoom) < 0.0001) return
  const a = lngLatToWorldPx(anchor.lng, anchor.lat, nz)
  const nc = clampCenter(worldPxToLngLat(a.x - (px - size.w / 2), a.y - (py - size.h / 2), nz))
  view.zoom = nz
  view.lng = nc.lng
  view.lat = nc.lat
  scheduleDraw()
}

function zoomBy(delta: number): void {
  stopPan()
  zoomAtPoint(size.w / 2, size.h / 2, delta)
}

let dragState: { startX: number; startY: number; centerX: number; centerY: number } | null = null

function onPointerDown(e: PointerEvent): void {
  if (e.button !== 0 || !hostRef.value) return
  stopPan()
  emit('interact')
  hostRef.value.setPointerCapture(e.pointerId)
  const c = lngLatToWorldPx(view.lng, view.lat, view.zoom)
  dragState = { startX: e.clientX, startY: e.clientY, centerX: c.x, centerY: c.y }
  dragging.value = true
}

function onPointerMove(e: PointerEvent): void {
  if (!dragState) return
  const dx = e.clientX - dragState.startX
  const dy = e.clientY - dragState.startY
  const nc = clampCenter(worldPxToLngLat(dragState.centerX - dx, dragState.centerY - dy, view.zoom))
  view.lng = nc.lng
  view.lat = nc.lat
  scheduleDraw()
}

function onPointerUp(e: PointerEvent): void {
  if (dragState && hostRef.value?.hasPointerCapture(e.pointerId)) {
    hostRef.value.releasePointerCapture(e.pointerId)
  }
  dragState = null
  dragging.value = false
}

function onWheel(e: WheelEvent): void {
  if (!hostRef.value) return
  e.preventDefault()
  emit('interact')
  stopPan()
  const rect = hostRef.value.getBoundingClientRect()
  const delta = clamp(-e.deltaY * 0.0024, -0.9, 0.9)
  zoomAtPoint(e.clientX - rect.left, e.clientY - rect.top, delta)
}

function onDblClick(e: MouseEvent): void {
  if (!hostRef.value) return
  const rect = hostRef.value.getBoundingClientRect()
  stopPan()
  zoomAtPoint(e.clientX - rect.left, e.clientY - rect.top, 0.85)
}

/* ------------------------- 平滑定位 ------------------------- */
let panRaf = 0

function stopPan(): void {
  if (panRaf) {
    cancelAnimationFrame(panRaf)
    panRaf = 0
  }
}

/** 左侧定位面板遮挡宽度的一半，定位目标时让目标落在右侧可见区域的中心 */
function panelShiftX(): number {
  return size.w > 900 ? 122 : 0
}

function animateTo(target: LngLat, zoomTo?: number, duration = 520, offset?: { x: number; y: number }): void {
  stopPan()
  if (zoomTo !== undefined) view.zoom = clamp(zoomTo, MIN_ZOOM, MAX_ZOOM)
  let tc = target
  if (offset) {
    const p = lngLatToWorldPx(target.lng, target.lat, view.zoom)
    tc = worldPxToLngLat(p.x - offset.x, p.y - offset.y, view.zoom)
  }
  tc = clampCenter(tc)
  const from = { lng: view.lng, lat: view.lat }
  if (duration <= 0 || (Math.abs(from.lng - tc.lng) < 1e-7 && Math.abs(from.lat - tc.lat) < 1e-7)) {
    view.lng = tc.lng
    view.lat = tc.lat
    scheduleDraw()
    return
  }
  const t0 = performance.now()
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / duration)
    const e = 1 - Math.pow(1 - k, 3)
    view.lng = from.lng + (tc.lng - from.lng) * e
    view.lat = from.lat + (tc.lat - from.lat) * e
    scheduleDraw()
    panRaf = k < 1 ? requestAnimationFrame(step) : 0
  }
  panRaf = requestAnimationFrame(step)
}

function resetView(): void {
  stopPan()
  view.lng = DEMO_GEO.centerLng
  view.lat = DEMO_GEO.centerLat
  view.zoom = fitWorldZoom()
  scheduleDraw()
}

function focusOn(id: string, zoomTo = FOCUS_ZOOM): void {
  const d = fleet.drones.find((x) => x.id === id)
  if (!d) return
  animateTo(worldToLngLat(d.x, d.y), Math.max(view.zoom, zoomTo), 520, { x: panelShiftX(), y: 0 })
}

function focusWorld(x: number, y: number, zoomTo = FOCUS_ZOOM): void {
  animateTo(worldToLngLat(x, y), Math.max(view.zoom, zoomTo), 520, { x: panelShiftX(), y: 0 })
}

function focusRoute(points: [number, number][]): void {
  if (!points.length || size.w <= 0 || size.h <= 0) return
  const lls = points.map(([x, y]) => worldToLngLat(x, y))
  const minLng = Math.min(...lls.map((p) => p.lng))
  const maxLng = Math.max(...lls.map((p) => p.lng))
  const minLat = Math.min(...lls.map((p) => p.lat))
  const maxLat = Math.max(...lls.map((p) => p.lat))
  const spanX0 = ((maxLng - minLng) / 360) * TILE
  const spanY0 = Math.abs(mercY(maxLat) - mercY(minLat)) * TILE
  const zx = Math.log2(Math.max(1, size.w - 380) / Math.max(spanX0, 1e-6))
  const zy = Math.log2(Math.max(1, size.h - 200) / Math.max(spanY0, 1e-6))
  const zoom = clamp(Math.min(zx, zy, 15.4), 12.4, 15.4)
  const x0 = (lngLatToWorldPx(minLng, 0, 0).x + lngLatToWorldPx(maxLng, 0, 0).x) / 2
  const y0 = (lngLatToWorldPx(0, maxLat, 0).y + lngLatToWorldPx(0, minLat, 0).y) / 2
  animateTo(worldPxToLngLat(x0, y0, 0), zoom, 560, { x: panelShiftX(), y: 0 })
}

/* ------------------------- 叠加层投影 ------------------------- */
const activeId = computed(() => props.selectedId ?? fleet.selectedId)
const activeDrone = computed(() => fleet.drones.find((d) => d.id === activeId.value) ?? null)
const highlightId = computed(() => props.highlightRouteId ?? activeDrone.value?.routeId ?? null)
const hoverDrone = computed(() => fleet.drones.find((d) => d.id === hoverId.value) ?? null)

function projectLngLat(ll: LngLat): { x: number; y: number } {
  const p = lngLatToWorldPx(ll.lng, ll.lat, view.zoom)
  const c = lngLatToWorldPx(view.lng, view.lat, view.zoom)
  return { x: p.x - c.x + size.w / 2, y: p.y - c.y + size.h / 2 }
}

function projectWorld(x: number, y: number): { x: number; y: number } {
  return projectLngLat(worldToLngLat(x, y))
}

function toPoints(pts: { x: number; y: number }[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
}

const fenceViews = computed(() =>
  fleet.fences.map((f) => {
    const pts = f.points.map(([x, y]) => projectWorld(x, y))
    const n = pts.length || 1
    return {
      id: f.id,
      name: f.name,
      points: toPoints(pts),
      lx: pts.reduce((s, p) => s + p.x, 0) / n,
      ly: pts.reduce((s, p) => s + p.y, 0) / n,
    }
  }),
)

const routeViews = computed(() =>
  fleet.routes.map((r) => {
    const pts = r.points.map(([x, y]) => projectWorld(x, y))
    const n = pts.length || 1
    const label = r.closed
      ? { x: pts.reduce((s, p) => s + p.x, 0) / n, y: pts.reduce((s, p) => s + p.y, 0) / n }
      : pts[Math.floor(pts.length / 2)]
    return {
      id: r.id,
      name: r.name,
      color: r.color,
      closed: r.closed,
      points: toPoints(pts),
      lx: label.x,
      ly: label.y,
    }
  }),
)

const nestViews = computed(() =>
  fleet.nests.map((n) => {
    const p = projectWorld(n.x, n.y)
    return { id: n.id, name: n.name, x: p.x, y: p.y }
  }),
)

const droneViews = computed(() =>
  fleet.drones.map((d) => {
    const p = projectWorld(d.x, d.y)
    return {
      id: d.id,
      x: p.x,
      y: p.y,
      heading: d.heading,
      color: DRONE_STATUS[d.status].color,
      selected: d.id === activeId.value,
      offline: d.status === 'offline',
      label: d.id.slice(-2),
      name: d.name,
    }
  }),
)

const tip = computed(() => {
  const d = hoverDrone.value
  if (!d || !props.layers.drones) return null
  const p = projectWorld(d.x, d.y)
  return {
    left: `${Math.min(Math.max(p.x + 18, 8), Math.max(8, size.w - 244))}px`,
    top: `${Math.min(Math.max(p.y - 24, 8), Math.max(8, size.h - 118))}px`,
    drone: d,
  }
})

function onDroneClick(id: string): void {
  emit('select', id)
}

/* ------------------------- 生命周期与联动 ------------------------- */
function handleResize(): void {
  const host = hostRef.value
  if (!host) return
  const rect = host.getBoundingClientRect()
  size.w = Math.round(rect.width)
  size.h = Math.round(rect.height)
  if (!hasFit && size.w > 0 && size.h > 0) {
    hasFit = true
    resetView()
  }
  scheduleDraw()
}

watch(
  () => props.basemap,
  () => retryTiles(),
)

watch(tileStatus, (s) => emit('status', s))

watch(
  () => view.zoom,
  (z) => emit('zoom', z),
)

watch(
  () => {
    if (!props.followSelected) return null
    const d = activeDrone.value
    return d ? `${d.x.toFixed(2)}|${d.y.toFixed(2)}` : null
  },
  () => {
    if (!props.followSelected || dragging.value) return
    const d = activeDrone.value
    if (d) animateTo(worldToLngLat(d.x, d.y), undefined, 720, { x: panelShiftX(), y: 0 })
  },
)

let ro: ResizeObserver | null = null

onMounted(() => {
  ctx = canvasRef.value?.getContext('2d', { alpha: false }) ?? null
  handleResize()
  ro = new ResizeObserver(handleResize)
  if (hostRef.value) ro.observe(hostRef.value)
  startProbe()
})

onBeforeUnmount(() => {
  ro?.disconnect()
  stopPan()
  if (rafId) cancelAnimationFrame(rafId)
  clearOfflineTimer()
  for (const entry of tiles.values()) {
    entry.img.onload = null
    entry.img.onerror = null
  }
  tiles.clear()
})

defineExpose({ focusOn, focusWorld, focusRoute, resetView, zoomBy, retryTiles })
</script>

<template>
  <div
    ref="hostRef"
    class="geo-map"
    :class="{ dragging }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @wheel="onWheel"
    @dblclick="onDblClick"
  >
    <canvas ref="canvasRef" class="tile-canvas" :class="[basemap, { offline: tileStatus === 'offline' }]" />

    <svg class="overlay" :viewBox="`0 0 ${size.w} ${size.h}`" preserveAspectRatio="none">
      <defs>
        <pattern id="gp-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="9" height="9" fill="rgba(248,113,113,.08)" />
          <line x1="0" y1="0" x2="0" y2="9" stroke="rgba(248,113,113,.42)" stroke-width="1.5" />
        </pattern>
      </defs>

      <!-- 禁飞区 -->
      <g v-if="layers.fences">
        <g v-for="f in fenceViews" :key="f.id">
          <polygon
            :points="f.points"
            fill="url(#gp-hatch)"
            stroke="rgba(248,113,113,.72)"
            stroke-width="1.4"
            stroke-dasharray="7 5"
            stroke-linejoin="round"
          />
          <text v-if="layers.labels" :x="f.lx" :y="f.ly" text-anchor="middle" class="zone-label">
            {{ f.name }}
          </text>
        </g>
      </g>

      <!-- 巡检航线 -->
      <g v-if="layers.routes">
        <g
          v-for="r in routeViews"
          :key="r.id"
          class="route-path"
          :class="{ dim: !!highlightId && highlightId !== r.id, hot: highlightId === r.id }"
        >
          <polyline
            :points="r.points"
            fill="none"
            :stroke="r.color"
            stroke-width="6"
            stroke-opacity="0.16"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <polyline
            :points="r.points"
            fill="none"
            :stroke="r.color"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-opacity="0.9"
            :stroke-dasharray="r.closed ? '2 5' : undefined"
          />
          <polyline
            class="route-flow"
            :class="{ closed: r.closed }"
            :points="r.points"
            fill="none"
            :stroke="r.color"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <text v-if="layers.labels" :x="r.lx" :y="r.ly - 13" text-anchor="middle" class="route-label">
            {{ r.name }}
          </text>
        </g>
      </g>

      <!-- 自动机巢 -->
      <g v-if="layers.nests">
        <g v-for="n in nestViews" :key="n.id" :transform="`translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`" class="nest-marker">
          <circle r="13" class="nest-ring" />
          <path d="M0 -7l6 3.5v7L0 14l-6-7V-3.5L0 -7z" class="nest-body" />
          <path d="M-3 0.5h6M0 -2.5v6" class="nest-cross" />
          <text v-if="layers.labels" y="27" text-anchor="middle" class="nest-label">{{ n.name }}</text>
        </g>
      </g>

      <!-- 无人机 -->
      <g v-if="layers.drones">
        <g
          v-for="d in droneViews"
          :key="d.id"
          class="drone-marker"
          :class="{ selected: d.selected, offline: d.offline }"
          :transform="`translate(${d.x.toFixed(1)} ${d.y.toFixed(1)})`"
          @pointerdown.stop
          @click.stop="onDroneClick(d.id)"
          @dblclick.stop
          @pointerenter="hoverId = d.id"
          @pointerleave="hoverId = null"
        >
          <circle r="15" fill="transparent" />
          <template v-if="d.selected">
            <circle class="sel-ring" r="17" :stroke="d.color" />
            <circle class="sel-pulse" r="14" :stroke="d.color" />
          </template>
          <circle v-if="!d.offline" class="drone-halo" r="9" :fill="d.color" />
          <g :transform="`rotate(${d.heading.toFixed(1)})`">
            <path
              v-if="!d.offline"
              d="M0 -8 L5.6 6.2 L0 3.4 L-5.6 6.2 Z"
              :fill="d.color"
              :stroke="d.color"
              stroke-width="1"
            />
            <circle v-else r="4.6" fill="#2a3a52" stroke="#64748b" stroke-width="1.3" />
          </g>
          <circle v-if="!d.offline" r="1.5" fill="#04121f" />
          <text v-if="layers.labels" class="drone-tag" y="21">{{ d.label }}</text>
          <text v-if="d.selected && layers.labels" class="drone-name" y="34">{{ d.name }}</text>
        </g>
      </g>
    </svg>

    <div v-if="tip" class="hover-tip" :style="{ left: tip.left, top: tip.top }">
      <div class="ht-top">
        <i class="ht-dot" :style="{ background: DRONE_STATUS[tip.drone.status].color }" />
        {{ tip.drone.name }}
        <em>{{ tip.drone.id }}</em>
      </div>
      <div class="ht-sub">{{ DRONE_STATUS[tip.drone.status].label }} · {{ tip.drone.model }}</div>
      <div class="ht-sub">
        电量 {{ Math.round(tip.drone.battery) }}% · 高度 {{ Math.round(tip.drone.altitude) }} m · 速度
        {{ tip.drone.speed.toFixed(1) }} m/s
      </div>
      <div class="ht-coord mono">{{ fmtLngLat(worldToLngLat(tip.drone.x, tip.drone.y)) }}</div>
    </div>
  </div>
</template>

<style scoped>
.geo-map {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 480px;
  overflow: hidden;
  background: #08141f;
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.geo-map.dragging {
  cursor: grabbing;
}
.tile-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  filter: invert(0.92) hue-rotate(188deg) brightness(0.86) contrast(1.05) saturate(0.78);
  transition: filter calc(0.25s * var(--site-motion, 1)) ease;
}
.tile-canvas.satellite {
  filter: brightness(0.7) saturate(0.88) contrast(1.06);
}
.tile-canvas.offline {
  filter: none;
}
.overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.overlay text {
  font-family: var(--sans);
  paint-order: stroke;
  stroke: rgba(4, 12, 22, 0.84);
  stroke-width: 3px;
  stroke-linejoin: round;
}

.route-path {
  transition: opacity calc(0.2s * var(--site-motion, 1));
}
.route-path.dim {
  opacity: 0.26;
}
.route-flow {
  stroke-dasharray: 7 15;
  animation: gp-dash calc(1.5s * var(--site-motion, 1)) linear infinite;
}
.route-flow.closed {
  stroke-dasharray: 2 16;
  animation-duration: calc(1.9s * var(--site-motion, 1));
}
@keyframes gp-dash {
  to {
    stroke-dashoffset: -22;
  }
}
.route-label {
  font-size: calc(11px * var(--site-type, 1));
  font-weight: 600;
  fill: #dceeff;
  letter-spacing: 0.4px;
}
.zone-label {
  font-size: calc(11px * var(--site-type, 1));
  font-weight: 600;
  fill: #fca5a5;
  letter-spacing: 0.4px;
}

.nest-ring {
  fill: rgba(6, 30, 46, 0.78);
  stroke: rgba(34, 211, 238, 0.55);
  stroke-width: 1;
}
.nest-body {
  fill: #0e7490;
  stroke: #67e8f9;
  stroke-width: 1;
}
.nest-cross {
  fill: none;
  stroke: #cffafe;
  stroke-width: 1.2;
}
.nest-label {
  font-size: calc(10.5px * var(--site-type, 1));
  fill: #a5f3fc;
}

.drone-marker {
  cursor: pointer;
  pointer-events: auto;
  transition: opacity calc(0.15s * var(--site-motion, 1));
}
.drone-marker:hover {
  filter: brightness(1.25);
}
.drone-marker.offline {
  opacity: 0.62;
}
.drone-halo {
  opacity: 0.22;
}
.sel-ring {
  fill: none;
  stroke-width: 1.6;
  opacity: 0.9;
}
.sel-pulse {
  fill: none;
  stroke-width: 1.2;
  transform-box: fill-box;
  transform-origin: center;
  animation: gp-pulse calc(1.6s * var(--site-motion, 1)) ease-out infinite;
}
@keyframes gp-pulse {
  0% {
    transform: scale(0.8);
    opacity: 0.85;
  }
  100% {
    transform: scale(1.8);
    opacity: 0;
  }
}
.drone-tag {
  font-family: var(--mono);
  font-size: calc(9.5px * var(--site-type, 1));
  fill: #cfe4ff;
  text-anchor: middle;
}
.drone-name {
  font-size: calc(11.5px * var(--site-type, 1));
  font-weight: 600;
  fill: #f0f8ff;
  text-anchor: middle;
}

.hover-tip {
  position: absolute;
  z-index: 5;
  pointer-events: none;
  min-width: 200px;
  max-width: 236px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: rgba(6, 14, 27, 0.92);
  border: 1px solid rgba(86, 150, 255, 0.28);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(8px);
}
.ht-top {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: calc(12px * var(--site-type, 1));
  font-weight: 600;
  color: #eaf5ff;
  margin-bottom: 3px;
}
.ht-top em {
  margin-left: auto;
  font-style: normal;
  font-weight: 400;
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
  font-family: var(--mono);
}
.ht-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  box-shadow: 0 0 6px currentColor;
}
.ht-sub {
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-2);
  line-height: 1.55;
  white-space: nowrap;
}
.ht-coord {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--border);
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
}

@media (max-width: 768px) {
  .geo-map {
    min-height: 0;
  }
  .hover-tip {
    display: none;
  }
}
</style>
