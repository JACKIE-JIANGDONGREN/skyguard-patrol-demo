<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useFleetStore } from '@/stores/fleet'
import { DRONE_STATUS, DRONE_STATUS_ORDER } from '@/utils/labels'
import type { Drone } from '@shared/types'
import Icon from '@/components/base/Icon.vue'

const props = withDefaults(
  defineProps<{
    compact?: boolean
    interactive?: boolean
    selectedId?: string | null
    showLabels?: boolean
  }>(),
  { compact: false, interactive: true, selectedId: null, showLabels: true },
)

const emit = defineEmits<{ select: [id: string] }>()

const fleet = useFleetStore()
const svgRef = ref<SVGSVGElement>()
const hoverId = ref<string | null>(null)
const dragging = ref(false)

const WORLD_W = 1000
const WORLD_H = 620
const H_RATIO = WORLD_H / WORLD_W
const MIN_W = 240

const vb = reactive({ x: 0, y: 0, w: WORLD_W, h: WORLD_H })

const activeId = computed(() => props.selectedId ?? fleet.selectedId)
const activeDrone = computed(() => fleet.drones.find((d) => d.id === activeId.value) ?? null)
const highlightRouteId = computed(() => activeDrone.value?.routeId ?? null)
const hoverDrone = computed(() => fleet.drones.find((d) => d.id === hoverId.value) ?? null)
/** 缩放时保持无人机标记在屏幕上的尺寸基本恒定 */
const markerScale = computed(() => Math.max(0.4, vb.w / 1000))

const legendItems = DRONE_STATUS_ORDER.map((key) => ({ key, ...DRONE_STATUS[key] }))

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function toPoints(points: [number, number][]): string {
  return points.map((p) => `${p[0]},${p[1]}`).join(' ')
}

function colorOf(d: Drone): string {
  return DRONE_STATUS[d.status].color
}

function onDroneClick(d: Drone): void {
  emit('select', d.id)
}

/* ------------------------- 视图缩放 / 平移 ------------------------- */

function clientToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
  const svg = svgRef.value
  if (!svg) return null
  const pt = svg.createSVGPoint()
  pt.x = clientX
  pt.y = clientY
  const ctm = svg.getScreenCTM()
  if (!ctm) return null
  const p = pt.matrixTransform(ctm.inverse())
  return { x: p.x, y: p.y }
}

function zoomAt(factor: number, cx: number, cy: number): void {
  if (props.compact) return
  const nw = clamp(vb.w * factor, MIN_W, WORLD_W)
  const nh = nw * H_RATIO
  const rx = (cx - vb.x) / vb.w
  const ry = (cy - vb.y) / vb.h
  vb.w = nw
  vb.h = nh
  vb.x = clamp(cx - rx * nw, 0, WORLD_W - nw)
  vb.y = clamp(cy - ry * nh, 0, WORLD_H - nh)
}

function zoomBy(factor: number): void {
  zoomAt(factor, vb.x + vb.w / 2, vb.y + vb.h / 2)
}

function resetView(): void {
  vb.x = 0
  vb.y = 0
  vb.w = WORLD_W
  vb.h = WORLD_H
}

function focusOn(id: string, targetW = 420): void {
  const d = fleet.drones.find((x) => x.id === id)
  if (!d) return
  const nw = clamp(Math.min(vb.w, targetW), MIN_W, WORLD_W)
  const nh = nw * H_RATIO
  vb.w = nw
  vb.h = nh
  vb.x = clamp(d.x - nw / 2, 0, WORLD_W - nw)
  vb.y = clamp(d.y - nh / 2, 0, WORLD_H - nh)
}

defineExpose({ focusOn, resetView })

function onWheel(e: WheelEvent): void {
  if (!props.interactive) return
  const p = clientToWorld(e.clientX, e.clientY)
  if (!p) return
  zoomAt(e.deltaY > 0 ? 1.14 : 0.88, p.x, p.y)
}

interface DragState {
  startX: number
  startY: number
  vbX: number
  vbY: number
}

let drag: DragState | null = null

function onPointerDown(e: PointerEvent): void {
  if (!props.interactive || !props.interactive) return
  if (e.button !== 0) return
  const svg = svgRef.value
  if (!svg) return
  svg.setPointerCapture(e.pointerId)
  drag = { startX: e.clientX, startY: e.clientY, vbX: vb.x, vbY: vb.y }
  dragging.value = true
}

