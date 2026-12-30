<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { VideoFeed } from '@shared/types'
import Icon from '@/components/base/Icon.vue'

/**
 * 模拟实时视频流组件：
 * 使用 Canvas 2D 逐帧绘制四类场景（输电线路 / 河道 / 化工园区 / 城市道路），
 * 叠加镜头 HUD、AI 目标检测框与扫描线，模拟 FLV / HLS 实时视频流的观感。
 * 真实项目可替换为 <video> + flv.js / hls.js 播放真实流地址。
 */
const props = defineProps<{ feed: VideoFeed; paused?: boolean }>()

const W = 640
const H = 360
const canvasRef = ref<HTMLCanvasElement>()

interface Building {
  x: number
  w: number
  h: number
  wins: number[]
}

interface SceneData {
  hills: number[]
  buildings: Building[]
  stars: { x: number; y: number; r: number; ph: number }[]
  reeds: { x: number; h: number; ph: number }[]
  tanks: { x: number; w: number; h: number }[]
}

let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let last = 0
let time = 0
let data: SceneData | null = null

function mulberry32(a: number): () => number {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildData(seedStr: string): SceneData {
  let seed = 7
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0
  const rnd = mulberry32(seed)
  const hills = Array.from({ length: 33 }, () => rnd())
  const stars = Array.from({ length: 46 }, () => ({
    x: rnd() * W,
    y: 6 + rnd() * 84,
    r: rnd() > 0.8 ? 2 : 1.4,
    ph: rnd() * 6.28,
  }))
  const reeds = Array.from({ length: 20 }, (_, i) => ({
    x: i < 10 ? 4 + i * 13 + rnd() * 8 : 510 + (i - 10) * 13 + rnd() * 8,
    h: 44 + rnd() * 46,
    ph: rnd() * 6.28,
  }))
  const buildings: Building[] = []
  let x = -30
  while (x < 790) {
    const w = 42 + Math.floor(rnd() * 26)
    const h = 104 + Math.floor(rnd() * 148)
    const wins = Array.from({ length: 72 }, () => rnd())
    buildings.push({ x, w, h, wins })
    x += w + 5 + Math.floor(rnd() * 12)
  }
  const tanks = [
    { x: 16, w: 56, h: 94 },
    { x: 140, w: 74, h: 126 },
    { x: 288, w: 46, h: 82 },
    { x: 404, w: 62, h: 108 },
    { x: 596, w: 58, h: 92 },
  ]
  return { hills, buildings, stars, reeds, tanks }
}

/* ------------------------- 通用绘制工具 ------------------------- */
function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2)
  c.beginPath()
  c.moveTo(x + rr, y)
  c.arcTo(x + w, y, x + w, y + h, rr)
  c.arcTo(x + w, y + h, x, y + h, rr)
  c.arcTo(x, y + h, x, y, rr)
  c.arcTo(x, y, x + w, y, rr)
  c.closePath()
}

function drawTag(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, color: string): void {
  c.save()
  c.strokeStyle = color
  c.lineWidth = 1.25
  c.strokeRect(x, y, w, h)
  c.fillStyle = color
  const cl = 7
  c.fillRect(x - 1, y - 1, cl, 2)
  c.fillRect(x - 1, y - 1, 2, cl)
  c.fillRect(x + w - cl + 1, y - 1, cl, 2)
  c.fillRect(x + w - 1, y - 1, 2, cl)
  c.fillRect(x - 1, y + h - 1, cl, 2)
  c.fillRect(x - 1, y + h - cl + 1, 2, cl)
  c.fillRect(x + w - cl + 1, y + h - 1, cl, 2)
  c.fillRect(x + w - 1, y + h - cl + 1, 2, cl)
  c.font = '600 11px ui-monospace, Menlo, Consolas, monospace'
  const tw = c.measureText(label).width + 12
  c.fillStyle = 'rgba(4, 12, 24, 0.86)'
  roundRect(c, x - 1, y - 19, tw, 17, 4)
  c.fill()
  c.fillStyle = color
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  c.fillText(label, x + 5, y - 6)
  c.restore()
}

