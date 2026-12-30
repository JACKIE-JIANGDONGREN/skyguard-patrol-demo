import type {
  Alarm,
  AlarmLevel,
  AnalyticsPayload,
  AnalyticsRange,
  CreateTaskPayload,
  Drone,
  DroneStatus,
  GeoFence,
  KpiSet,
  Nest,
  OverviewPayload,
  PatrolRoute,
  ServerMsg,
  SnapshotMsg,
  Task,
  TaskAction,
  TrendPoint,
} from '../shared/types'
import {
  FENCES,
  NESTS,
  PAST_TREND,
  ROUTES,
  WORLD,
  buildAnalytics,
  buildRouteGeo,
  dateCode,
  routeKm,
  sampleRoute,
  shortDate,
  type RouteGeo,
} from './data.ts'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** 仿真内部状态（对外仅暴露 shared/types 中的 Drone） */
interface SimDrone extends Drone {
  /** 沿航线的行进距离（世界单位） */
  dist: number
  dir: 1 | -1
  nestId: string
  phase: number
  cruise: number
}

const MODELS = ['Matrice 4T', 'M350 RTK', 'M30T', 'Mavic 3E', 'M4D 机场版']
const PAYLOADS = ['可见光 + 红外', '激光雷达', '可见光 + 热成像', '多光谱']

const MIN = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const round1 = (v: number) => Math.round(v * 10) / 10

const STATUS_LABEL: Record<DroneStatus, string> = {
  patrol: '飞行作业',
  hover: '悬停待命',
  returning: '返航中',
  charging: '充电中',
  offline: '离线',
}

/** 随机事件模板（与真实遥测阈值告警互补，保持演示画面持续有动态事件） */
const SCENARIOS: { level: AlarmLevel; type: string; make: (d: Drone) => string }[] = [
  {
    level: 'critical',
    type: '禁飞区接近',
    make: (d) => `${d.name} 距离机场净空区边界不足 50 m，已自动触发航线纠偏`,
  },
  {
    level: 'warning',
    type: '偏离航线',
    make: (d) => `${d.name} 偏离计划航线 ${Math.round(18 + Math.random() * 20)} m，已下发纠偏指令`,
  },
  {
    level: 'warning',
    type: 'AI 识别 · 疑似明火',
    make: (d) => `${d.name} 热成像检测到异常高温点 68.4℃，置信度 91%，请立即复核`,
  },
  {
    level: 'warning',
    type: 'AI 识别 · 施工机械',
    make: (d) => `${d.name} 识别到大型施工机械进入巡检保护区域，置信度 86%`,
  },
  {
    level: 'warning',
    type: '绝缘子异常发热',
    make: (d) => `${d.name} 检测到杆塔绝缘子温差 4.8℃，建议安排复检`,
  },
  {
    level: 'info',
    type: 'AI 识别 · 河道漂浮物',
    make: (d) => `${d.name} 检测到河道漂浮物聚集，面积约 12 ㎡，已生成处置工单`,
  },
  {
    level: 'warning',
    type: '塔基疑似沉降',
    make: (d) => `${d.name} 多光谱比对发现塔基周边地表形变，建议人工复核`,
  },
  {
    level: 'info',
    type: 'AI 识别 · 违章搭建',
    make: (d) => `${d.name} 识别到保护区内新增临时构筑物，置信度 82%`,
  },
]

class SimulationEngine {
  private drones: SimDrone[] = []
  private tasks: Task[] = []
  private alarms: Alarm[] = []
  private readonly routes: PatrolRoute[] = ROUTES
  private readonly fences: GeoFence[] = FENCES
  private readonly nests: Nest[] = NESTS
  private readonly geos = new Map<string, RouteGeo>()

  private broadcastFn: ((msg: ServerMsg) => void) | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private initialized = false

  private alarmSeq = 100
  private taskSeq = 11
  private kmToday = 76.5
  private flightsToday = 38
  private coverage = 78.4
  private tasksDirty = false
  private alarmsDirty = false
  private cooldowns = new Map<string, number>()

  /* ------------------------- 生命周期 ------------------------- */

  start(broadcast: (msg: ServerMsg) => void): void {
    this.ensureInit()
    this.broadcastFn = broadcast
    if (this.timer) return
    this.timer = setInterval(() => this.tick(), 1000)
  }

