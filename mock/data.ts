import type {
  AnalyticsPayload,
  AnalyticsRange,
  GeoFence,
  Nest,
  PatrolRoute,
  VideoFeed,
} from '../shared/types'

/** 地图世界尺寸（SVG viewBox 坐标系）与比例尺：1 世界单位 = 20 m */
export const WORLD = {
  width: 1000,
  height: 620,
  kmPerUnit: 0.02,
}

/** 巡检航线（对应 GIS 地图上的巡航轨迹） */
export const ROUTES: PatrolRoute[] = [
  {
    id: 'r-power',
    name: '北区输电走廊',
    color: '#22d3ee',
    closed: false,
    points: [
      [60, 150],
      [140, 96],
      [240, 84],
      [330, 120],
      [420, 102],
      [500, 150],
      [560, 200],
    ],
  },
  {
    id: 'r-river',
    name: '东湖河道',
    color: '#38bdf8',
    closed: false,
    points: [
      [430, 300],
      [500, 340],
      [560, 362],
      [640, 392],
      [710, 430],
      [780, 470],
      [860, 450],
    ],
  },
  {
    id: 'r-park',
    name: '高新园区周界',
    color: '#a78bfa',
    closed: true,
    points: [
      [190, 215],
      [360, 205],
      [400, 300],
      [365, 355],
      [205, 350],
      [170, 280],
    ],
  },
  {
    id: 'r-chem',
    name: '化工园区周界',
    color: '#f59e0b',
    closed: true,
    points: [
      [55, 430],
      [235, 425],
      [262, 520],
      [215, 575],
      [70, 560],
      [48, 490],
    ],
  },
  {
    id: 'r-airport',
    name: '机场净空区周界',
    color: '#34d399',
    closed: true,
    points: [
      [610, 70],
      [700, 42],
      [810, 66],
      [905, 125],
      [870, 215],
      [760, 248],
      [650, 220],
      [600, 150],
    ],
  },
]

/** 禁飞区 / 电子围栏 */
export const FENCES: GeoFence[] = [
  {
    id: 'f-airport',
    name: '禁飞区 · 机场净空',
    points: [
      [658, 88],
      [742, 68],
      [834, 88],
      [872, 150],
      [840, 204],
      [750, 220],
      [670, 196],
      [638, 142],
    ],
  },
]

/** 自动机巢 */
export const NESTS: Nest[] = [
  { id: 'nest-a', name: '机巢 A · 东湖站', x: 450, y: 395 },
  { id: 'nest-b', name: '机巢 B · 北区站', x: 300, y: 168 },
]

/** 视频监控流（演示环境用 Canvas 模拟 FLV / HLS 实时画面） */
export const VIDEOS: VideoFeed[] = [
  {
    id: 'cam-01',
    name: '输电走廊 · 通道巡检',
    droneId: 'UAV-03',
    device: 'UAV-03 · 云台相机',
    protocol: 'FLV',
    location: '北区 220kV 输电走廊',
    theme: 'power',
    bitrate: '4.2 Mbps',
    latency: '1.1 s',
    resolution: '1920 × 1080',
  },
  {
    id: 'cam-02',
    name: '东湖河道 · 生态巡检',
    droneId: 'UAV-07',
    device: 'UAV-07 · 广角相机',
    protocol: 'HLS',
    location: '东湖湿地 · 闸口段',
    theme: 'river',
    bitrate: '2.6 Mbps',
    latency: '5.8 s',
    resolution: '1920 × 1080',
  },
  {
    id: 'cam-03',
    name: '化工园区 · 周界安防',
    droneId: 'UAV-12',
    device: 'UAV-12 · 双光云台',
    protocol: 'FLV',
    location: '化工园区东侧周界',
    theme: 'plant',
    bitrate: '3.8 Mbps',
    latency: '1.4 s',
    resolution: '1280 × 720',
  },
  {
    id: 'cam-04',
    name: '机巢 A · 固定监控',
    droneId: null,
    device: 'Dock-A · 固定枪机',
    protocol: 'HLS',
    location: '机巢 A · 东湖站',
    theme: 'city',
    bitrate: '2.1 Mbps',
    latency: '6.2 s',
    resolution: '1920 × 1080',
  },
]

/* ------------------------- 数据分析种子数据 ------------------------- */

export const DEFECT_TYPES: { name: string; value: number }[] = [
  { name: '绝缘子破损', value: 8 },
  { name: '导线异物', value: 6 },
  { name: '违章施工', value: 5 },
  { name: '塔基沉降', value: 4 },
  { name: '河道漂浮物', value: 4 },
  { name: '明火热异常', value: 3 },
  { name: '光伏板隐裂', value: 2 },
  { name: '其他', value: 3 },
]

export const RADAR_DATA: { name: string; value: number }[] = [
  { name: '可见光', value: 96 },
  { name: '红外热成像', value: 91 },
  { name: '激光点云', value: 94 },
  { name: '多光谱', value: 88 },
  { name: 'AI 识别', value: 93 },
]

export const HEATMAP = {
  regions: ['北区走廊', '东湖河道', '高新园区', '化工园区', '机场净空'],
  days: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
  matrix: [
    [8, 9, 7, 9, 8, 6, 7],
    [6, 7, 8, 6, 7, 5, 6],
    [7, 8, 8, 7, 9, 6, 5],
    [9, 8, 9, 9, 8, 7, 8],
    [3, 4, 2, 5, 3, 2, 4],
  ],
}

