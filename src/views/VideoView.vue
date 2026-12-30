<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import type { VideoFeed } from '@shared/types'
import { api } from '@/services/api'
import { useToastStore } from '@/stores/toast'
import Icon from '@/components/base/Icon.vue'
import SimVideoFeed from '@/components/SimVideoFeed.vue'

const toast = useToastStore()

const feeds = ref<VideoFeed[]>([])
const loading = ref(true)
const error = ref('')
const focusedId = ref<string | null>(null)
const landscapeId = ref<string | null>(null)
const isLandscapeViewport = ref(window.innerWidth > window.innerHeight)
const pausedMap = reactive<Record<string, boolean>>({})
let landscapeAuto = false
const touchDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0

type FeedInst = InstanceType<typeof SimVideoFeed>
const feedRefs = new Map<string, FeedInst>()

function setFeedRef(id: string, el: unknown): void {
  if (el) feedRefs.set(id, el as FeedInst)
  else feedRefs.delete(id)
}

let lsRefId: string | null = null
function setLandscapeRef(el: unknown): void {
  if (el) {
    lsRefId = landscapeId.value
    if (lsRefId) feedRefs.set(lsRefId, el as FeedInst)
  } else if (lsRefId) {
    feedRefs.delete(lsRefId)
    lsRefId = null
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    feeds.value = await api.getVideos()
    for (const f of feeds.value) {
      if (!(f.id in pausedMap)) pausedMap[f.id] = false
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : '视频列表加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', onViewportResize)
  window.addEventListener('orientationchange', onViewportResize)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', onViewportResize)
  window.removeEventListener('orientationchange', onViewportResize)
  document.body.classList.remove('ls-lock')
})

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    if (landscapeId.value) exitLandscape()
    else if (focusedId.value) focusedId.value = null
  } else if (landscapeId.value && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    switchLandscape(e.key === 'ArrowLeft' ? -1 : 1)
  }
}

const landscapeFeed = computed(() => feeds.value.find((f) => f.id === landscapeId.value) ?? null)

function enterLandscape(id: string, auto = false): void {
  if (!feeds.value.some((f) => f.id === id)) return
  landscapeId.value = id
  landscapeAuto = auto
  document.body.classList.add('ls-lock')
}

function exitLandscape(): void {
  landscapeId.value = null
  landscapeAuto = false
  document.body.classList.remove('ls-lock')
}

function toggleLandscape(id: string): void {
  if (landscapeId.value === id) exitLandscape()
  else enterLandscape(id)
}

const lsIndex = computed(() => feeds.value.findIndex((f) => f.id === landscapeId.value))

function switchLandscape(step: number): void {
  if (!feeds.value.length || lsIndex.value < 0) return
  const total = feeds.value.length
  const next = feeds.value[(lsIndex.value + step + total) % total]
  enterLandscape(next.id, landscapeAuto)
}

function onViewportResize(): void {
  const land = window.innerWidth > window.innerHeight
  if (land === isLandscapeViewport.value) return
  isLandscapeViewport.value = land
  if (!touchDevice) return
  if (land) {
    if (landscapeId.value) {
      landscapeAuto = true
      return
    }
    const id = focusedId.value ?? feeds.value[0]?.id
    if (id) enterLandscape(id, true)
  } else if (landscapeId.value && landscapeAuto) {
    exitLandscape()
  }
}

const focused = computed(() => feeds.value.find((f) => f.id === focusedId.value) ?? null)
const visibleFeeds = computed(() => (focused.value ? [focused.value] : feeds.value))

const protoStats = computed(() => {
  const flv = feeds.value.filter((f) => f.protocol === 'FLV').length
  return { flv, hls: feeds.value.length - flv }
})

const allPaused = computed(() => feeds.value.length > 0 && feeds.value.every((f) => pausedMap[f.id]))

function togglePause(id: string): void {
  pausedMap[id] = !pausedMap[id]
}

function toggleAllPaused(): void {
  const target = !allPaused.value
  for (const f of feeds.value) pausedMap[f.id] = target
  toast.push(target ? '已暂停全部视频流' : '已恢复全部视频流', 'info', 1800)
}

function toggleFocus(id: string): void {
  focusedId.value = focusedId.value === id ? null : id
}

function snapshot(feed: VideoFeed): void {
  const inst = feedRefs.get(feed.id)
  const dataUrl = inst?.capture()
  if (!dataUrl) {
    toast.push('截图失败，视频流尚未就绪', 'error')
    return
  }
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = `${feed.id}-${feed.device}-${Date.now()}.png`
  document.body.appendChild(a)
  a.click()
  a.remove()
  toast.push(`已保存 ${feed.id} 画面截图（PNG）`, 'success')
}
</script>