function onPointerMove(e: PointerEvent): void {
  if (!drag || !svgRef.value) return
  const rect = svgRef.value.getBoundingClientRect()
  const scale = rect.width > 0 ? rect.width / vb.w : 1
  const scaleY = rect.height > 0 ? rect.height / vb.h : 1
  const sx = Math.max(scale, scaleY)
  const dx = (e.clientX - drag.startX) / sx
  const dy = (e.clientY - drag.startY) / sx
  vb.x = clamp(drag.vbX - dx, 0, WORLD_W - vb.w)
  vb.y = clamp(drag.vbY - dy, 0, WORLD_H - vb.h)
}

function onPointerUp(e: PointerEvent): void {
  if (drag && svgRef.value?.hasPointerCapture(e.pointerId)) {
    svgRef.value.releasePointerCapture(e.pointerId)
  }
  drag = null
  dragging.value = false
}

function onDblClick(e: MouseEvent): void {
  if (!props.interactive) return
  const p = clientToWorld(e.clientX, e.clientY)
  if (p) zoomAt(0.7, p.x, p.y)
}
</script>

<template>
  <div class="airspace-map" :class="{ compact, interactive, dragging }">
    <svg
      ref="svgRef"
      class="map-svg"
      :viewBox="`${vb.x} ${vb.y} ${vb.w} ${vb.h}`"
      preserveAspectRatio="xMidYMid slice"
      @wheel.prevent="onWheel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @dblclick="onDblClick"
    >
      <defs>
        <radialGradient id="map-bg" cx="50%" cy="42%" r="78%">
          <stop offset="0%" stop-color="#0e2038" />
          <stop offset="60%" stop-color="#0a1729" />
          <stop offset="100%" stop-color="#071120" />
        </radialGradient>
        <linearGradient id="map-water" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0f4c72" stop-opacity="0.9" />
          <stop offset="100%" stop-color="#0b3350" stop-opacity="0.9" />
        </linearGradient>
        <pattern id="map-grid" width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M50 0H0V50" fill="none" stroke="rgba(96,165,250,.055)" />
        </pattern>
        <pattern id="map-grid-lg" width="200" height="200" patternUnits="userSpaceOnUse">
          <path d="M200 0H0V200" fill="none" stroke="rgba(96,165,250,.09)" />
        </pattern>
        <pattern id="map-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="9" height="9" fill="rgba(248,113,113,.06)" />
          <line x1="0" y1="0" x2="0" y2="9" stroke="rgba(248,113,113,.3)" stroke-width="1.5" />
        </pattern>
      </defs>

      <!-- 底图 -->
      <rect x="0" y="0" width="1000" height="620" fill="url(#map-bg)" />
      <rect x="0" y="0" width="1000" height="620" fill="url(#map-grid)" />
      <rect x="0" y="0" width="1000" height="620" fill="url(#map-grid-lg)" />

      <!-- 山体 / 绿地 -->
      <g class="terrain">
        <path d="M18 92 Q 60 30 140 38 Q 196 66 172 128 Q 110 156 54 142 Q 18 128 18 92 Z" />
        <path d="M320 520 Q 370 478 440 498 Q 480 540 446 588 Q 386 610 336 584 Q 306 556 320 520 Z" />
        <path d="M885 250 Q 940 220 982 262 Q 990 310 950 336 Q 900 332 878 296 Q 870 270 885 250 Z" />
        <path d="M706 330 Q 752 306 790 334 Q 792 368 750 384 Q 710 376 696 354 Z" />
      </g>

      <!-- 水系 -->
      <g class="water">
        <path
          class="river"
          d="M 420 52 C 468 128 432 198 470 250 C 506 298 544 332 584 372 C 604 394 618 420 630 446"
        />
        <path
          class="river-core"
          d="M 420 52 C 468 128 432 198 470 250 C 506 298 544 332 584 372 C 604 394 618 420 630 446"
        />
        <path
          class="lake"
          d="M 585 470 C 590 420 660 392 720 400 C 790 408 828 445 815 490 C 800 535 730 552 660 542 C 610 534 580 510 585 470 Z"
        />
        <path class="lake-ripple" d="M 618 468 C 650 450 700 452 736 468" />
        <path class="lake-ripple" d="M 636 496 C 672 480 720 484 760 500" />
      </g>

      <!-- 道路 -->
      <g class="roads">
        <path d="M 0 356 C 180 340 330 372 470 368 C 640 362 800 328 1000 348" />
        <path d="M 520 0 C 505 120 540 220 520 320 C 510 420 470 520 482 620" />
        <path class="road-center" d="M 0 356 C 180 340 330 372 470 368 C 640 362 800 328 1000 348" />
        <path class="road-center" d="M 520 0 C 505 120 540 220 520 320 C 510 420 470 520 482 620" />
      </g>

      <!-- 高新园区建筑群 -->
      <g class="blocks">
        <rect x="222" y="236" width="44" height="28" rx="3" />
        <rect x="274" y="228" width="38" height="44" rx="3" />
        <rect x="322" y="238" width="46" height="26" rx="3" />
        <rect x="224" y="280" width="34" height="40" rx="3" />
        <rect x="270" y="288" width="52" height="30" rx="3" />
        <rect x="332" y="276" width="34" height="44" rx="3" />
        <rect x="302" y="326" width="40" height="20" rx="3" />
      </g>

      <!-- 化工园区储罐 / 厂房 -->
      <g class="blocks chem">
        <circle cx="112" cy="468" r="13" />
        <circle cx="150" cy="460" r="17" />
        <circle cx="192" cy="476" r="12" />
        <rect x="92" y="498" width="58" height="26" rx="3" />
        <rect x="164" y="496" width="70" height="30" rx="3" />
        <circle cx="140" cy="538" r="10" />
        <circle cx="182" cy="540" r="8" />
      </g>

      <!-- 北区变电站 -->
      <g class="blocks sub">
        <rect x="350" y="128" width="34" height="22" rx="2" />
        <path d="M358 128v-8M370 128v-8M374 150v8M360 117h20" />
        <circle cx="360" cy="117" r="2.5" />
        <circle cx="370" cy="117" r="2.5" />
      </g>

      <!-- 机场跑道（净空区内部） -->
      <g class="runway" transform="rotate(-14 755 142)">
        <rect x="684" y="135" width="142" height="14" rx="4" />
        <path d="M696 142h118" stroke-dasharray="9 7" />
        <path d="M702 135v14M808 135v14" />
      </g>

      <!-- 区域标注 -->
      <g class="map-labels">
        <text x="66" y="54">北区 · 输电走廊</text>
        <text x="224" y="222">高新园区</text>
        <text x="86" y="414">化工园区</text>
        <text x="668" y="478" class="water-label">东 湖</text>
        <text x="896" y="530">东湖湿地</text>
        <text x="540" y="296" class="river-label" transform="rotate(40 540 296)">东湖干渠</text>
      </g>

      <!-- 禁飞区 -->
      <g v-for="f in fleet.fences" :key="f.id" class="fence">
        <polygon
          :points="toPoints(f.points)"
          fill="url(#map-hatch)"
          stroke="rgba(248,113,113,.65)"
          stroke-width="1.4"
          stroke-dasharray="7 5"
        />
        <text x="755" y="211" text-anchor="middle" class="fence-label">禁飞区 · 机场净空</text>
      </g>

      <!-- 巡检航线 -->
      <g class="routes">
        <template v-for="r in fleet.routes" :key="r.id">
          <polyline
            :points="toPoints(r.points)"
            fill="none"
            :stroke="r.color"
            class="route-glow"
            :class="{ hot: highlightRouteId === r.id, dim: !!highlightRouteId && highlightRouteId !== r.id }"
          />
          <polyline
            :points="toPoints(r.points)"
            fill="none"
            :stroke="r.color"
            class="route-line"
            :class="{ hot: highlightRouteId === r.id, dim: !!highlightRouteId && highlightRouteId !== r.id }"
          />
        </template>
      </g>

      <!-- 自动机巢 -->
      <g v-for="n in fleet.nests" :key="n.id" :transform="`translate(${n.x} ${n.y})`" class="nest">
        <circle r="12" class="nest-outer" />
        <path d="M0 -7l6 3.5v7L0 14l-6-3.5v-7L0 -7z" class="nest-hex" />
        <path d="M-3 0.5h6M0 -2.5v6" class="nest-cross" />
        <text v-if="!compact" y="27" text-anchor="middle" class="nest-label">{{ n.name }}</text>
      </g>

      <!-- 无人机 -->
      <g class="drones">
        <g
          v-for="d in fleet.drones"
          :key="d.id"
          class="drone-pos"
          :class="{ selected: d.id === activeId, offline: d.status === 'offline' }"
          :style="{ transform: `translate(${d.x}px, ${d.y}px) scale(${markerScale})` }"
          @pointerdown.stop
          @click.stop="onDroneClick(d)"
          @pointerenter="hoverId = d.id"
          @pointerleave="hoverId = null"
        >
          <template v-if="d.id === activeId">
            <circle class="sel-ring" r="16" :stroke="colorOf(d)" />
            <circle class="sel-pulse" r="13" :stroke="colorOf(d)" />
          </template>
          <circle v-if="d.status !== 'offline'" class="drone-halo" r="9.5" :fill="colorOf(d)" />
          <g :transform="`rotate(${d.heading})`">
            <path
              v-if="d.status !== 'offline'"
              class="drone-body"
              d="M0 -8 L5.6 6.2 L0 3.4 L-5.6 6.2 Z"
              :fill="colorOf(d)"
              :stroke="colorOf(d)"
            />
            <circle v-else r="4.6" fill="#2a3a52" stroke="#64748b" stroke-width="1.3" />
          </g>
          <circle v-if="d.status !== 'offline'" r="1.5" fill="#04121f" />
          <text
            v-if="showLabels && !compact"
            class="drone-tag"
            y="21"
          >
            {{ d.id.slice(-2) }}
          </text>
          <text v-if="d.id === activeId && !compact" class="drone-name" y="34">{{ d.name }}</text>
        </g>
      </g>

      <!-- 悬停提示 -->
      <g
        v-if="hoverDrone && !compact && interactive"
        class="map-tip"
        :transform="`translate(${Math.min(hoverDrone.x + 16, 850)} ${Math.max(hoverDrone.y - 20, 40)})`"
      >
        <rect x="-4" y="-15" width="158" height="38" rx="6" />
        <text x="4" y="0" class="tip-name">{{ hoverDrone.name }} · {{ hoverDrone.model }}</text>
        <text x="4" y="14" class="tip-sub">
          {{ DRONE_STATUS[hoverDrone.status].label }} · 电量 {{ Math.round(hoverDrone.battery) }}% · 高度
          {{ hoverDrone.altitude }}m
        </text>
      </g>
    </svg>

    <!-- 覆盖层：图例 / 工具栏 / 罗盘 / 比例尺 -->
    <div v-if="!compact" class="map-legend">
      <span v-for="s in legendItems" :key="s.key" class="lg-item">
        <i :style="{ background: s.color }" />{{ s.label }}
      </span>
      <span class="lg-sep" />
      <span class="lg-item"><i class="dash" />巡检航线</span>
      <span class="lg-item"><i class="danger" />禁飞区</span>
    </div>

    <div v-if="interactive" class="map-tools">
      <button class="map-tool-btn" title="放大" @click="zoomBy(0.8)"><Icon name="zoom-in" :size="16" /></button>
      <button class="map-tool-btn" title="缩小" @click="zoomBy(1.25)"><Icon name="zoom-out" :size="16" /></button>
      <button class="map-tool-btn" title="复位视图" @click="resetView"><Icon name="locate" :size="16" /></button>
    </div>

    <div v-if="!compact" class="map-compass">
      <svg viewBox="0 0 44 48" width="44" height="48">
        <circle cx="22" cy="25" r="18" fill="rgba(6,14,26,.72)" stroke="rgba(86,150,255,.25)" />
        <path d="M22 11l4.2 13-4.2-2.6L17.8 24 22 11z" fill="#22d3ee" />
        <path d="M22 39l-4.2-13 4.2 2.6 4.2-2.6L22 39z" fill="#3b5578" />
        <text x="22" y="8.5" text-anchor="middle" class="compass-n">N</text>
      </svg>
    </div>

    <div v-if="!compact" class="map-scale">
      <div class="scale-bar" :style="{ width: `${Math.min(52, (100 / vb.w) * 90)}%` }" />
      <span>2 km</span>
    </div>
  </div>