  private ensureInit(): void {
    if (this.initialized) return
    this.initialized = true
    for (const r of ROUTES) this.geos.set(r.id, buildRouteGeo(r))
    this.seedTasks()
    this.seedDrones()
    this.seedAlarms()
  }

  /* ------------------------- 初始数据 ------------------------- */

  private seedTasks(): void {
    const now = Date.now()
    const km = (routeId: string) => round1(routeKm(this.geos.get(routeId)!))
    const code = dateCode(now)

    const list: Task[] = [
      {
        id: `TK-${code}-01`,
        name: '北区输电走廊例行巡检',
        type: '输电线巡检',
        routeId: 'r-power',
        droneId: 'UAV-03',
        priority: 'high',
        status: 'running',
        progress: 46,
        distanceKm: km('r-power'),
        inspectedKm: 0,
        defects: 3,
        createdAt: now - 3.2 * HOUR,
        startAt: now - 42 * MIN,
        finishedAt: null,
      },
      {
        id: `TK-${code}-02`,
        name: '东湖河道生态巡检',
        type: '河道巡检',
        routeId: 'r-river',
        droneId: 'UAV-07',
        priority: 'medium',
        status: 'running',
        progress: 71,
        distanceKm: km('r-river'),
        inspectedKm: 0,
        defects: 1,
        createdAt: now - 2.6 * HOUR,
        startAt: now - 65 * MIN,
        finishedAt: null,
      },
      {
        id: `TK-${code}-03`,
        name: '化工园区周界安防巡查',
        type: '园区安防',
        routeId: 'r-chem',
        droneId: 'UAV-12',
        priority: 'high',
        status: 'running',
        progress: 22,
        distanceKm: km('r-chem'),
        inspectedKm: 0,
        defects: 0,
        createdAt: now - 1.2 * HOUR,
        startAt: now - 18 * MIN,
        finishedAt: null,
      },
      {
        id: `TK-${code}-04`,
        name: '高新园区光伏热成像检测',
        type: '热成像检测',
        routeId: 'r-park',
        droneId: 'UAV-05',
        priority: 'medium',
        status: 'paused',
        progress: 58,
        distanceKm: km('r-park'),
        inspectedKm: 0,
        defects: 2,
        createdAt: now - 4 * HOUR,
        startAt: now - 95 * MIN,
        finishedAt: null,
      },
      {
        id: `TK-${code}-05`,
        name: '北区输电走廊精细化复检',
        type: '输电线巡检',
        routeId: 'r-power',
        droneId: 'UAV-02',
        priority: 'medium',
        status: 'pending',
        progress: 0,
        distanceKm: km('r-power'),
        inspectedKm: 0,
        defects: 0,
        createdAt: now - 50 * MIN,
        startAt: null,
        finishedAt: null,
      },
      {
        id: `TK-${code}-06`,
        name: '机场净空区周界巡查',
        type: '净空巡查',
        routeId: 'r-airport',
        droneId: 'UAV-09',
        priority: 'low',
        status: 'pending',
        progress: 0,
        distanceKm: km('r-airport'),
        inspectedKm: 0,
        defects: 0,
        createdAt: now - 25 * MIN,
        startAt: null,
        finishedAt: null,
      },
      {
        id: `TK-${code}-07`,
        name: '高新园区周界日间巡查',
        type: '园区安防',
        routeId: 'r-park',
        droneId: 'UAV-06',
        priority: 'medium',
        status: 'completed',
        progress: 100,
        distanceKm: km('r-park'),
        inspectedKm: 0,
        defects: 2,
        createdAt: now - 5 * HOUR,
        startAt: now - 2.4 * HOUR,
        finishedAt: now - 1.5 * HOUR,
      },
      {
        id: `TK-${code}-08`,
        name: '东湖河道漂浮物巡检',
        type: '河道巡检',
        routeId: 'r-river',
        droneId: 'UAV-15',
        priority: 'low',
        status: 'completed',
        progress: 100,
        distanceKm: km('r-river'),
        inspectedKm: 0,
        defects: 0,
        createdAt: now - 6 * HOUR,
        startAt: now - 3.3 * HOUR,
        finishedAt: now - 2.4 * HOUR,
      },
      {
        id: `TK-${code}-09`,
        name: '化工园区周界晨间巡查',
        type: '园区安防',
        routeId: 'r-chem',
        droneId: 'UAV-13',
        priority: 'high',
        status: 'completed',
        progress: 100,
        distanceKm: km('r-chem'),
        inspectedKm: 0,
        defects: 4,
        createdAt: now - 7 * HOUR,
        startAt: now - 4.6 * HOUR,
        finishedAt: now - 3.6 * HOUR,
      },
      {
        id: `TK-${code}-10`,
        name: '北区输电走廊晨间巡检',
        type: '输电线巡检',
        routeId: 'r-power',
        droneId: 'UAV-01',
        priority: 'medium',
        status: 'completed',
        progress: 100,
        distanceKm: km('r-power'),
        inspectedKm: 0,
        defects: 1,
        createdAt: now - 8 * HOUR,
        startAt: now - 6.4 * HOUR,
        finishedAt: now - 5.2 * HOUR,
      },
      {
        id: `TK-${code}-11`,
        name: '东湖河道应急巡检（演练）',
        type: '应急巡检',
        routeId: 'r-river',
        droneId: null,
        priority: 'low',
        status: 'cancelled',
        progress: 0,
        distanceKm: km('r-river'),
        inspectedKm: 0,
        defects: 0,
        createdAt: now - 4 * HOUR,
        startAt: null,
        finishedAt: now - 3.8 * HOUR,
      },
    ]

    for (const t of list) {
      if (t.status === 'completed') t.inspectedKm = t.distanceKm
      else if (t.progress > 0) t.inspectedKm = round1((t.distanceKm * t.progress) / 100)
    }
    this.tasks = list
  }