function drawPost(c: CanvasRenderingContext2D): void {
  const vg = c.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 390)
  vg.addColorStop(0, 'rgba(0,0,0,0)')
  vg.addColorStop(1, 'rgba(0,0,0,0.45)')
  c.fillStyle = vg
  c.fillRect(0, 0, W, H)
  c.save()
  c.font = '10px ui-monospace, Menlo, Consolas, monospace'
  c.fillStyle = 'rgba(215,235,255,0.5)'
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.fillText(`SKYGUARD STREAM · ${props.feed.id.toUpperCase()} · ${props.feed.device}`, W / 2, H - 8)
  c.restore()
}

/* ------------------------- 场景一：输电线路 ------------------------- */
function drawPower(c: CanvasRenderingContext2D, t: number, d: SceneData): void {
  const sky = c.createLinearGradient(0, 0, 0, 255)
  sky.addColorStop(0, '#091a30')
  sky.addColorStop(0.55, '#16385a')
  sky.addColorStop(1, '#3c5c76')
  c.fillStyle = sky
  c.fillRect(0, 0, W, 255)

  const glow = c.createRadialGradient(468, 152, 0, 468, 152, 180)
  glow.addColorStop(0, 'rgba(255,196,120,0.5)')
  glow.addColorStop(0.4, 'rgba(255,160,90,0.16)')
  glow.addColorStop(1, 'rgba(255,160,90,0)')
  c.fillStyle = glow
  c.fillRect(0, 0, W, 265)

  // 远山
  c.beginPath()
  c.moveTo(0, 262)
  for (let i = 0; i < d.hills.length; i++) {
    c.lineTo((i / (d.hills.length - 1)) * W, 190 + d.hills[i] * 48)
  }
  c.lineTo(W, 262)
  c.closePath()
  c.fillStyle = 'rgba(11,30,50,0.88)'
  c.fill()

  // 地表
  const gr = c.createLinearGradient(0, 252, 0, H)
  gr.addColorStop(0, '#0d2536')
  gr.addColorStop(1, '#071523')
  c.fillStyle = gr
  c.fillRect(0, 252, W, H - 252)
  c.strokeStyle = 'rgba(94,160,200,0.12)'
  c.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    const y = 272 + i * 19
    c.beginPath()
    c.moveTo(0, y)
    c.lineTo(W, y)
    c.stroke()
  }

  // 铁塔（循环视差滚动）
  const spacing = 230
  const offset = -((t * 9) % spacing)
  const towers: number[] = []
  for (let i = -1; i <= 3; i++) towers.push(offset + i * spacing + 60)

  // 导线
  c.strokeStyle = 'rgba(190,220,245,0.45)'
  c.lineWidth = 1.2
  for (let ti = 0; ti < towers.length - 1; ti++) {
    const x1 = towers[ti]
    const x2 = towers[ti + 1]
    for (const wy of [112, 136, 160]) {
      c.beginPath()
      c.moveTo(x1, wy)
      c.quadraticCurveTo((x1 + x2) / 2, wy + 32, x2, wy)
      c.stroke()
    }
  }

  // 铁塔
  for (const tx of towers) {
    if (tx < -45 || tx > 695) continue
    c.strokeStyle = '#061220'
    c.lineWidth = 2.2
    c.beginPath()
    c.moveTo(tx - 17, 266)
    c.lineTo(tx - 4, 96)
    c.lineTo(tx + 4, 96)
    c.lineTo(tx + 17, 266)
    c.stroke()
    for (const [ay, aw] of [
      [112, 35],
      [136, 28],
      [160, 22],
    ]) {
      c.beginPath()
      c.moveTo(tx - aw, ay)
      c.lineTo(tx + aw, ay)
      c.stroke()
      // 绝缘子
      c.fillStyle = '#0c1c2e'
      c.fillRect(tx - aw - 1, ay, 3, 9)
      c.fillRect(tx + aw - 2, ay, 3, 9)
    }
    c.lineWidth = 1.1
    c.beginPath()
    c.moveTo(tx - 13, 238)
    c.lineTo(tx + 10, 186)
    c.moveTo(tx + 13, 238)
    c.lineTo(tx - 10, 186)
    c.moveTo(tx - 10, 186)
    c.lineTo(tx + 6, 142)
    c.moveTo(tx + 10, 186)
    c.lineTo(tx - 6, 142)
    c.stroke()
    // 塔顶航空灯
    const blink = 0.3 + 0.7 * Math.abs(Math.sin(t * 2 + tx * 0.01))
    c.fillStyle = `rgba(255,96,86,${blink})`
    c.beginPath()
    c.arc(tx, 92, 2.6, 0, Math.PI * 2)
    c.fill()
  }

  // AI 目标检测：绝缘子串
  const hot = towers[2]
  if (hot > -20 && hot < 600) {
    drawTag(c, hot - 30, 118, 60, 42, '绝缘子串 · 正常 96%', '#34d399')
  }

  // 飞鸟
  c.strokeStyle = 'rgba(205,228,248,0.55)'
  c.lineWidth = 1
  for (let i = 0; i < 3; i++) {
    const bx = ((t * 24 + i * 150) % 780) - 70
    const by = 66 + Math.sin(t * 1.3 + i * 1.4) * 7 + i * 11
    c.beginPath()
    c.moveTo(bx - 5, by)
    c.quadraticCurveTo(bx - 2, by - 4, bx, by)
    c.quadraticCurveTo(bx + 2, by - 4, bx + 5, by)
    c.stroke()
  }
}