</template>

<style scoped>
.airspace-map {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 180px;
  border-radius: var(--radius);
  overflow: hidden;
  background: #071120;
}
.map-svg {
  width: 100%;
  height: 100%;
  display: block;
  user-select: none;
  touch-action: none;
}
.airspace-map.interactive .map-svg {
  cursor: grab;
}
.airspace-map.interactive.dragging .map-svg {
  cursor: grabbing;
}

/* 底图装饰 */
.terrain path {
  fill: rgba(52, 211, 153, 0.045);
  stroke: rgba(52, 211, 153, 0.13);
  stroke-width: 1;
}
.river {
  fill: none;
  stroke: url(#map-water);
  stroke-width: 17;
  stroke-linecap: round;
  opacity: 0.82;
}
.river-core {
  fill: none;
  stroke: rgba(125, 211, 252, 0.28);
  stroke-width: 2;
  stroke-dasharray: 10 14;
  opacity: 0.7;
}
.lake {
  fill: url(#map-water);
  stroke: rgba(56, 189, 248, 0.35);
  stroke-width: 1.2;
}
.lake-ripple {
  fill: none;
  stroke: rgba(125, 211, 252, 0.25);
  stroke-width: 1.2;
  stroke-linecap: round;
}
.roads path {
  fill: none;
  stroke: rgba(148, 178, 220, 0.11);
  stroke-width: 7;
  stroke-linecap: round;
}
.roads .road-center {
  stroke: rgba(190, 215, 245, 0.24);
  stroke-width: 1;
  stroke-dasharray: 10 12;
}
.blocks rect,
.blocks circle {
  fill: rgba(76, 141, 255, 0.1);
  stroke: rgba(108, 165, 255, 0.24);
  stroke-width: 1;
}
.blocks.chem rect,
.blocks.chem circle {
  fill: rgba(245, 158, 11, 0.09);
  stroke: rgba(251, 191, 36, 0.24);
}
.blocks.sub path {
  stroke: rgba(34, 211, 238, 0.42);
  stroke-width: 1.2;
  fill: none;
}
.runway rect {
  fill: rgba(148, 178, 220, 0.16);
  stroke: rgba(190, 215, 245, 0.35);
  stroke-width: 1;
}
.runway path {
  stroke: rgba(220, 235, 255, 0.38);
  stroke-width: 1.2;
  fill: none;
}
.map-labels text {
  font-size: calc(11px * var(--site-type, 1));
  fill: rgba(148, 170, 200, 0.55);
  letter-spacing: 2px;
  font-weight: 500;
  pointer-events: none;
}
.map-labels .water-label {
  fill: rgba(125, 211, 252, 0.55);
  font-size: calc(15px * var(--site-type, 1));
  letter-spacing: 6px;
  font-weight: 600;
}
.map-labels .river-label {
  font-size: calc(9px * var(--site-type, 1));
  fill: rgba(125, 211, 252, 0.42);
  letter-spacing: 3px;
}
.fence-label {
  font-size: calc(10px * var(--site-type, 1));
  fill: rgba(252, 165, 165, 0.85);
  letter-spacing: 1px;
  pointer-events: none;
}

/* 航线 */
.route-glow {
  stroke-width: 6;
  opacity: 0.12;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: opacity calc(0.25s * var(--site-motion, 1));
  pointer-events: none;
}
.route-line {
  stroke-width: 1.6;
  opacity: 0.72;
  stroke-dasharray: 7 6;
  stroke-linecap: round;
  stroke-linejoin: round;
  animation: route-dash calc(2.6s * var(--site-motion, 1)) linear infinite;
  transition: opacity calc(0.25s * var(--site-motion, 1));
  pointer-events: none;
}
.route-line.hot {
  opacity: 1;
  stroke-width: 2.4;
}
.route-glow.hot {
  opacity: 0.34;
}
.route-line.dim,
.route-glow.dim {
  opacity: 0.14;
}
@keyframes route-dash {
  to {
    stroke-dashoffset: -52;
  }
}

/* 机巢 */
.nest-outer {
  fill: rgba(8, 20, 36, 0.82);
  stroke: rgba(34, 211, 238, 0.5);
  stroke-width: 1.2;
  stroke-dasharray: 3 3;
}
.nest-hex {
  fill: rgba(34, 211, 238, 0.12);
  stroke: rgba(34, 211, 238, 0.75);
  stroke-width: 1.2;
}
.nest-cross {
  stroke: #7dd3fc;
  stroke-width: 1.4;
  fill: none;
}
.nest-label {
  font-size: calc(8.5px * var(--site-type, 1));
  fill: rgba(125, 211, 252, 0.7);
  letter-spacing: 1px;
  pointer-events: none;
}

/* 无人机标记 */
.drone-pos {
  transition: transform calc(0.95s * var(--site-motion, 1)) linear;
  cursor: pointer;
}
.drone-halo {
  opacity: 0.16;
}
.drone-body {
  stroke-width: 1;
  transition: filter calc(0.15s * var(--site-motion, 1));
}
.drone-pos:hover .drone-body {
  filter: drop-shadow(0 0 4px rgba(125, 211, 252, 0.9));
}
.drone-tag {
  font-size: calc(8px * var(--site-type, 1));
  fill: rgba(180, 205, 235, 0.78);
  text-anchor: middle;
  font-family: var(--mono);
  pointer-events: none;
}
.drone-name {
  font-size: calc(9px * var(--site-type, 1));
  fill: #f0f9ff;
  text-anchor: middle;
  font-weight: 600;
  pointer-events: none;
  paint-order: stroke;
  stroke: rgba(4, 12, 24, 0.85);
  stroke-width: 2.5px;
}
.sel-ring {
  fill: none;
  stroke-width: 1.5;
  stroke-dasharray: 4 3;
  opacity: 0.85;
  transform-origin: 0 0;
  animation: ring-spin calc(6s * var(--site-motion, 1)) linear infinite;
  pointer-events: none;
}
@keyframes ring-spin {
  to {
    transform: rotate(360deg);
  }
}
.sel-pulse {
  fill: none;
  stroke-width: 1.4;
  animation: map-pulse calc(1.8s * var(--site-motion, 1)) ease-out infinite;
  transform-origin: 0 0;
  pointer-events: none;
}
@keyframes map-pulse {
  0% {
    transform: scale(0.5);
    opacity: 0.95;
  }
  100% {
    transform: scale(1.9);
    opacity: 0;
  }
}

/* 悬停提示 */
.map-tip {
  pointer-events: none;
}
.map-tip rect {
  fill: rgba(8, 18, 34, 0.95);
  stroke: rgba(86, 150, 255, 0.4);
  stroke-width: 0.8;
}
.tip-name {
  font-size: calc(9.5px * var(--site-type, 1));
  fill: #e8f2ff;
  font-weight: 600;
}
.tip-sub {
  font-size: calc(7.6px * var(--site-type, 1));
  fill: #9db2ce;
}

/* 覆盖层 */
.map-legend {
  position: absolute;
  left: 12px;
  top: 10px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  max-width: 72%;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  background: rgba(6, 14, 26, 0.74);
  border: 1px solid var(--border);
  backdrop-filter: blur(6px);
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-2);
  pointer-events: none;
}
.lg-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.lg-item i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  display: inline-block;
}
.lg-item i.dash {
  width: 14px;
  height: 0;
  border-top: 2px dashed #22d3ee;
  border-radius: 0;
  background: none !important;
}
.lg-item i.danger {
  width: 10px;
  height: 8px;
  border-radius: 2px;
  border: 1px dashed #f87171;
  background: rgba(248, 113, 113, 0.15) !important;
}
.lg-sep {
  width: 1px;
  height: 12px;
  background: var(--border);
}
.map-tools {
  position: absolute;
  right: 10px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.map-tool-btn {
  width: 30px;
  height: 30px;
  border-radius: calc(var(--site-radius) * 0.5833);
  border: 1px solid var(--border);
  background: rgba(6, 14, 26, 0.82);
  color: var(--text-2);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
}
.map-tool-btn:hover {
  color: var(--cyan);
  border-color: rgba(34, 211, 238, 0.45);
}
.map-compass {
  position: absolute;
  right: 12px;
  top: 8px;
  pointer-events: none;
  opacity: 0.92;
}
.compass-n {
  font-size: calc(7px * var(--site-type, 1));
  fill: #a5f3fc;
  font-weight: 700;
  letter-spacing: 0.5px;
}
.map-scale {
  position: absolute;
  left: 14px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
  font-family: var(--mono);
  pointer-events: none;
}
.scale-bar {
  height: 4px;
  border-left: 1px solid var(--text-3);
  border-right: 1px solid var(--text-3);
  border-bottom: 1px solid var(--text-3);
  min-width: 24px;
  transition: width calc(0.2s * var(--site-motion, 1));
}

@media (max-width: 768px) {
  .map-legend {
    left: 8px;
    top: 8px;
    max-width: calc(100% - 60px);
    padding: 5px 8px;
    font-size: 10px;
    gap: 4px 8px;
  }
  .map-tools {
    right: 8px;
    bottom: 8px;
    gap: 5px;
  }
  .map-tool-btn {
    width: 36px;
    height: 36px;
  }
  .map-compass {
    right: 8px;
    top: 8px;
  }
  .map-scale {
    left: 10px;
    bottom: 10px;
  }
}
</style>