  private seedDrones(): void {
    const now = Date.now()
    const code = dateCode(now)
    const routeOfIndex: Record<number, string> = {
      1: 'r-power', 2: 'r-power', 3: 'r-power', 4: 'r-power',
      5: 'r-park', 6: 'r-park', 7: 'r-river', 8: 'r-river',
      9: 'r-airport', 10: 'r-airport', 11: 'r-airport', 12: 'r-chem',
      13: 'r-chem', 14: 'r-park', 15: 'r-river', 16: 'r-power',
    }
    const fixedBattery: Record<number, number> = { 2: 23, 3: 78, 7: 71, 8: 26, 12: 74, 14: 21 }
    const taskDistFrac: Record<number, number> = { 3: 0.46, 7: 0.71, 12: 0.22 }
    const runningTasks = this.tasks.filter((t) => t.status === 'running')
    const pausedTask = this.tasks.find((t) => t.status === 'paused')

    const list: SimDrone[] = []

    for (let i = 1; i <= 24; i++) {
      const num = i < 10 ? `0${i}` : `${i}`
      const id = `UAV-${num}`
      const name = `巡鹰-${num}`
      let status: DroneStatus
      let routeId: string | null = null
      let battery: number
      let dist = 0
      let nestId = 'nest-a'
      let taskId: string | null = null
      let x = 0
      let y = 0
      let altitude = 0
      let speed = 0
      let signal = 86 + ((i * 7) % 13)
      const cruise = 9.6 + ((i * 7) % 5) * 0.7
      const phase = i * 1.7

      if (i <= 16) {
        routeId = routeOfIndex[i]
        const geo = this.geos.get(routeId)!
        status = 'patrol'
        battery = fixedBattery[i] ?? 42 + ((i * 17) % 50)
        dist = (((i * 0.6180339) % 1) * geo.total + geo.total) % geo.total
        if (taskDistFrac[i] !== undefined) {
          dist = taskDistFrac[i] * geo.total
          const t = runningTasks.find((tk) => tk.droneId === id)
          if (t) taskId = t.id
        }
        if (i === 5) {
          // 对应已暂停任务：悬停在航线 58% 位置
          status = 'hover'
          dist = 0.58 * geo.total
          battery = 61
          if (pausedTask) taskId = null
        }
        const p = sampleRoute(geo, dist)
        const p2 = sampleRoute(geo, dist + 2)
        x = p.x
        y = p.y
        const heading = (Math.atan2(p2.x - p.x, -(p2.y - p.y)) * 180) / Math.PI
        nestId = this.nearestNest(x, y).id
        list.push({
          id, name, model: MODELS[(i - 1) % 5], status,
          battery, altitude: status === 'patrol' ? 96 + 30 * Math.sin(phase) : 0,
          speed: status === 'patrol' ? cruise : 0,
          x, y, heading: (heading + 360) % 360, signal,
          temp: 37 + (i % 6), payload: PAYLOADS[(i - 1) % 4],
          taskId, routeId, dist, dir: 1, nestId, phase, cruise,
        })
      } else if (i === 17 || i === 18) {
        // 低电量返航中
        status = 'returning'
        routeId = i === 17 ? 'r-power' : 'r-chem'
        const geo = this.geos.get(routeId)!
        dist = (i === 17 ? 0.62 : 0.35) * geo.total
        const p = sampleRoute(geo, dist)
        x = p.x
        y = p.y
        const nest = this.nearestNest(x, y)
        nestId = nest.id
        battery = i === 17 ? 16 : 17
        list.push({
          id, name, model: MODELS[(i - 1) % 5], status,
          battery, altitude: 64, speed: cruise * 0.82,
          x, y, heading: (Math.atan2(nest.x - x, -(nest.y - y)) * 180 / Math.PI + 360) % 360,
          signal, temp: 41, payload: PAYLOADS[(i - 1) % 4],
          taskId: null, routeId, dist, dir: 1, nestId, phase, cruise,
        })
      } else if (i === 19 || i === 20) {
        // 充电中
        status = 'charging'
        routeId = null
        const nest = this.nests[i === 19 ? 0 : 1]
        nestId = nest.id
        x = nest.x + (i === 19 ? -5 : 5)
        y = nest.y + 4
        battery = i === 19 ? 38 : 64
        list.push({
          id, name, model: MODELS[(i - 1) % 5], status,
          battery, altitude: 0, speed: 0, x, y, heading: 0,
          signal, temp: 38, payload: PAYLOADS[(i - 1) % 4],
          taskId: null, routeId, dist, dir: 1, nestId, phase, cruise,
        })
      } else {
        // 离线（停放在机巢）
        status = 'offline'
        routeId = null
        const nest = this.nests[i % 2]
        nestId = nest.id
        const off = (i - 21) * 6 - 9
        x = nest.x + off
        y = nest.y + (i % 2 === 0 ? -6 : 6)
        battery = [0, 18, 0, 36][i - 21]
        signal = 0
        list.push({
          id, name, model: MODELS[(i - 1) % 5], status,
          battery, altitude: 0, speed: 0, x, y, heading: 0,
          signal, temp: 26, payload: PAYLOADS[(i - 1) % 4],
          taskId: null, routeId, dist, dir: 1, nestId, phase, cruise,
        })
      }
    }

    this.drones = list
  }