/* ------------------------- 场景二：河道 ------------------------- */
function drawRiver(c: CanvasRenderingContext2D, t: number, d: SceneData): void {
  const sky = c.createLinearGradient(0, 0, 0, 120)
  sky.addColorStop(0, '#0c2a40')
  sky.addColorStop(1, '#2a6470')
  c.fillStyle = sky
  c.fillRect(0, 0, W, 122)

  // 远岸
  c.beginPath()
  c.moveTo(0, 100)
  for (let i = 0; i < d.hills.length; i++) {
    c.lineTo((i / (d.hills.length - 1)) * W, 78 + d.hills[i] * 18)
  }
  c.lineTo(W, 112)
  c.lineTo(W, 126)
  c.lineTo(0, 126)
  c.closePath()
  c.fillStyle = '#0d2a33'
  c.fill()

  // 远处拱桥
  c.strokeStyle = 'rgba(8,22,30,0.92)'
  c.lineWidth = 3
  c.beginPath()
  c.moveTo(366, 106)
  c.quadraticCurveTo(470, 58, 574, 106)
  c.stroke()
  c.lineWidth = 1.8
  for (let i = 0; i <= 6; i++) {
    const bx = 380 + i * 30
    const top = 106 - Math.sin((i / 6) * Math.PI) * 24
    c.beginPath()
    c.moveTo(bx, top)
    c.lineTo(bx, 112)
    c.stroke()
  }

  // 水面
  const wg = c.createLinearGradient(0, 108, 0, H)
  wg.addColorStop(0, '#125a70')
  wg.addColorStop(0.5, '#0d4258')
  wg.addColorStop(1, '#082b3d')
  c.fillStyle = wg
  c.fillRect(0, 108, W, H - 108)

  // 阳光反射
  const sg = c.createRadialGradient(470, 108, 0, 470, 108, 160)
  sg.addColorStop(0, 'rgba(255,222,164,0.3)')
  sg.addColorStop(1, 'rgba(255,222,164,0)')
  c.fillStyle = sg
  c.fillRect(270, 104, 400, 256)

  // 波纹
  for (let i = 0; i < 42; i++) {
    const y = 118 + i * 5.8
    const speed = 8 + (i % 5) * 4
    const len = 18 + (i % 4) * 12
    c.strokeStyle = `rgba(186,230,253,${0.06 + (i % 3) * 0.03})`
    c.lineWidth = 1.1
    for (let k = 0; k < 2; k++) {
      const x = (i * 53 + k * 360 + t * speed) % 760 - 60
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x + len / 2, y + Math.sin(t * 1.6 + i + k) * 3, x + len, y)
      c.stroke()
    }
  }

  // 日光碎金
  for (let i = 0; i < 16; i++) {
    const gy = 120 + i * 13
    const gx = 470 + Math.sin(t * 2 + i * 1.7) * 26
    const gw = 28 - i * 0.9
    c.fillStyle = `rgba(255,238,204,${0.24 - i * 0.011})`
    c.fillRect(gx - gw / 2, gy, gw, 2)
  }

  // 芦苇
  for (const r of d.reeds) {
    const sway = Math.sin(t * 1.2 + r.ph) * 9
    c.strokeStyle = 'rgba(7,28,32,0.92)'
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(r.x, H)
    c.quadraticCurveTo(r.x + sway * 0.4, H - r.h * 0.6, r.x + sway, H - r.h)
    c.stroke()
  }

  // 巡逻船
  const boatX = ((t * 16) % 760) - 70
  c.fillStyle = 'rgba(6,20,30,0.35)'
  c.fillRect(boatX + 6, 252, 48, 3)
  c.fillStyle = '#0a1a26'
  c.beginPath()
  c.moveTo(boatX, 236)
  c.lineTo(boatX + 58, 236)
  c.lineTo(boatX + 48, 249)
  c.lineTo(boatX + 8, 249)
  c.closePath()
  c.fill()
  c.fillStyle = '#143545'
  c.fillRect(boatX + 18, 222, 22, 14)
  c.fillStyle = 'rgba(253,230,138,0.85)'
  c.fillRect(boatX + 24, 226, 5, 4)

  // 漂浮物 + AI 检测框
  const dx = ((t * 7) % 820) - 90
  const dy = 196 + Math.sin(t * 0.8) * 6
  c.fillStyle = 'rgba(240,244,248,0.9)'
  c.beginPath()
  c.arc(dx, dy, 5, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = 'rgba(251,146,60,0.9)'
  c.beginPath()
  c.arc(dx + 10, dy + 4, 4, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = 'rgba(226,232,240,0.75)'
  c.beginPath()
  c.arc(dx + 4, dy + 9, 3, 0, Math.PI * 2)
  c.fill()
  drawTag(c, dx - 18, dy - 16, 52, 40, '漂浮物 · 置信度 0.92', '#fbbf24')
}

/* ------------------------- 场景三：化工园区 ------------------------- */
function drawPlant(c: CanvasRenderingContext2D, t: number, d: SceneData): void {
  const sky = c.createLinearGradient(0, 0, 0, 255)
  sky.addColorStop(0, '#140f2c')
  sky.addColorStop(0.55, '#3a2140')
  sky.addColorStop(1, '#7a3d36')
  c.fillStyle = sky
  c.fillRect(0, 0, W, 255)

  const hg = c.createRadialGradient(320, 255, 0, 320, 255, 310)
  hg.addColorStop(0, 'rgba(255,140,80,0.3)')
  hg.addColorStop(1, 'rgba(255,140,80,0)')
  c.fillStyle = hg
  c.fillRect(0, 60, W, 200)

  // 远处储罐剪影
  for (const tk of d.tanks) {
    const x = ((tk.x + t * 2) % 760) - 60
    c.fillStyle = '#170f29'
    c.fillRect(x, 252 - tk.h, tk.w, tk.h)
    c.beginPath()
    c.ellipse(x + tk.w / 2, 252 - tk.h, tk.w / 2, 7, 0, 0, Math.PI * 2)
    c.fill()
  }

  // 烟囱 + 烟雾
  const stacks = [
    { x: 150, h: 186, w: 18 },
    { x: 452, h: 214, w: 22 },
  ]
  for (const s of stacks) {
    for (let i = 0; i < 9; i++) {
      const prog = (t * 0.16 + i / 9) % 1
      const sy = 252 - s.h - prog * 112
      const sx = s.x + s.w / 2 + Math.sin(prog * 5 + t * 0.6 + i) * 14 + prog * 44
      const r = 8 + prog * 26
      c.fillStyle = `rgba(196,196,216,${0.16 * (1 - prog)})`
      c.beginPath()
      c.arc(sx, sy, r, 0, Math.PI * 2)
      c.fill()
    }
    c.fillStyle = '#1b1230'
    c.fillRect(s.x, 252 - s.h, s.w, s.h)
    c.fillStyle = 'rgba(255,255,255,0.1)'
    c.fillRect(s.x, 252 - s.h + 46, s.w, 6)
    c.fillRect(s.x, 252 - s.h + 96, s.w, 6)
    const bl = 0.3 + 0.7 * Math.abs(Math.sin(t * 2.4 + s.x))
    c.fillStyle = `rgba(255,96,80,${bl})`
    c.beginPath()
    c.arc(s.x + s.w / 2, 252 - s.h - 4, 3, 0, Math.PI * 2)
    c.fill()
  }

  // 火炬
  const fx = 560
  c.fillStyle = '#171029'
  c.fillRect(fx, 152, 10, 108)
  const fl = 0.78 + Math.sin(t * 9) * 0.14 + Math.sin(t * 23) * 0.08
  const fg = c.createRadialGradient(fx + 5, 148, 0, fx + 5, 148, 36 * fl)
  fg.addColorStop(0, 'rgba(255,240,190,0.95)')
  fg.addColorStop(0.35, 'rgba(255,150,60,0.72)')
  fg.addColorStop(1, 'rgba(255,90,40,0)')
  c.fillStyle = fg
  c.beginPath()
  c.arc(fx + 5, 148, 36 * fl, 0, Math.PI * 2)
  c.fill()

  // 厂房与灯光
  c.fillStyle = '#150f28'
  c.fillRect(36, 210, 296, 52)
  c.fillStyle = 'rgba(255,196,110,0.78)'
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 10; i++) {
      if ((i + r) % 4 !== 3) c.fillRect(52 + i * 27, 221 + r * 17, 14, 8)
    }
  }

  // 管廊
  c.strokeStyle = 'rgba(10,8,20,0.92)'
  c.lineWidth = 5
  c.beginPath()
  c.moveTo(0, 278)
  c.lineTo(W, 278)
  c.stroke()
  c.lineWidth = 3
  c.beginPath()
  c.moveTo(200, 278)
  c.lineTo(200, 302)
  c.moveTo(420, 278)
  c.lineTo(420, 302)
  c.stroke()

  // 地面
  const gg = c.createLinearGradient(0, 262, 0, H)
  gg.addColorStop(0, '#0d0a18')
  gg.addColorStop(1, '#070510')
  c.fillStyle = gg
  c.fillRect(0, 262, W, H - 262)

  // 近景储罐 + 检测框
  const tx = 456
  const ty = 200
  c.fillStyle = '#241a35'
  roundRect(c, tx, ty, 100, 122, 10)
  c.fill()
  c.fillStyle = 'rgba(251,191,36,0.22)'
  c.fillRect(tx, ty + 22, 100, 5)
  c.fillStyle = '#0f0b1c'
  c.fillRect(tx - 6, ty - 5, 112, 10)
  c.fillStyle = 'rgba(253,230,138,0.5)'
  c.fillRect(tx + 42, ty + 56, 16, 10)
  drawTag(c, tx - 10, ty - 12, 120, 140, '储罐 A-03 · 温度 31℃', '#fbbf24')
}