<template>
  <div class="video-page">
    <div class="video-top">
      <div class="v-info">
        <span class="v-chip live"><i />{{ feeds.length }} 路实时流</span>
        <span class="v-chip"><b class="flv mono">FLV</b> × {{ protoStats.flv }}</span>
        <span class="v-chip"><b class="hls mono">HLS</b> × {{ protoStats.hls }}</span>
        <span class="v-note">示教视频流由 Canvas 实时绘制模拟 · 演示截图 / 暂停 / 放大 / 目标检测叠加</span>
      </div>
      <div class="v-actions">
        <button v-if="focused" class="btn sm" @click="focusedId = null">
          <Icon name="layers" :size="13" />返回多画面
        </button>
        <button class="btn sm ghost" :disabled="!feeds.length" @click="toggleAllPaused">
          <Icon :name="allPaused ? 'play' : 'pause'" :size="13" />{{ allPaused ? '恢复全部' : '暂停全部' }}
        </button>
      </div>
    </div>

    <div v-if="loading" class="loading-block">
      <span class="spinner" />正在接入视频流网关…
    </div>

    <div v-else-if="error" class="empty video-empty">
      <Icon name="video" :size="28" />
      <div>{{ error }}</div>
      <button class="btn sm" @click="load"><Icon name="refresh" :size="12" />重新加载</button>
    </div>

    <div v-else-if="landscapeFeed" class="ls-stage" :class="{ rotated: !isLandscapeViewport }">
      <div class="ls-screen">
        <SimVideoFeed :ref="setLandscapeRef" :feed="landscapeFeed" :paused="!!pausedMap[landscapeFeed.id]" />
        <template v-if="feeds.length > 1">
          <button class="ls-nav ls-prev" aria-label="上一画面" @click="switchLandscape(-1)">
            <Icon name="chevron-right" :size="20" />
          </button>
          <button class="ls-nav ls-next" aria-label="下一画面" @click="switchLandscape(1)">
            <Icon name="chevron-right" :size="20" />
          </button>
        </template>
      </div>
      <div class="ls-bar">
        <div class="fb-left">
          <span class="fb-status" :class="{ off: pausedMap[landscapeFeed.id] }">
            <i />{{ pausedMap[landscapeFeed.id] ? '已暂停' : '直播中' }}
          </span>
          <span class="fb-name">{{ landscapeFeed.name }}</span>
          <span class="ls-count mono">{{ lsIndex + 1 }} / {{ feeds.length }}</span>
          <span class="fb-meta mono">{{ landscapeFeed.droneId ?? '固定点位' }} · {{ landscapeFeed.location }}</span>
        </div>
        <div class="fb-right">
          <button class="icon-btn" title="截图保存当前画面" @click="snapshot(landscapeFeed)">
            <Icon name="camera" :size="15" />
          </button>
          <button
            class="icon-btn"
            :title="pausedMap[landscapeFeed.id] ? '继续播放' : '暂停画面'"
            @click="togglePause(landscapeFeed.id)"
          >
            <Icon :name="pausedMap[landscapeFeed.id] ? 'play' : 'pause'" :size="15" />
          </button>
          <button class="ls-exit" aria-label="退出横屏" @click="exitLandscape">
            <Icon name="landscape" :size="14" />退出横屏
          </button>
        </div>
      </div>
    </div>

    <div v-else class="feed-grid" :class="{ single: !!focused }">
      <div v-for="f in visibleFeeds" :key="f.id" class="feed-card" :class="{ focused: f.id === focusedId }">
        <div class="screen">
          <SimVideoFeed :ref="(el) => setFeedRef(f.id, el)" :feed="f" :paused="!!pausedMap[f.id]" />
        </div>
        <div class="feed-bar">
          <div class="fb-left">
            <span class="fb-status" :class="{ off: pausedMap[f.id] }"><i />{{ pausedMap[f.id] ? '已暂停' : '直播中' }}</span>
            <span class="fb-name">{{ f.name }}</span>
            <span class="fb-meta mono">{{ f.droneId ?? '固定点位' }} · {{ f.location }}</span>
          </div>
          <div class="fb-right">
            <button class="icon-btn" title="截图保存当前画面" @click="snapshot(f)">
              <Icon name="camera" :size="15" />
            </button>
            <button class="icon-btn" :title="pausedMap[f.id] ? '继续播放' : '暂停画面'" @click="togglePause(f.id)">
              <Icon :name="pausedMap[f.id] ? 'play' : 'pause'" :size="15" />
            </button>
            <button class="icon-btn" :title="focusedId === f.id ? '退出放大（Esc）' : '放大观看'" @click="toggleFocus(f.id)">
              <Icon :name="focusedId === f.id ? 'close' : 'maximize'" :size="15" />
            </button>
            <button class="icon-btn" aria-label="横屏观看" title="横屏观看" @click="toggleLandscape(f.id)">
              <Icon name="landscape" :size="15" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.video-page {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 600px;
}
.video-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  min-height: 30px;
}
.v-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.v-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border-radius: calc(var(--site-radius) * 0.5833);
  border: 1px solid var(--border);
  background: rgba(8, 16, 30, 0.6);
  font-size: calc(11.5px * var(--site-type, 1));
  color: var(--text-2);
  white-space: nowrap;
}
.v-chip.live {
  color: #a7f3d0;
  border-color: rgba(52, 211, 153, 0.3);
}
.v-chip.live i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--green);
  box-shadow: 0 0 6px var(--green);
  animation: blink calc(1.6s * var(--site-motion, 1)) infinite;
}
.v-chip .flv {
  color: #67e8f9;
  font-weight: 600;
}
.v-chip .hls {
  color: #fde68a;
  font-weight: 600;
}
.v-note {
  font-size: calc(11.5px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.v-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.video-empty {
  flex: 1;
  gap: 10px;
}

.feed-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.feed-grid.single {
  display: flex;
  align-items: center;
  justify-content: center;
}
.feed-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: linear-gradient(180deg, rgba(15, 28, 48, 0.9), rgba(9, 18, 33, 0.86));
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.22);
  overflow: hidden;
  transition: border-color calc(0.2s * var(--site-motion, 1)), box-shadow calc(0.2s * var(--site-motion, 1));
}
.feed-card:hover {
  border-color: var(--border-strong);
}
.feed-card.focused {
  width: 100%;
  max-width: calc((100vh - 186px) * 16 / 9);
  border-color: rgba(34, 211, 238, 0.35);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.5);
}
.screen {
  flex: 1;
  min-height: 0;
  margin: 8px 8px 0;
  border-radius: var(--radius);
  overflow: hidden;
  background: #050b14;
  position: relative;
}
.feed-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 8px 4px 12px;
  height: 40px;
  flex-shrink: 0;
}
.fb-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.fb-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: calc(10.5px * var(--site-type, 1));
  color: #a7f3d0;
  flex-shrink: 0;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.1);
  border: 1px solid rgba(52, 211, 153, 0.28);
}
.fb-status i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}
.fb-status.off {
  color: #fde68a;
  background: rgba(251, 191, 36, 0.1);
  border-color: rgba(251, 191, 36, 0.3);
}
.fb-name {
  font-size: calc(13px * var(--site-type, 1));
  font-weight: 600;
  color: #e6f2ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fb-meta {
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fb-right {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

/* 横屏观看全屏层 */
.ls-stage {
  position: fixed;
  inset: 0;
  z-index: 1400;
  display: flex;
  flex-direction: column;
  background: #03070e;
  overscroll-behavior: contain;
}
.ls-stage.rotated {
  inset: auto;
  top: 50%;
  left: 50%;
  width: 100dvh;
  height: 100vw;
  transform: translate(-50%, -50%) rotate(90deg);
  transform-origin: center center;
}
.ls-screen {
  flex: 1;
  min-height: 0;
  position: relative;
  background: #050b14;
  overflow: hidden;
}
.ls-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  height: 46px;
  flex-shrink: 0;
  padding: 0 calc(8px + env(safe-area-inset-right)) 0 calc(12px + env(safe-area-inset-left));
  background: rgba(5, 11, 20, 0.92);
  border-top: 1px solid var(--border);
}
.ls-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(34, 211, 238, 0.35);
  background: rgba(5, 11, 20, 0.62);
  color: #d5f6ff;
  backdrop-filter: blur(6px);
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
}
.ls-nav:hover,
.ls-nav:active {
  background: rgba(34, 211, 238, 0.18);
  border-color: rgba(34, 211, 238, 0.6);
}
.ls-prev {
  left: 12px;
}
.ls-prev .icon {
  transform: rotate(180deg);
}
.ls-next {
  right: 12px;
}
.ls-count {
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(34, 211, 238, 0.1);
  border: 1px solid rgba(34, 211, 238, 0.28);
  color: #a5f3fc;
  font-size: calc(11px * var(--site-type, 1));
  white-space: nowrap;
}
.ls-exit {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 10px;
  margin-left: 4px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(34, 211, 238, 0.35);
  background: rgba(34, 211, 238, 0.1);
  color: #a5f3fc;
  font-size: calc(12px * var(--site-type, 1));
  white-space: nowrap;
  cursor: pointer;
}