  private seedAlarms(): void {
    const now = Date.now()
    const mk = (seq: number, level: AlarmLevel, type: string, droneId: string | null, message: string, handled: boolean, ago: number): Alarm => ({
      id: `AL-${String(seq).padStart(4, '0')}`,
      ts: now - ago,
      level,
      type,
      droneId,
      message,
      handled,
    })

    this.alarms = [
      mk(108, 'warning', '低电量返航', 'UAV-17', '巡鹰-17 电量低于 20%，已触发自动返航', false, 8 * MIN),
      mk(107, 'critical', '禁飞区接近', 'UAV-16', '巡鹰-16 距离机场净空区边界不足 50 m，已自动修正航线', false, 12 * MIN),
      mk(106, 'warning', 'AI 识别 · 疑似明火', 'UAV-12', '热成像检测到化工园区东侧温度异常点 68.4℃，置信度 91%', false, 26 * MIN),
      mk(105, 'warning', '绝缘子异常发热', 'UAV-03', '北区 3 号杆塔绝缘子温差 4.8℃，建议安排复检', false, 41 * MIN),
      mk(104, 'info', 'AI 识别 · 河道漂浮物', 'UAV-07', '东湖闸口附近检测到漂浮物聚集，面积约 12 ㎡', true, 58 * MIN),
      mk(103, 'warning', '图传信号抖动', 'UAV-10', '图传信号强度持续低于 45%，请检查链路', true, 73 * MIN),
      mk(102, 'info', '任务完成', 'UAV-06', '「高新园区周界日间巡查」已完成，发现缺陷 2 处', true, 90 * MIN),
      mk(101, 'critical', '偏离航线', 'UAV-18', '巡鹰-18 偏离计划航线 32 m，已发送纠偏指令', true, 96 * MIN),
    ].sort((a, b) => b.ts - a.ts)
  }

  /* ------------------------- 仿真主循环 ------------------------- */

