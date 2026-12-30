import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  { path: '/', redirect: '/dashboard' },
  {
    path: '/dashboard',
    name: 'dashboard',
    component: () => import('@/views/DashboardView.vue'),
    meta: { title: '运营总览', sub: '机群态势 · 核心运行指标', icon: 'dashboard' },
  },
  {
    path: '/monitor',
    name: 'monitor',
    component: () => import('@/views/MonitorView.vue'),
    meta: { title: '实时监控', sub: 'GIS 空域态势 · 机群实时遥测', icon: 'radar' },
  },
  {
    path: '/airspace',
    name: 'airspace',
    component: () => import('@/views/Airspace3DView.vue'),
    meta: { title: '3D 空域', sub: '三维空域态势 · 航线与禁飞区', icon: 'cube' },
  },
  {
    path: '/map-patrol',
    name: 'map-patrol',
    component: () => import('@/views/MapPatrolView.vue'),
    meta: { title: '地图巡检', sub: '高德地图接入 · 巡检航线与实时机群态势', icon: 'map' },
  },
  {
    path: '/tasks',
    name: 'tasks',
    component: () => import('@/views/TasksView.vue'),
    meta: { title: '巡检任务', sub: '任务编排 · 执行跟踪', icon: 'tasks' },
  },
  {
    path: '/video',
    name: 'video',
    component: () => import('@/views/VideoView.vue'),
    meta: { title: '视频监控', sub: '实时视频流 · FLV / HLS 多路播放', icon: 'video' },
  },
  {
    path: '/analytics',
    name: 'analytics',
    component: () => import('@/views/AnalyticsView.vue'),
    meta: { title: '数据分析', sub: '多源数据可视化 · 缺陷与风险洞察', icon: 'chart' },
  },
  {
    path: '/assistant',
    name: 'assistant',
    component: () => import('@/views/AssistantView.vue'),
    meta: { title: 'AI 智能助手', sub: '大模型对话 · 智能报告生成', icon: 'sparkles' },
  },
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

router.afterEach((to) => {
  document.title = `SkyGuard · ${String(to.meta.title ?? '低空巡检平台')}`
})

export default router