/* ------------------------- 场景四：城市道路 ------------------------- */
function drawCity(c: CanvasRenderingContext2D, t: number, d: SceneData): void {
  const sky = c.createLinearGradient(0, 0, 0, 305)
  sky.addColorStop(0, '#050d1c')
  sky.addColorStop(0.6, '#0d2138')
  sky.addColorStop(1, '#1b3a55')
  c.fillStyle = sky
  c.fillRect(0, 0, W, 305)

  // 星空与月亮
  for (const s of d.stars) {
    const a = 0.3 + 0.5 * Math.abs(Math.sin(t * 0.9 + s.ph))
    c.fillStyle = `rgba(200,228,255,${a})`
    c.fillRect(s.x, s.y, s.r, s.r)
  }
  const mg = c.createRadialGradient(526, 58, 0, 526, 58, 74)
  mg.addColorStop(0, 'rgba(190,225,255,0.45)')
  mg.addColorStop(1, 'rgba(190,225,255,0)')
  c.fillStyle = mg
  c.fillRect(432, 0, 190, 150)
  c.fillStyle = '#dbeafe'
  c.beginPath()
  c.arc(526, 58, 13, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = '#0d2138'
  c.beginPath()
  c.arc(532, 53, 12, 0, Math.PI * 2)
  c.fill()

  // 楼群
  for (const b of d.buildings) {
    const x = ((((b.x - t * 2.5) % 760) + 760) % 760) - 60
    const y = 300 - b.h
    const bg = c.createLinearGradient(0, y, 0, 300)
    bg.addColorStop(0, '#14304c')
    bg.addColorStop(1, '#0a1a2e')
    c.fillStyle = bg
    c.fillRect(x, y, b.w, b.h)
    c.fillStyle = 'rgba(34,211,238,0.55)'
    c.fillRect(x, y, b.w, 2)
    const cols = Math.floor(b.w / 12)
    const rows = Math.floor(b.h / 14)
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const idx = r * cols + k
        if (b.wins[idx % b.wins.length] > 0.44) {
          const dim = Math.sin(t * 1.4 + idx * 1.7 + b.x) > 0.93 ? 0.25 : 0.62
          c.fillStyle = `rgba(253,214,120,${dim})`
          c.fillRect(x + 4 + k * 12, y + 8 + r * 14, 5, 7)
        }
      }
    }
  }

  // 道路
  const roadTop = 296
  const rg = c.createLinearGradient(0, roadTop, 0, H)
  rg.addColorStop(0, '#0c1b2d')
  rg.addColorStop(1, '#060f1a')
  c.fillStyle = rg
  c.fillRect(0, roadTop, W, H - roadTop)
  c.fillStyle = 'rgba(148,180,215,0.28)'
  c.fillRect(0, roadTop, W, 2)

  // 车道虚线
  c.fillStyle = 'rgba(226,240,255,0.38)'
  const laneOff = (t * 170) % 80
  for (let x = -laneOff; x < 700; x += 80) c.fillRect(x, 332, 38, 3)

  // 车流光轨
  for (let i = 0; i < 4; i++) {
    const dir = i % 2 === 0 ? 1 : -1
    const speed = 170 + i * 46
    const raw = (t * speed + i * 230) % 880
    const x = dir === 1 ? raw - 120 : 760 - raw
    const y = 309 + i * 9
    const len = 46 + i * 16
    const lg = c.createLinearGradient(dir === 1 ? x - len : x, 0, dir === 1 ? x : x + len, 0)
    if (dir === 1) {
      lg.addColorStop(0, 'rgba(255,244,214,0)')
      lg.addColorStop(1, 'rgba(255,244,214,0.85)')
      c.fillStyle = lg
      c.fillRect(x - len, y, len, 3)
    } else {
      lg.addColorStop(0, 'rgba(255,96,96,0.8)')
      lg.addColorStop(1, 'rgba(255,96,96,0)')
      c.fillStyle = lg
      c.fillRect(x, y, len, 3)
    }
  }

  // 巡检目标车辆 + 检测框
  const carX = ((t * 116) % 900) - 130
  const cy = 318
  c.fillStyle = '#1c3a57'
  roundRect(c, carX, cy - 12, 52, 22, 5)
  c.fill()
  c.fillStyle = '#2a527a'
  roundRect(c, carX + 12, cy - 21, 26, 13, 4)
  c.fill()
  c.fillStyle = 'rgba(255,246,205,0.95)'
  c.fillRect(carX + 47, cy - 6, 6, 5)
  c.fillStyle = 'rgba(255,90,90,0.9)'
  c.fillRect(carX - 2, cy - 6, 4, 5)
  drawTag(c, carX - 12, cy - 34, 78, 48, '车辆 · 42 km/h', '#22d3ee')
}