  private tick(): void {
    const now = Date.now()
    let flying = 0

    for (const d of this.drones) {
      if (d.status === 'offline') {
        d.speed = 0
        d.altitude = 0
        d.signal = 0
        continue
      }

      // 信号抖动 / 恢复
      if (Math.random() < 0.008 && d.signal > 55) {
        d.signal = 30 + Math.random() * 15
        if (Math.random() < 0.45 && this.canAlarm(d.id, 'signal', 180_000)) {
          this.addAlarm('warning', '图传信号弱', d.id, `${d.name} 图传信号强度下降至 ${Math.round(d.signal)}%，请关注链路状态`)
        }
      } else if (d.signal < 90 + Math.random() * 9) {
        d.signal = clamp(d.signal + 3 + Math.random() * 5, 0, 99)
      }
      d.temp = clamp(d.temp + (Math.random() * 0.6 - 0.3), 32, 48)

      if (d.status === 'patrol') {
        const geo = d.routeId ? this.geos.get(d.routeId) : undefined
        if (!geo) {
          d.status = 'hover'
          d.speed = 0
          d.altitude = 0
          continue
        }
        const step = d.cruise * 0.32
        let nd = d.dist + d.dir * step
        if (geo.route.closed) {
          nd = ((nd % geo.total) + geo.total) % geo.total
        } else if (nd <= 0 || nd >= geo.total) {
          d.dir = d.dir === 1 ? -1 : 1
          nd = clamp(nd, 1, geo.total - 1)
        }
        const prevX = d.x
        const prevY = d.y
        d.dist = nd
        const p = sampleRoute(geo, nd)
        d.x = p.x
        d.y = p.y
        const dx = p.x - prevX
        const dy = p.y - prevY
        if (Math.hypot(dx, dy) > 0.05) {
          d.heading = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360
        }
        d.phase += 0.22
        d.altitude = 96 + 30 * Math.sin(d.phase)
        d.speed = d.cruise + (Math.random() * 1.4 - 0.7)
        d.battery = Math.max(0, d.battery - (0.055 + d.cruise * 0.0016))
        flying++
        if (d.battery <= 20) this.triggerReturn(d)
      } else if (d.status === 'hover') {
        d.speed = 0
        d.altitude = 0
      } else if (d.status === 'returning') {
        const nest = this.nestById(d.nestId)
        const dx = nest.x - d.x
        const dy = nest.y - d.y
        const dist = Math.hypot(dx, dy)
        const step = 5.6
        if (dist <= step + 1) {
          d.x = nest.x
          d.y = nest.y
          d.status = 'charging'
          d.altitude = 0
          d.speed = 0
        } else {
          d.x += (dx / dist) * step
          d.y += (dy / dist) * step
          d.heading = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360
          d.altitude = 64
          d.speed = d.cruise * 0.82
          d.battery = Math.max(0, d.battery - 0.035)
          flying++
        }
      } else if (d.status === 'charging') {
        d.speed = 0
        d.altitude = 0
        d.battery = Math.min(100, d.battery + 0.75)
        if (d.battery >= 100) {
          d.battery = 100
          const geo = d.routeId ? this.geos.get(d.routeId) : undefined
          if (geo) {
            d.status = 'patrol'
            d.dir = 1
            if (!d.dist || d.dist >= geo.total) d.dist = geo.total * 0.08
          } else {
            d.status = 'hover'
          }
        }
      }
    }

    // 任务进度推进
    for (const t of this.tasks) {
      if (t.status !== 'running') continue
      const drone = t.droneId ? this.drones.find((d) => d.id === t.droneId) : null
      const factor = !drone ? 0.6 : drone.status === 'patrol' ? 1 : 0.3
      t.progress = Math.min(100, t.progress + (0.24 + Math.random() * 0.16) * factor)
      t.inspectedKm = round1((t.distanceKm * t.progress) / 100)
      if (Math.random() < 0.0035 && t.defects < 9) t.defects += 1
      this.tasksDirty = true
      if (t.progress >= 100) {
        t.progress = 100
        t.status = 'completed'
        t.inspectedKm = t.distanceKm
        t.finishedAt = now
        if (drone && drone.taskId === t.id) {
          drone.taskId = null
          if (drone.status === 'patrol') {
            drone.status = 'hover'
            drone.speed = 0
            drone.altitude = 0
          }
        }
        this.addAlarm('info', '任务完成', t.droneId, `「${t.name}」已完成，发现缺陷 ${t.defects} 处`)
      }
    }

    // 随机场景事件（约每 15~25s 一条）
    if (Math.random() < 0.055) {
      const candidates = this.drones.filter((d) => d.status === 'patrol')
      if (candidates.length > 0) {
        const d = candidates[Math.floor(Math.random() * candidates.length)]
        const s = SCENARIOS[Math.floor(Math.random() * SCENARIOS.length)]
        if (this.canAlarm(d.id, s.type, 45_000)) {
          this.addAlarm(s.level, s.type, d.id, s.make(d))
        }
      }
    }

    // 今日里程 / 覆盖率缓慢增长
    this.kmToday += flying * 0.0022
    this.coverage = Math.min(92, this.coverage + flying * 0.0007)

    this.broadcastFn?.({ type: 'telemetry', ts: now, drones: this.exportDrones() })
    if (this.tasksDirty) {
      this.tasksDirty = false
      this.pushTasks()
    }
    if (this.alarmsDirty) {
      this.alarmsDirty = false
      this.pushAlarms()
    }
  }

