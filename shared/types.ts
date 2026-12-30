/**
 * 前后端（Mock 服务）共享的领域模型与协议类型
 */

export type DroneStatus = 'patrol' | 'hover' | 'returning' | 'charging' | 'offline'
export type TaskStatus = 'pending' | 'running' | 'paused' | 'completed' | 'cancelled'
export type TaskPriority = 'high' | 'medium' | 'low'
export type AlarmLevel = 'info' | 'warning' | 'critical'
export type TaskAction = 'running' | 'paused' | 'completed' | 'cancelled'

/** 无人机实时遥测（坐标 x/y 为地图世界坐标：1000 × 620） */
export interface Drone {
  id: string
  name: string
  model: string
  status: DroneStatus
  /** 电量 0-100 % */
  battery: number
  /** 相对高度 m */
  altitude: number
  /** 速度 m/s */
  speed: number
  /** 世界坐标 x 0..1000 */
  x: number
  /** 世界坐标 y 0..620 */
  y: number
  /** 航向角，0 为正北（向上），顺时针 */
  heading: number
  /** 图传 / 遥控信号 0-100 */
  signal: number
  /** 电池温度 ℃ */
  temp: number
  payload: string
  taskId: string | null
  routeId: string | null
}

export interface PatrolRoute {
  id: string
  name: string
  color: string
  /** 是否为闭合环线（闭合航线首尾相连，开放航线往返巡航） */
  closed: boolean
  points: [number, number][]
}

export interface GeoFence {
  id: string
  name: string
  points: [number, number][]
}

export interface Nest {
  id: string
  name: string
  x: number
  y: number
}

export interface Task {
  id: string
  name: string
  type: string
  routeId: string
  droneId: string | null
  priority: TaskPriority
  status: TaskStatus
  /** 0-100 */
  progress: number
  distanceKm: number
  inspectedKm: number
  defects: number
  createdAt: number
  startAt: number | null
  finishedAt: number | null
}

export interface Alarm {
  id: string
  ts: number
  level: AlarmLevel
  type: string
  droneId: string | null
  message: string
  handled: boolean
}

export interface KpiSet {
  totalDrones: number
  onlineDrones: number
  activeTasks: number
  todayKm: number
  todayAlarms: number
  criticalAlarms: number
  unhandledAlarms: number
  defects: number
  avgBattery: number
  coverage: number
  utilization: number
  todayFlights: number
}

export interface TrendPoint {
  label: string
  km: number
  flights: number
  alarms: number
  defects: number
}

export interface StatusDistItem {
  key: DroneStatus
  name: string
  value: number
}

export interface OverviewPayload {
  kpis: KpiSet
  trend: TrendPoint[]
  statusDist: StatusDistItem[]
  serverTime: number
}

export type AnalyticsRange = 'day' | 'week' | 'month'

export interface AnalyticsPayload {
  range: AnalyticsRange
  trend: { label: string; km: number; flights: number; defects: number }[]
  defectTypes: { name: string; value: number }[]
  radar: { name: string; value: number }[]
  heatmap: {
    regions: string[]
    days: string[]
    data: [number, number, number][]
  }
  risks: {
    area: string
    risk: string
    level: AlarmLevel
    foundAt: string
    status: string
  }[]
}

export interface VideoFeed {
  id: string
  name: string
  droneId: string | null
  device: string
  protocol: 'FLV' | 'HLS'
  location: string
  theme: 'power' | 'river' | 'plant' | 'city'
  bitrate: string
  latency: string
  resolution: string
}

export interface CreateTaskPayload {
  name: string
  type: string
  routeId: string
  droneId: string | null
  priority: TaskPriority
  distanceKm?: number
}

/* ------------------------- WebSocket 协议 ------------------------- */

export interface SnapshotMsg {
  type: 'snapshot'
  ts: number
  drones: Drone[]
  tasks: Task[]
  alarms: Alarm[]
  routes: PatrolRoute[]
  fences: GeoFence[]
  nests: Nest[]
}

export type ServerMsg =
  | SnapshotMsg
  | { type: 'telemetry'; ts: number; drones: Drone[] }
  | { type: 'tasks'; ts: number; tasks: Task[] }
  | { type: 'alarms'; ts: number; alarms: Alarm[] }
  | { type: 'pong'; t: number }

export type ClientMsg = { type: 'ping'; t: number }
