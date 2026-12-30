/**
 * 演示区域地理坐标映射：以武汉·东湖高新区（光谷）为锚点（GCJ-02，与高德底图一致），
 * 将 1000 × 620 的世界坐标线性映射为经纬度，1 世界单位 = 20 m。
 */
export interface LngLat {
  lng: number
  lat: number
}

export interface GeoBounds {
  minLng: number
  maxLng: number
  minLat: number
  maxLat: number
}

const WORLD_W = 1000
const WORLD_H = 620
const KM_PER_UNIT = 0.02
const CENTER_LNG = 114.435
const CENTER_LAT = 30.505
const KM_PER_LAT = 110.574
const KM_PER_LNG = 111.32 * Math.cos((CENTER_LAT * Math.PI) / 180)

export const DEMO_GEO = {
  centerLng: CENTER_LNG,
  centerLat: CENTER_LAT,
  kmPerUnit: KM_PER_UNIT,
  region: '武汉 · 东湖高新区',
  crs: 'GCJ-02',
} as const

export function worldToLngLat(x: number, y: number): LngLat {
  return {
    lng: CENTER_LNG + ((x - WORLD_W / 2) * KM_PER_UNIT) / KM_PER_LNG,
    lat: CENTER_LAT - ((y - WORLD_H / 2) * KM_PER_UNIT) / KM_PER_LAT,
  }
}

export function worldGeoBounds(): GeoBounds {
  const nw = worldToLngLat(0, 0)
  const se = worldToLngLat(WORLD_W, WORLD_H)
  return { minLng: nw.lng, maxLng: se.lng, minLat: se.lat, maxLat: nw.lat }
}

export function fmtLngLat(ll: LngLat, digits = 5): string {
  const ew = `${Math.abs(ll.lng).toFixed(digits)}°${ll.lng >= 0 ? 'E' : 'W'}`
  const ns = `${Math.abs(ll.lat).toFixed(digits)}°${ll.lat >= 0 ? 'N' : 'S'}`
  return `${ew}  ${ns}`
}

/** 航线长度（km），按世界坐标比例尺计算 */
export function routeLengthKm(points: [number, number][]): number {
  let sum = 0
  for (let i = 1; i < points.length; i += 1) {
    sum += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  }
  return sum * KM_PER_UNIT
}