  private triggerReturn(d: SimDrone): void {
    if (d.status !== 'patrol') return
    const task = d.taskId ? this.tasks.find((t) => t.id === d.taskId) : null
    d.status = 'returning'
    d.taskId = null
    d.altitude = 64
    let msg = `${d.name} 电量低于 20%（${Math.round(d.battery)}%），已触发自动返航`
    if (task && task.status === 'running') {
      task.status = 'paused'
      task.finishedAt = null
      msg += `，关联任务「${task.name}」已暂停`
      this.tasksDirty = true
    }
    const nest = this.nestById(d.nestId)
    // 若原机巢较远，改派最近的机巢
    const near = this.nearestNest(d.x, d.y)
    if (near.id !== nest.id && Math.hypot(near.x - d.x, near.y - d.y) < Math.hypot(nest.x - d.x, nest.y - d.y)) {
      d.nestId = near.id
    }
    this.addAlarm('warning', '低电量返航', d.id, msg)
  }

  /* ------------------------- 告警 ------------------------- */

  private canAlarm(droneId: string, type: string, cooldownMs: number): boolean {
    const key = `${droneId}:${type}`
    const now = Date.now()
    if (now - (this.cooldowns.get(key) ?? 0) < cooldownMs) return false
    this.cooldowns.set(key, now)
    return true
  }

  private addAlarm(level: AlarmLevel, type: string, droneId: string | null, message: string): void {
    const alarm: Alarm = {
      id: `AL-${String(++this.alarmSeq).padStart(4, '0')}`,
      ts: Date.now(),
      level,
      type,
      droneId,
      message,
      handled: false,
    }
    this.alarms.unshift(alarm)
    if (this.alarms.length > 60) this.alarms.length = 60
    this.alarmsDirty = true
  }

  ackAlarm(id: string): Alarm {
    const alarm = this.alarms.find((a) => a.id === id)
    if (!alarm) throw new HttpError(404, '告警不存在')
    if (!alarm.handled) {
      alarm.handled = true
      this.pushAlarms()
    }
    return alarm
  }

  /* ------------------------- 任务操作 ------------------------- */

  createTask(payload: CreateTaskPayload): Task {
    const now = Date.now()
    const name = (payload.name ?? '').trim()
    if (!name) throw new HttpError(400, '任务名称不能为空')
    const geo = payload.routeId ? this.geos.get(payload.routeId) : undefined
    if (!geo) throw new HttpError(400, '巡检航线不存在')
    const drone = payload.droneId ? this.drones.find((d) => d.id === payload.droneId) : null
    if (payload.droneId && !drone) throw new HttpError(404, '所选无人机不存在')
    if (drone && drone.status === 'offline') throw new HttpError(409, '所选无人机离线，无法派发任务')

    const task: Task = {
      id: `TK-${dateCode(now)}-${String(++this.taskSeq).padStart(2, '0')}`,
      name,
      type: payload.type?.trim() || '综合巡检',
      routeId: payload.routeId,
      droneId: drone?.id ?? null,
      priority: payload.priority ?? 'medium',
      status: 'pending',
      progress: 0,
      distanceKm: payload.distanceKm && payload.distanceKm > 0 ? round1(payload.distanceKm) : round1(routeKm(geo)),
      inspectedKm: 0,
      defects: 0,
      createdAt: now,
      startAt: null,
      finishedAt: null,
    }
    this.tasks.unshift(task)
    this.pushTasks()
    return task
  }