@media (max-width: 768px) {
  .video-page {
    height: auto;
    min-height: 0;
    gap: 10px;
  }
  .video-top {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }
  .v-info {
    gap: 6px;
  }
  .v-note {
    display: none;
  }
  .v-chip {
    height: 26px;
    font-size: 11px;
    padding: 0 8px;
  }
  .v-actions {
    width: 100%;
  }
  .v-actions .btn.sm {
    flex: 1;
    height: 34px;
  }
  .feed-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .feed-grid.single {
    align-items: stretch;
  }
  .feed-card {
    flex: none;
  }
  .feed-card.focused {
    max-width: none;
  }
  .screen {
    flex: none;
    aspect-ratio: 16 / 9;
    margin: 6px 6px 0;
  }
  .feed-bar {
    height: 44px;
    padding: 4px 6px 4px 10px;
  }
  .fb-left {
    gap: 6px;
  }
  .fb-name {
    font-size: 12.5px;
  }
  .fb-meta {
    display: none;
  }
  .feed-bar .icon-btn {
    width: 32px;
    height: 32px;
  }
  .ls-bar {
    height: 42px;
  }
  .ls-bar .fb-meta {
    display: inline;
  }
  .ls-bar .icon-btn {
    width: 32px;
    height: 32px;
  }
}
</style>