function draw(): void {
  if (!ctx || !data) return
  ctx.clearRect(0, 0, W, H)
  switch (props.feed.theme) {
    case 'power':
      drawPower(ctx, time, data)
      break
    case 'river':
      drawRiver(ctx, time, data)
      break
    case 'plant':
      drawPlant(ctx, time, data)
      break
    default:
      drawCity(ctx, time, data)
  }
  drawPost(ctx)
}

function frame(now: number): void {
  raf = requestAnimationFrame(frame)
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
  last = now
  time += dt
  draw()
}

function start(): void {
  cancelAnimationFrame(raf)
  last = performance.now()
  raf = requestAnimationFrame(frame)
}

function stop(): void {
  cancelAnimationFrame(raf)
  raf = 0
}

onMounted(() => {
  const canvas = canvasRef.value
  if (!canvas) return
  ctx = canvas.getContext('2d')
  data = buildData(`${props.feed.id}-${props.feed.theme}`)
  draw()
  if (!props.paused) start()
})

watch(
  () => props.paused,
  (p) => {
    if (p) stop()
    else start()
  },
)

onBeforeUnmount(stop)

defineExpose({
  capture: (): string | null => {
    if (!canvasRef.value) return null
    if (ctx && data) draw()
    return canvasRef.value.toDataURL('image/png')
  },
})
</script>