  /** 挑选最合适的空闲无人机：优先悬停待命，其次充电中（电量达标），最后作业空隙中的无人机 */
  private pickIdleDrone(): SimDrone | null {
    const rank: Record<DroneStatus, number> = { hover: 0, charging: 1, patrol: 2, returning: 9, offline: 9 }
    const candidates = this.drones
      .filter((d) => d.status !== 'offline' && d.status !== 'returning' && d.battery >= 25 && !d.taskId)
      .sort((a, b) => rank[a.status] - rank[b.status] || b.battery - a.battery)
    return candidates[0] ?? null
  }

  patchTask(id: string, action: TaskAction): Task {
    const task = this.tasks.find((t) => t.id === id)
    if (!task) throw new HttpError(404, '任务不存在')
    const now = Date.now()
    let drone = task.droneId ? (this.drones.find((d) => d.id === task.droneId) ?? null) : null

    const usable = (d: SimDrone | null): d is SimDrone =>
      !!d && d.status !== 'offline' && d.status !== 'returning' && d.battery >= 25 && (!d.taskId || d.taskId === task.id)

    const releaseDrone = () => {
      if (drone && drone.taskId === task.id) {
        drone.taskId = null
        if (drone.status === 'patrol') {
          drone.status = 'hover'
          drone.speed = 0
          drone.altitude = 0
        }
      }
    }

    switch (action) {
      case 'running': {
        if (task.status !== 'pending' && task.status !== 'paused') {
          throw new HttpError(409, '仅待执行或已暂停的任务可以启动')
        }
        if (task.status === 'paused' && !usable(drone)) {
          // 原无人机不可用（低电量 / 返航 / 离线 / 被改派）时自动改派空闲机
          const alt = this.pickIdleDrone()
          if (alt) {
            drone = alt
            task.droneId = alt.id
          }
        } else if (!drone) {
          const alt = this.pickIdleDrone()
          if (!alt) throw new HttpError(409, '当前没有可用的空闲无人机，请等待机巢补能或释放任务')
          drone = alt
          task.droneId = alt.id
        }
        if (drone) {
          if (drone.status === 'offline') throw new HttpError(409, `${drone.name} 离线，无法执行任务`)
          if (drone.status === 'returning') throw new HttpError(409, `${drone.name} 正在返航，暂不可用`)
          if (drone.battery < 25) throw new HttpError(409, `${drone.name} 电量不足 25%，无法起飞`)
          if (drone.taskId && drone.taskId !== task.id) throw new HttpError(409, `${drone.name} 正在执行其他任务`)
          const geo = this.geos.get(task.routeId)
          if (!geo) throw new HttpError(400, '航线不存在')
          drone.routeId = task.routeId
          drone.taskId = task.id
          drone.status = 'patrol'
          drone.dir = 1
          drone.dist = Math.max(2, (geo.total * task.progress) / 100)
          const p = sampleRoute(geo, drone.dist)
          drone.x = p.x
          drone.y = p.y
          drone.nestId = this.nearestNest(p.x, p.y).id
        }
        if (task.status === 'pending') {
          task.startAt = now
          this.flightsToday += 1
        }
        task.status = 'running'
        break
      }
      case 'paused': {
        if (task.status !== 'running') throw new HttpError(409, '仅执行中的任务可以暂停')
        task.status = 'paused'
        releaseDrone()
        break
      }
      case 'completed': {
        if (task.status !== 'running' && task.status !== 'paused') {
          throw new HttpError(409, '仅执行中或已暂停的任务可以完成')
        }
        task.status = 'completed'
        task.progress = 100
        task.inspectedKm = task.distanceKm
        task.finishedAt = now
        releaseDrone()
        break
      }
      case 'cancelled': {
        if (task.status === 'completed' || task.status === 'cancelled') {
          throw new HttpError(409, '任务已结束，无法取消')
        }
        task.status = 'cancelled'
        task.finishedAt = now
        releaseDrone()
        break
      }
      default:
        throw new HttpError(400, '不支持的任务操作')
    }

    this.pushTasks()
    return task
  }

  /* ------------------------- 数据查询 ------------------------- */

  snapshot(): SnapshotMsg {
    this.ensureInit()
    return {
      type: 'snapshot',
      ts: Date.now(),
      drones: this.exportDrones(),
      tasks: this.tasks.map((t) => ({ ...t })),
      alarms: this.alarms.map((a) => ({ ...a })),
      routes: this.routes,
      fences: this.fences,
      nests: this.nests,
    }
  }

