<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFleetStore } from '@/stores/fleet'
import { useNow } from '@/composables/useNow'
import { fmtClock, fmtFullDate } from '@/utils/format'
import Icon from '@/components/base/Icon.vue'

const route = useRoute()
const router = useRouter()
const fleet = useFleetStore()
const now = useNow(1000)
const drawerOpen = ref(false)

onMounted(() => {
  fleet.init()
})

watch(
  () => route.path,
  () => {
    drawerOpen.value = false
  },
)

interface NavItem {
  to: string
  label: string
  icon: string
  badge?: 'tasks'
  chip?: string
}

const navMain: NavItem[] = [
  { to: '/dashboard', label: '运营总览', icon: 'dashboard' },
  { to: '/monitor', label: '实时监控', icon: 'radar' },
  { to: '/airspace', label: '3D 空域', icon: 'cube' },
  { to: '/map-patrol', label: '地图巡检', icon: 'map' },
]

const navBiz: NavItem[] = [
  { to: '/tasks', label: '巡检任务', icon: 'tasks', badge: 'tasks' },
  { to: '/video', label: '视频监控', icon: 'video' },
  { to: '/analytics', label: '数据分析', icon: 'chart' },
]

const navAi: NavItem[] = [{ to: '/assistant', label: 'AI 智能助手', icon: 'sparkles', chip: 'AI' }]

const title = computed(() => String(route.meta.title ?? ''))
const sub = computed(() => String(route.meta.sub ?? ''))
const connText = computed(() => {
  if (fleet.conn === 'online') return '遥测在线'
  if (fleet.conn === 'connecting') return '正在连接…'
  return '连接中断 · 重连中'
})

function goAlarms() {
  router.push('/dashboard')
}
</script>

<template>
  <div class="app-shell" :class="{ 'drawer-open': drawerOpen }">
    <div class="sidebar-mask" @click="drawerOpen = false" />
    <aside class="sidebar">
      <div class="brand">
        <svg class="brand-logo" viewBox="0 0 40 40" fill="none">
          <defs>
            <linearGradient id="lg-brand" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#22d3ee" />
              <stop offset="1" stop-color="#4c8dff" />
            </linearGradient>
          </defs>
          <path
            d="M20 3l14.7 8.5v17L20 37 5.3 28.5v-17L20 3z"
            stroke="url(#lg-brand)"
            stroke-width="2"
            fill="rgba(34,211,238,0.06)"
          />
          <circle cx="20" cy="20" r="9.5" stroke="rgba(34,211,238,0.4)" stroke-width="1.2" stroke-dasharray="3 4" />
          <path d="M20 11l4.2 9.4-4.2-2.2-4.2 2.2L20 11z" fill="url(#lg-brand)" />
          <circle cx="20" cy="20" r="1.8" fill="#e0faff" />
        </svg>
        <div>
          <div class="brand-name">SkyGuard</div>
          <div class="brand-sub">低空智巡平台</div>
        </div>
        <button class="sidebar-close icon-btn" aria-label="关闭导航" @click="drawerOpen = false">
          <Icon name="close" :size="16" />
        </button>
      </div>

      <nav class="nav">
        <div class="nav-group-label">态势感知</div>
        <RouterLink
          v-for="item in navMain"
          :key="item.to"
          :to="item.to"
          class="nav-item"
          :class="{ active: route.path === item.to }"
        >
          <Icon :name="item.icon" :size="17" />
          <span class="nav-label">{{ item.label }}</span>
        </RouterLink>

        <div class="nav-group-label">业务中心</div>
        <RouterLink
          v-for="item in navBiz"
          :key="item.to"
          :to="item.to"
          class="nav-item"
          :class="{ active: route.path === item.to }"
        >
          <Icon :name="item.icon" :size="17" />
          <span class="nav-label">{{ item.label }}</span>
          <span v-if="item.badge === 'tasks' && fleet.activeTasks > 0" class="nav-badge">{{ fleet.activeTasks }}</span>
        </RouterLink>

        <div class="nav-group-label">智能应用</div>
        <RouterLink
          v-for="item in navAi"
          :key="item.to"
          :to="item.to"
          class="nav-item"
          :class="{ active: route.path === item.to }"
        >
          <Icon :name="item.icon" :size="17" />
          <span class="nav-label">{{ item.label }}</span>
          <span v-if="item.chip" class="nav-chip">{{ item.chip }}</span>
        </RouterLink>
      </nav>

      <div class="sidebar-foot">
        <div class="sys-card">
          <div class="sys-row">
            <span class="k">遥测链路</span>
            <span class="v" :style="{ color: fleet.conn === 'online' ? '#34d399' : fleet.conn === 'connecting' ? '#fbbf24' : '#f87171' }">
              {{ fleet.conn === 'online' ? 'WS 已连接' : fleet.conn === 'connecting' ? '连接中' : '已断开' }}
            </span>
          </div>
          <div class="sys-row">
            <span class="k">推送频率</span>
            <span class="v">1 Hz · 24 机</span>
          </div>
          <div class="sys-row">
            <span class="k">链路时延</span>
            <span class="v">{{ fleet.latency }} ms</span>
          </div>
        </div>
        <div class="ver">SKYGUARD CONSOLE v1.0 · DEMO</div>
      </div>
    </aside>

    <div class="main-area">
      <header class="topbar">
        <button class="menu-btn" aria-label="打开导航菜单" @click="drawerOpen = true">
          <Icon name="menu" :size="19" />
        </button>
        <div class="topbar-title">
          <h1>{{ title }}</h1>
          <span class="sub">{{ sub }}</span>
        </div>
        <div class="topbar-right">
          <div class="conn-pill" :class="fleet.conn">
            <span class="pulse-dot" />
            <span>{{ connText }}</span>
            <span v-if="fleet.conn === 'online'" class="ms">{{ fleet.latency }} ms</span>
          </div>
          <div class="clock-box">
            <div class="clock-time">{{ fmtClock(now) }}</div>
            <div class="clock-date">{{ fmtFullDate(now) }}</div>
          </div>
          <div class="topbar-divider" />
          <button class="bell-btn" title="未处理告警" @click="goAlarms">
            <Icon name="bell" :size="17" />
            <span v-if="fleet.unhandledAlarms.length > 0" class="bell-count">{{ fleet.unhandledAlarms.length }}</span>
          </button>
          <div class="topbar-divider" />
          <div class="user-chip">
            <div class="user-avatar">运</div>
            <div>
              <div class="user-name">值班运控员</div>
              <div class="user-role">演示环境 · Demo</div>
            </div>
          </div>
        </div>
      </header>

      <main class="app-content">
        <RouterView v-slot="{ Component, route: r }">
          <Transition name="page" mode="out-in">
            <component :is="Component" :key="r.path" />
          </Transition>
        </RouterView>
      </main>
    </div>
  </div>
</template>