<template>
  <div class="sim-feed" :class="[`theme-${feed.theme}`, { paused }]">
    <canvas ref="canvasRef" :width="W" :height="H" />
    <div class="fx-scan" />
    <i class="corner c-tl" /><i class="corner c-tr" /><i class="corner c-bl" /><i class="corner c-br" />

    <div class="ov ov-tl">
      <span class="live"><i class="live-dot" />LIVE</span>
      <span class="proto" :class="feed.protocol.toLowerCase()">{{ feed.protocol }}</span>
      <span class="cam mono">{{ feed.device }}</span>
    </div>
    <div class="ov ov-tr mono">
      <span>{{ feed.resolution }}</span>
      <span>{{ feed.bitrate }}</span>
    </div>
    <div class="ov ov-bl">
      <span class="ai-chip"><i />AI 目标检测中</span>
    </div>
    <div class="ov ov-br mono">
      <span>时延 {{ feed.latency }}</span>
    </div>

    <div v-if="paused" class="paused-mask">
      <div class="pm-icon"><Icon name="pause" :size="20" /></div>
      <span>画面已暂停</span>
    </div>
  </div>
</template>

<style scoped>
.sim-feed {
  position: relative;
  width: 100%;
  height: 100%;
  background: #050b14;
  overflow: hidden;
  border-radius: var(--radius);
}
.sim-feed canvas {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}

