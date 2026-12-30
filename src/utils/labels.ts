import type { AlarmLevel, DroneStatus, TaskPriority, TaskStatus } from '@shared/types'

export const DRONE_STATUS: Record<DroneStatus, { label: string; color: string }> = {
  patrol: { label: '飞行作业', color: '#22d3ee' },
  hover: { label: '悬停待命', color: '#818cf8' },
  returning: { label: '返航中', color: '#fbbf24' },
  charging: { label: '充电中', color: '#34d399' },
  offline: { label: '离线', color: '#64748b' },
}

export const DRONE_STATUS_ORDER: DroneStatus[] = ['patrol', 'hover', 'returning', 'charging', 'offline']

export const TASK_STATUS: Record<TaskStatus, { label: string; color: string }> = {
  pending: { label: '待执行', color: '#94a3b8' },
  running: { label: '执行中', color: '#22d3ee' },
  paused: { label: '已暂停', color: '#fbbf24' },
  completed: { label: '已完成', color: '#34d399' },
  cancelled: { label: '已取消', color: '#64748b' },
}

export const TASK_STATUS_ORDER: TaskStatus[] = ['pending', 'running', 'paused', 'completed', 'cancelled']

export const TASK_PRIORITY: Record<TaskPriority, { label: string; color: string }> = {
  high: { label: '高', color: '#f87171' },
  medium: { label: '中', color: '#fbbf24' },
  low: { label: '低', color: '#94a3b8' },
}

export const ALARM_LEVEL: Record<AlarmLevel, { label: string; color: string }> = {
  critical: { label: '严重', color: '#f87171' },
  warning: { label: '预警', color: '#fbbf24' },
  info: { label: '提示', color: '#38bdf8' },
}

export const TASK_TYPES = ['输电线巡检', '河道巡检', '园区安防', '热成像检测', '净空巡查', '应急巡检', '综合巡检']