  getDrones(): Drone[] {
    this.ensureInit()
    return this.exportDrones()
  }

  getTasks(): Task[] {
    this.ensureInit()
    return this.tasks.map((t) => ({ ...t }))
  }

  getAlarms(): Alarm[] {
    this.ensureInit()
    return this.alarms.map((a) => ({ ...a }))
  }

  getRoutes(): PatrolRoute[] {
    return this.routes
  }

  overview(): OverviewPayload {
    this.ensureInit()
    const now = Date.now()
    const kpis = this.kpis()
    const trend: TrendPoint[] = PAST_TREND.map((p, idx) => ({
      label: shortDate(now - (6 - idx) * DAY),
      km: p.km,
      flights: p.flights,
      alarms: p.alarms,
      defects: p.defects,
    }))
    trend.push({
      label: '今天',
      km: round1(this.kmToday),
      flights: this.flightsToday,
      alarms: kpis.todayAlarms,
      defects: kpis.defects,
    })

    const counts: Record<DroneStatus, number> = { patrol: 0, hover: 0, returning: 0, charging: 0, offline: 0 }
    for (const d of this.drones) counts[d.status]++
    const statusDist = (['patrol', 'hover', 'returning', 'charging', 'offline'] as DroneStatus[]).map((key) => ({
      key,
      name: STATUS_LABEL[key],
      value: counts[key],
    }))

    return { kpis, trend, statusDist, serverTime: now }
  }

  analytics(range: AnalyticsRange): AnalyticsPayload {
    this.ensureInit()
    return buildAnalytics(range, {
      km: this.kmToday,
      flights: this.flightsToday,
      defects: this.tasks.reduce((s, t) => s + t.defects, 0),
      alarms: this.alarms.filter((a) => a.level !== 'info' && Date.now() - a.ts < DAY).length,
    })
  }

  private kpis(): KpiSet {
    const now = Date.now()
    const online = this.drones.filter((d) => d.status !== 'offline')
    const flying = this.drones.filter((d) => d.status === 'patrol' || d.status === 'returning')
    const unhandled = this.alarms.filter((a) => !a.handled)
    const avgBattery = online.reduce((s, d) => s + d.battery, 0) / Math.max(1, online.length)
    return {
      totalDrones: this.drones.length,
      onlineDrones: online.length,
      activeTasks: this.tasks.filter((t) => t.status === 'running').length,
      todayKm: round1(this.kmToday),
      todayAlarms: this.alarms.filter((a) => a.level !== 'info' && now - a.ts < DAY).length,
      criticalAlarms: unhandled.filter((a) => a.level === 'critical').length,
      unhandledAlarms: unhandled.length,
      defects: this.tasks.reduce((s, t) => s + t.defects, 0),
      avgBattery: Math.round(avgBattery),
      coverage: round1(this.coverage),
      utilization: Math.round((flying.length / Math.max(1, this.drones.length)) * 100),
      todayFlights: this.flightsToday,
    }
  }

  /* ------------------------- 工具方法 ------------------------- */

  private exportDrones(): Drone[] {
    return this.drones.map((d) => ({
      id: d.id,
      name: d.name,
      model: d.model,
      status: d.status,
      battery: round1(d.battery),
      altitude: Math.round(d.altitude),
      speed: round1(d.speed),
      x: round1(d.x),
      y: round1(d.y),
      heading: Math.round(d.heading),
      signal: Math.round(d.signal),
      temp: round1(d.temp),
      payload: d.payload,
      taskId: d.taskId,
      routeId: d.routeId,
    }))
  }

  private pushTasks(): void {
    this.tasksDirty = false
    this.broadcastFn?.({ type: 'tasks', ts: Date.now(), tasks: this.tasks.map((t) => ({ ...t })) })
  }

  private pushAlarms(): void {
    this.alarmsDirty = false
    this.broadcastFn?.({ type: 'alarms', ts: Date.now(), alarms: this.alarms.map((a) => ({ ...a })) })
  }

  private nestById(id: string): Nest {
    return this.nests.find((n) => n.id === id) ?? this.nests[0]
  }

  private nearestNest(x: number, y: number): Nest {
    let best = this.nests[0]
    let bestD = Infinity
    for (const n of this.nests) {
      const d = Math.hypot(n.x - x, n.y - y)
      if (d < bestD) {
        bestD = d
        best = n
      }
    }
    return best
  }
}

export const engine = new SimulationEngine()
export { WORLD }