.fx-scan {
  position: absolute;
  left: 0;
  right: 0;
  top: -80px;
  height: 70px;
  background: linear-gradient(180deg, transparent, rgba(125, 211, 252, 0.06), transparent);
  animation: scan-y calc(6.5s * var(--site-motion, 1)) linear infinite;
  pointer-events: none;
}
@keyframes scan-y {
  to {
    transform: translateY(520px);
  }
}
.paused .fx-scan {
  animation-play-state: paused;
  opacity: 0.3;
}

.corner {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 2px solid rgba(226, 240, 255, 0.42);
  pointer-events: none;
}
.c-tl {
  left: 5px;
  top: 5px;
  border-right: none;
  border-bottom: none;
}
.c-tr {
  right: 5px;
  top: 5px;
  border-left: none;
  border-bottom: none;
}
.c-bl {
  left: 5px;
  bottom: 5px;
  border-right: none;
  border-top: none;
}
.c-br {
  right: 5px;
  bottom: 5px;
  border-left: none;
  border-top: none;
}

.ov {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 5px;
  z-index: 2;
  pointer-events: none;
  font-size: calc(10.5px * var(--site-type, 1));
  line-height: 1;
  color: #dbeafe;
}
.ov > span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px;
  border-radius: 4px;
  background: rgba(4, 12, 24, 0.58);
  border: 1px solid rgba(148, 197, 255, 0.14);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
  white-space: nowrap;
}
.ov-tl {
  left: 12px;
  top: 11px;
}
.ov-tr {
  right: 12px;
  top: 11px;
  color: #cfe3fa;
  letter-spacing: 0.3px;
}
.ov-bl {
  left: 12px;
  bottom: 13px;
}
.ov-br {
  right: 12px;
  bottom: 13px;
  color: #cfe3fa;
}
.live {
  color: #fecaca;
  font-weight: 700;
  letter-spacing: 0.6px;
}
.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #f87171;
  box-shadow: 0 0 6px #f87171;
  animation: live-blink calc(1.2s * var(--site-motion, 1)) steps(2, start) infinite;
}
@keyframes live-blink {
  50% {
    opacity: 0.2;
  }
}
.proto {
  font-weight: 700;
  font-family: var(--mono);
  letter-spacing: 0.4px;
}
.proto.flv {
  color: #67e8f9;
  border-color: rgba(34, 211, 238, 0.4);
  background: rgba(8, 51, 68, 0.55);
}
.proto.hls {
  color: #fde68a;
  border-color: rgba(251, 191, 36, 0.4);
  background: rgba(69, 44, 8, 0.5);
}
.cam {
  color: #b9d3ef;
}
.ai-chip {
  color: #a7f3d0;
}
.ai-chip i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 6px #34d399;
  animation: live-blink calc(1.8s * var(--site-motion, 1)) infinite;
}

.paused-mask {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: rgba(4, 10, 20, 0.52);
  color: #e2f1ff;
  font-size: calc(12.5px * var(--site-type, 1));
  letter-spacing: 1px;
  pointer-events: none;
}
.pm-icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(8, 18, 34, 0.82);
  border: 1px solid rgba(148, 197, 255, 0.35);
}
</style>