export const RISKS: AnalyticsPayload['risks'] = [
  { area: '化工园区 东侧', risk: '疑似明火（热异常 68.4℃）', level: 'critical', foundAt: '26 分钟前', status: '待复核' },
  { area: '北区 3 号杆塔', risk: '绝缘子异常发热', level: 'warning', foundAt: '41 分钟前', status: '处理中' },
  { area: '东湖闸口', risk: '漂浮物聚集约 12 ㎡', level: 'info', foundAt: '58 分钟前', status: '已派单' },
  { area: '高新园区 7 号楼', risk: '光伏板隐裂', level: 'warning', foundAt: '2 小时前', status: '待复核' },
  { area: '北区 12 号塔基', risk: '施工机械侵入', level: 'warning', foundAt: '3 小时前', status: '已处置' },
]

/** 过去 6 天的巡检概览（今天的数据由仿真引擎实时叠加） */
export const PAST_TREND = [
  { km: 96.4, flights: 42, alarms: 5, defects: 9 },
  { km: 104.2, flights: 46, alarms: 3, defects: 12 },
  { km: 88.6, flights: 38, alarms: 4, defects: 7 },
  { km: 121.5, flights: 51, alarms: 6, defects: 14 },
  { km: 110.3, flights: 48, alarms: 3, defects: 11 },
  { km: 132.8, flights: 56, alarms: 5, defects: 16 },
]

export const DEFECT_DISTRIBUTION = DEFECT_TYPES

/* ------------------------- 航线几何计算 ------------------------- */

export interface RouteGeo {
  route: PatrolRoute
  /** 各顶点累计距离 */
  cum: number[]
  points: [number, number][]
  /** 总长度（闭合航线含回程段） */
  total: number
}

export function buildRouteGeo(route: PatrolRoute): RouteGeo {
  const pts = route.points
  const cum: number[] = [0]
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  }
  let total = cum[cum.length - 1]
  if (route.closed) {
    total += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1])
  }
  return { route, cum, points: pts, total }
}

export function routeKm(geo: RouteGeo): number {
  return geo.total * WORLD.kmPerUnit
}

/** 沿航线按距离采样坐标（闭合航线循环，开放航线钳制） */
export function sampleRoute(geo: RouteGeo, dist: number): { x: number; y: number } {
  const pts = geo.points
  const n = pts.length
  let d = dist
  if (geo.route.closed) {
    d = ((d % geo.total) + geo.total) % geo.total
  } else {
    d = Math.max(0, Math.min(geo.total, d))
  }
  for (let i = 0; i < n - 1; i++) {
    const segLen = geo.cum[i + 1] - geo.cum[i]
    if (d <= geo.cum[i + 1] || i === n - 2) {
      const t = segLen <= 0 ? 0 : Math.max(0, Math.min(1, (d - geo.cum[i]) / segLen))
      return {
        x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
        y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
      }
    }
  }
  return { x: pts[n - 1][0], y: pts[n - 1][1] }
}

/* ------------------------- 时间与日期工具 ------------------------- */

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

export function dateCode(ts: number): string {
  const d = new Date(ts)
  return `${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`
}

export function shortDate(ts: number): string {
  const d = new Date(ts)
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function dateTimeStr(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/* ------------------------- 数据分析接口数据组装 ------------------------- */

export function buildAnalytics(range: AnalyticsRange, live: { km: number; flights: number; defects: number; alarms: number }): AnalyticsPayload {
  const now = Date.now()
  let trend: AnalyticsPayload['trend']

  if (range === 'day') {
    trend = [
      { label: '08:00', km: 6.2, flights: 4, defects: 1 },
      { label: '09:00', km: 11.8, flights: 7, defects: 2 },
      { label: '10:00', km: 9.4, flights: 6, defects: 1 },
      { label: '11:00', km: 12.6, flights: 8, defects: 3 },
      { label: '12:00', km: 8.9, flights: 5, defects: 1 },
      { label: '13:00', km: 10.2, flights: 7, defects: 2 },
      { label: '当前', km: Number(live.km.toFixed(1)), flights: live.flights, defects: live.defects },
    ]
  } else if (range === 'week') {
    trend = PAST_TREND.map((p, idx) => ({
      label: shortDate(now - (6 - idx) * 86400000),
      km: p.km,
      flights: p.flights,
      defects: p.defects,
    }))
    trend.push({
      label: '今天',
      km: Number(live.km.toFixed(1)),
      flights: live.flights,
      defects: live.defects,
    })
  } else {
    trend = [
      { label: '12-01', km: 640, flights: 210, defects: 42 },
      { label: '12-06', km: 712, flights: 236, defects: 51 },
      { label: '12-11', km: 688, flights: 224, defects: 45 },
      { label: '12-16', km: 745, flights: 252, defects: 58 },
      { label: '12-21', km: 801, flights: 268, defects: 49 },
      { label: '12-26', km: 542, flights: 184, defects: 36 },
    ]
  }

  const heatmapData: [number, number, number][] = []
  HEATMAP.matrix.forEach((row, yi) => {
    row.forEach((v, xi) => heatmapData.push([xi, yi, v]))
  })

  return {
    range,
    trend,
    defectTypes: DEFECT_TYPES,
    radar: RADAR_DATA,
    heatmap: { regions: HEATMAP.regions, days: HEATMAP.days, data: heatmapData },
    risks: RISKS,
  }
}
