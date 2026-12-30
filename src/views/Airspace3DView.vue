<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Drone, DroneStatus } from '@shared/types'
import { useFleetStore } from '@/stores/fleet'
import { DRONE_STATUS, DRONE_STATUS_ORDER } from '@/utils/labels'
import Panel from '@/components/base/Panel.vue'
import Icon from '@/components/base/Icon.vue'

const fleet = useFleetStore()
const stageRef = ref<HTMLDivElement>()
const webglError = ref('')
const autoRotate = ref(true)

const legendItems = DRONE_STATUS_ORDER.map((key) => ({ key, ...DRONE_STATUS[key] }))

const selected = computed(() => fleet.selectedDrone)
const selectedStatus = computed(() => (selected.value ? DRONE_STATUS[selected.value.status] : null))
const selectedTask = computed(() => fleet.taskById(selected.value?.taskId ?? null))
const batteryColor = computed(() => {
  const b = selected.value?.battery ?? 0
  return b >= 50 ? '#34d399' : b >= 25 ? '#fbbf24' : '#f87171'
})

/* ------------------------- 坐标映射（世界 1000×620 → 3D 100×62） ------------------------- */
const S = 0.1
const gx = (wx: number): number => (wx - 500) * S
const gz = (wy: number): number => (wy - 310) * S
const at = (wx: number, wy: number, y: number): THREE.Vector3 => new THREE.Vector3(gx(wx), y, gz(wy))

interface DroneView {
  group: THREE.Group
  body: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  beam: THREE.Line
  beamGeo: THREE.BufferGeometry
  beamMat: THREE.LineBasicMaterial
  ring: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  target: THREE.Vector3
  status: DroneStatus
}

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let controls: OrbitControls | null = null
let ro: ResizeObserver | null = null
let raf = 0
let lastT = 0
let droneGroup: THREE.Group | null = null
let routeGroup: THREE.Group | null = null
let fenceGroup: THREE.Group | null = null
let nestGroup: THREE.Group | null = null
const views = new Map<string, DroneView>()
const bodies: THREE.Mesh[] = []
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
let downPos: { x: number; y: number } | null = null

function clearGroup(group: THREE.Group): void {
  for (const obj of [...group.children]) {
    group.remove(obj)
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else if (mat) mat.dispose()
    })
  }
}

/* ------------------------- 静态环境：地表 / 水系 / 建筑 / 跑道 ------------------------- */
function buildEnvironment(sc: THREE.Scene): void {
  // 地表
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 62),
    new THREE.MeshStandardMaterial({ color: 0x0a1c30, roughness: 0.95, metalness: 0.04 }),
  )
  ground.rotation.x = -Math.PI / 2
  sc.add(ground)

  const grid = new THREE.GridHelper(100, 50, 0x1d527a, 0x102c44)
  grid.position.y = 0.02
  const gridMat = grid.material as THREE.Material
  gridMat.transparent = true
  gridMat.opacity = 0.42
  sc.add(grid)

  // 地表边界光带
  const borderPts = [
    new THREE.Vector3(-50, 0.04, -31),
    new THREE.Vector3(50, 0.04, -31),
    new THREE.Vector3(50, 0.04, 31),
    new THREE.Vector3(-50, 0.04, 31),
    new THREE.Vector3(-50, 0.04, -31),
  ]
  const border = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(borderPts),
    new THREE.LineBasicMaterial({ color: 0x2a7fb8, transparent: true, opacity: 0.5 }),
  )
  sc.add(border)

  // 东湖
  const lakeGeo = new THREE.CircleGeometry(1, 56)
  lakeGeo.rotateX(-Math.PI / 2)
  const lake = new THREE.Mesh(
    lakeGeo,
    new THREE.MeshBasicMaterial({ color: 0x0b3a5a, transparent: true, opacity: 0.92 }),
  )
  lake.scale.set(11.3, 1, 6.8)
  lake.position.set(gx(700), 0.03, gz(470))
  sc.add(lake)
  const lakeInner = new THREE.Mesh(
    lakeGeo,
    new THREE.MeshBasicMaterial({ color: 0x11527a, transparent: true, opacity: 0.45 }),
  )
  lakeInner.scale.set(9.0, 1, 5.0)
  lakeInner.position.set(gx(704), 0.035, gz(470))
  sc.add(lakeInner)

  // 东湖干渠（沿底图河道走向）
  const riverPts: [number, number][] = [
    [420, 52],
    [455, 118],
    [446, 190],
    [470, 246],
    [506, 296],
    [548, 334],
    [586, 372],
    [606, 396],
    [630, 446],
  ]
  const riverCurve = new THREE.CatmullRomCurve3(riverPts.map(([x, y]) => at(x, y, 0.05)), false, 'catmullrom', 0.5)
  const river = new THREE.Mesh(
    new THREE.TubeGeometry(riverCurve, 96, 0.5, 8, false),
    new THREE.MeshBasicMaterial({ color: 0x0d4569, transparent: true, opacity: 0.88 }),
  )
  sc.add(river)

  // 高新园区 / 化工园区 / 变电站建筑
  const parkMat = new THREE.MeshStandardMaterial({
    color: 0x16324f,
    roughness: 0.65,
    metalness: 0.3,
    emissive: 0x0a1f38,
    emissiveIntensity: 0.9,
  })
  const chemMat = new THREE.MeshStandardMaterial({
    color: 0x3a2f24,
    roughness: 0.7,
    metalness: 0.25,
    emissive: 0x2a1c0a,
    emissiveIntensity: 0.8,
  })
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x4c9ada, transparent: true, opacity: 0.42 })
  const edgeMatAmber = new THREE.LineBasicMaterial({ color: 0xd9a441, transparent: true, opacity: 0.38 })

  const blocks: [number, number, number, number, number, boolean][] = [
    // 高新园区
    [222, 236, 44, 28, 1.7, false],
    [274, 228, 38, 44, 3.3, false],
    [322, 238, 46, 26, 1.3, false],
    [224, 280, 34, 40, 2.5, false],
    [270, 288, 52, 30, 1.9, false],
    [332, 276, 34, 44, 3.7, false],
    [302, 326, 40, 20, 1.2, false],
    // 化工园区厂房
    [92, 498, 58, 26, 1.5, true],
    [164, 496, 70, 30, 2.1, true],
    // 变电站
    [346, 124, 20, 16, 0.8, false],
    [372, 132, 14, 12, 1.1, false],
  ]
  for (const [x, y, w, d, h, isChem] of blocks) {
    const geo = new THREE.BoxGeometry(w * S, h, d * S)
    const mesh = new THREE.Mesh(geo, isChem ? chemMat : parkMat)
    mesh.position.set(gx(x + w / 2), h / 2 + 0.02, gz(y + d / 2))
    sc.add(mesh)
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), isChem ? edgeMatAmber : edgeMat)
    edges.position.copy(mesh.position)
    sc.add(edges)
  }

  // 化工园区储罐
  const tankMat = new THREE.MeshStandardMaterial({
    color: 0x6b5638,
    roughness: 0.45,
    metalness: 0.55,
    emissive: 0x3a2810,
    emissiveIntensity: 0.7,
  })
  const tanks: [number, number, number][] = [
    [112, 468, 13],
    [150, 460, 17],
    [192, 476, 12],
    [140, 538, 10],
    [182, 540, 8],
  ]
  for (const [x, y, r] of tanks) {
    const h = 1.1 + r * 0.06
    const geo = new THREE.CylinderGeometry(r * S, r * S, h, 22)
    const mesh = new THREE.Mesh(geo, tankMat)
    mesh.position.set(gx(x), h / 2 + 0.02, gz(y))
    sc.add(mesh)
    const top = new THREE.Mesh(
      new THREE.RingGeometry(r * S * 0.86, r * S, 22),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    )
    top.rotation.x = -Math.PI / 2
    top.position.set(gx(x), h + 0.04, gz(y))
    sc.add(top)
  }

  // 机场跑道
  const runway = new THREE.Mesh(
    new THREE.BoxGeometry(14.4, 0.1, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x24405f, roughness: 0.8, emissive: 0x0c2238, emissiveIntensity: 0.8 }),
  )
  runway.position.set(gx(755), 0.06, gz(142))
  runway.rotation.y = THREE.MathUtils.degToRad(14)
  sc.add(runway)
  const rwLinePts = [new THREE.Vector3(-5.6, 0.14, 0), new THREE.Vector3(5.6, 0.14, 0)]
  const rwLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(rwLinePts),
    new THREE.LineDashedMaterial({ color: 0xdbeafe, dashSize: 0.7, gapSize: 0.5, transparent: true, opacity: 0.65 }),
  )
  rwLine.computeLineDistances()
  rwLine.position.copy(runway.position)
  rwLine.rotation.y = runway.rotation.y
  sc.add(rwLine)

  // 星空
  const starPos: number[] = []
  let seed = 7
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < 260; i++) {
    starPos.push((rnd() - 0.5) * 200, 26 + rnd() * 40, (rnd() - 0.5) * 170)
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3))
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0x9ccfff, size: 0.22, transparent: true, opacity: 0.65, fog: false, sizeAttenuation: true }),
  )
  sc.add(stars)
}

/* ------------------------- 动态要素：航线 / 禁飞区 / 机巢 ------------------------- */
function rebuildDynamic(): void {
  if (!routeGroup || !fenceGroup || !nestGroup) return
  clearGroup(routeGroup)
  clearGroup(fenceGroup)
  clearGroup(nestGroup)

  for (const r of fleet.routes) {
    const curve = new THREE.CatmullRomCurve3(
      r.points.map(([x, y]) => at(x, y, 0.55)),
      r.closed,
      'catmullrom',
      0.5,
    )
    const samples = curve.getPoints(r.closed ? 260 : 180)
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(samples),
      new THREE.LineBasicMaterial({ color: r.color, transparent: true, opacity: 0.85 }),
    )
    routeGroup.add(line)
  }

  for (const f of fleet.fences) {
    const shape = new THREE.Shape(f.points.map(([x, y]) => new THREE.Vector2(gx(x), -gz(y))))
    const prism = new THREE.ExtrudeGeometry(shape, { depth: 2.8, bevelEnabled: false })
    prism.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(
      prism,
      new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.075, side: THREE.DoubleSide, depthWrite: false }),
    )
    mesh.position.y = 0.04
    fenceGroup.add(mesh)
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(prism),
      new THREE.LineBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.55 }),
    )
    edges.position.y = 0.04
    fenceGroup.add(edges)
  }

  for (const n of fleet.nests) {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.95, 0.18, 6),
      new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.5, metalness: 0.4, emissive: 0x0c4a6e, emissiveIntensity: 1 }),
    )
    pad.position.set(gx(n.x), 0.1, gz(n.y))
    nestGroup.add(pad)
    const pillar = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(gx(n.x), 0.2, gz(n.y)),
        new THREE.Vector3(gx(n.x), 2.2, gz(n.y)),
      ]),
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.35 }),
    )
    nestGroup.add(pillar)
  }
}

/* ------------------------- 无人机实例 ------------------------- */
function createView(d: Drone): DroneView {
  const color = DRONE_STATUS[d.status].color
  const group = new THREE.Group()

  const mat = new THREE.MeshBasicMaterial({ color })
  const cone = new THREE.ConeGeometry(0.32, 1.05, 4)
  cone.rotateX(-Math.PI / 2)
  const body = new THREE.Mesh(cone, mat)
  body.userData.droneId = d.id
  group.add(body)

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.045, 6, 40), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.visible = false
  group.add(ring)

  group.position.copy(at(d.x, d.y, 1.1 + d.altitude * 0.024))
  droneGroup?.add(group)

  const beamGeo = new THREE.BufferGeometry()
  beamGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
  const beamMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.38 })
  const beam = new THREE.Line(beamGeo, beamMat)
  beam.frustumCulled = false
  beam.visible = d.status !== 'offline'
  droneGroup?.add(beam)

  bodies.push(body)
  return { group, body, mat, beam, beamGeo, beamMat, ring, ringMat, target: group.position.clone(), status: d.status }
}

function applyStatus(v: DroneView, status: DroneStatus): void {
  const color = DRONE_STATUS[status].color
  v.status = status
  v.mat.color.set(color)
  v.beamMat.color.set(color)
  v.beam.visible = status !== 'offline'
  v.group.scale.setScalar(status === 'offline' ? 0.72 : 1)
}

/* ------------------------- 初始化与渲染循环 ------------------------- */
function init(): void {
  const host = stageRef.value
  if (!host) return

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  } catch {
    webglError.value = '当前环境未启用 WebGL，无法渲染三维空域。可前往「实时监控」查看二维 GIS 态势。'
    return
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x060f1c, 1)
  renderer.domElement.style.position = 'absolute'
  renderer.domElement.style.inset = '0'
  host.insertBefore(renderer.domElement, host.firstChild)

  scene = new THREE.Scene()
  scene.background = new THREE.Color(0x060f1c)
  scene.fog = new THREE.Fog(0x060f1c, 60, 140)

  camera = new THREE.PerspectiveCamera(44, 1, 0.1, 400)
  camera.position.set(26, 25, 30)

  controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, 1.2, 0)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.minDistance = 12
  controls.maxDistance = 88
  controls.maxPolarAngle = Math.PI * 0.47
  controls.autoRotate = autoRotate.value
  controls.autoRotateSpeed = 0.45

  const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x081322, 1.2)
  scene.add(hemi)
  const dir = new THREE.DirectionalLight(0xa5d8ff, 1.5)
  dir.position.set(32, 52, 22)
  scene.add(dir)

  buildEnvironment(scene)

  routeGroup = new THREE.Group()
  fenceGroup = new THREE.Group()
  nestGroup = new THREE.Group()
  droneGroup = new THREE.Group()
  scene.add(routeGroup, fenceGroup, nestGroup, droneGroup)
  rebuildDynamic()

  const resize = (): void => {
    if (!renderer || !camera) return
    const w = host.clientWidth
    const h = host.clientHeight
    if (w < 10 || h < 10) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  resize()
  ro = new ResizeObserver(resize)
  ro.observe(host)

  renderer.domElement.addEventListener('pointerdown', onPointerDown)
  renderer.domElement.addEventListener('pointerup', onPointerUp)

  lastT = performance.now()
  raf = requestAnimationFrame(animate)
}

function animate(now: number): void {
  raf = requestAnimationFrame(animate)
  if (!renderer || !scene || !camera || !controls || !droneGroup) return

  const dt = Math.min(0.12, Math.max(0.001, (now - lastT) / 1000))
  lastT = now
  const k = 1 - Math.exp(-dt * 6)

  for (const d of fleet.drones) {
    let v = views.get(d.id)
    if (!v) {
      v = createView(d)
      views.set(d.id, v)
    }
    v.target.set(gx(d.x), 1.1 + d.altitude * 0.024, gz(d.y))
    const p = v.group.position
    p.lerp(v.target, k)
    v.group.rotation.y = -THREE.MathUtils.degToRad(d.heading)
    if (v.status !== d.status) applyStatus(v, d.status)

    const attr = v.beamGeo.getAttribute('position') as THREE.BufferAttribute
    attr.setXYZ(0, p.x, 0.06, p.z)
    attr.setXYZ(1, p.x, p.y - 0.16, p.z)
    attr.needsUpdate = true

    const isSel = d.id === fleet.selectedId
    v.ring.visible = isSel
    if (isSel) {
      const s = 1 + Math.sin(now * 0.0045) * 0.13
      v.ring.scale.set(s, s, s)
    }
  }

  controls.update()
  renderer.render(scene, camera)
}

/* ------------------------- 交互：拾取 / 视角 ------------------------- */
function onPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return
  downPos = { x: e.clientX, y: e.clientY }
}

function onPointerUp(e: PointerEvent): void {
  if (!downPos || !renderer || !camera) return
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y)
  downPos = null
  if (moved > 6) return

  const rect = renderer.domElement.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObjects(bodies, false)
  const hit = hits[0]?.object
  const id = hit?.userData.droneId as string | undefined
  if (id) fleet.select(id)
}

function focusSelected(): void {
  const d = fleet.selectedDrone
  if (!d || !controls || !camera) return
  const x = gx(d.x)
  const z = gz(d.y)
  controls.target.set(x, 1.6, z)
  camera.position.set(x + 9, 10, z + 12)
  autoRotate.value = false
  controls.update()
}

function resetView(): void {
  if (!controls || !camera) return
  controls.target.set(0, 1.2, 0)
  camera.position.set(26, 25, 30)
  controls.update()
}

watch(autoRotate, (v) => {
  if (controls) controls.autoRotate = v
})

watch(
  () => [fleet.routes.length, fleet.fences.length, fleet.nests.length] as const,
  () => rebuildDynamic(),
)

// 首次进入且未选中任何无人机时，默认聚焦一架飞行作业中的无人机，便于查看底部详情卡片
watch(
  () => fleet.drones.length,
  (n) => {
    if (n === 0 || fleet.selectedId) return
    const first = fleet.drones.find((d) => d.status === 'patrol') ?? fleet.drones[0]
    if (first) fleet.select(first.id)
  },
  { immediate: true },
)

onMounted(init)

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  if (renderer) {
    renderer.domElement.removeEventListener('pointerdown', onPointerDown)
    renderer.domElement.removeEventListener('pointerup', onPointerUp)
    renderer.domElement.remove()
  }
  ro?.disconnect()
  ro = null
  controls?.dispose()
  controls = null
  for (const grp of [droneGroup, routeGroup, fenceGroup, nestGroup]) {
    if (grp) clearGroup(grp)
  }
  const sc = scene
  if (sc) {
    sc.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (mesh.geometry) mesh.geometry.dispose()
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else if (mat) mat.dispose()
    })
  }
  views.clear()
  bodies.length = 0
  renderer?.dispose()
  renderer = null
  scene = null
  camera = null
  droneGroup = null
  routeGroup = null
  fenceGroup = null
  nestGroup = null
})
</script>

<template>
  <div class="air3d">
    <Panel class="stage-panel">
      <div ref="stageRef" class="stage-host">
        <div v-if="webglError" class="fallback">
          <Icon name="cube" :size="34" />
          <div class="fb-title">3D 空域渲染不可用</div>
          <div class="fb-text">{{ webglError }}</div>
          <RouterLink to="/monitor" class="btn sm">前往实时监控（二维 GIS）</RouterLink>
        </div>

        <template v-else>
          <!-- 左上：图例 -->
          <div class="hud hud-tl">
            <div class="hud-title"><span class="panel-tick" />空域图例</div>
            <div class="leg-grid">
              <span v-for="s in legendItems" :key="s.key" class="leg-item">
                <i class="dot" :style="{ background: s.color, boxShadow: `0 0 6px ${s.color}` }" />{{ s.label }}
              </span>
            </div>
            <div class="leg-sep" />
            <div class="leg-grid">
              <span class="leg-item"><i class="dash" />巡检航线</span>
              <span class="leg-item"><i class="zone" />禁飞区</span>
              <span class="leg-item"><i class="nest" />自动机巢</span>
            </div>
          </div>

          <!-- 顶部中间：KPI -->
          <div class="hud hud-tc">
            <div class="chip-stat">
              <span class="k">在线无人机</span>
              <span class="v cyan">{{ fleet.onlineCount }}<em>/ {{ fleet.drones.length }}</em></span>
            </div>
            <div class="chip-stat">
              <span class="k">执行中任务</span>
              <span class="v">{{ fleet.activeTasks }}</span>
            </div>
            <div class="chip-stat">
              <span class="k">巡检航线</span>
              <span class="v">{{ fleet.routes.length }}</span>
            </div>
            <div class="chip-stat">
              <span class="k">禁飞区</span>
              <span class="v red">{{ fleet.fences.length }}</span>
            </div>
          </div>

          <!-- 右上：控制 -->
          <div class="hud hud-tr hud-interactive">
            <button class="hbtn" :class="{ on: autoRotate }" @click="autoRotate = !autoRotate">
              <Icon name="compass" :size="14" />自动巡航
            </button>
            <button class="hbtn" :disabled="!selected" @click="focusSelected">
              <Icon name="locate" :size="14" />定位选中
            </button>
            <button class="hbtn" @click="resetView"><Icon name="refresh" :size="14" />复位视角</button>
          </div>

          <!-- 左下：选中无人机 -->
          <div v-if="selected && selectedStatus" class="hud hud-bl">
            <div class="sel-card">
              <div class="sel-main">
                <div class="sel-name">
                  {{ selected.name }}
                  <span class="mono">{{ selected.id }}</span>
                </div>
                <div class="sel-sub">
                  <span
                    class="badge"
                    :style="{
                      color: selectedStatus.color,
                      background: `${selectedStatus.color}1a`,
                      borderColor: `${selectedStatus.color}40`,
                    }"
                  >
                    <i class="bdot" />{{ selectedStatus.label }}
                  </span>
                  <span>{{ selected.model }}</span>
                </div>
              </div>
              <div class="sel-metrics">
                <div class="sm">
                  <span class="k">电量</span>
                  <span class="v" :style="{ color: batteryColor }">{{ Math.round(selected.battery) }}%</span>
                </div>
                <div class="sm">
                  <span class="k">高度</span>
                  <span class="v">{{ Math.round(selected.altitude) }} m</span>
                </div>
                <div class="sm">
                  <span class="k">速度</span>
                  <span class="v">{{ selected.speed.toFixed(1) }} m/s</span>
                </div>
              </div>
            </div>
            <div v-if="selectedTask" class="sel-task">
              <span class="sel-task-name">{{ selectedTask.name }}</span>
              <div class="progress"><i :style="{ width: `${selectedTask.progress}%` }" /></div>
              <span class="mono">{{ Math.round(selectedTask.progress) }}%</span>
            </div>
          </div>

          <!-- 右下：操作提示 -->
          <div class="hud hud-br">左键旋转 · 滚轮缩放 · 右键平移 · 点击无人机查看详情</div>
        </template>
      </div>
    </Panel>
  </div>
</template>

<style scoped>
.air3d {
  height: 100%;
  min-height: 600px;
}
.stage-panel {
  height: 100%;
  overflow: hidden;
}
.stage-panel :deep(.panel-body) {
  padding: 0;
  border-radius: var(--radius);
  overflow: hidden;
}
.stage-host {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 480px;
  background:
    radial-gradient(900px 420px at 50% 12%, rgba(34, 211, 238, 0.08), transparent 65%),
    radial-gradient(700px 400px at 80% 90%, rgba(76, 141, 255, 0.07), transparent 65%),
    #060f1c;
  overflow: hidden;
}
.stage-host :deep(canvas) {
  cursor: grab;
  outline: none;
}
.stage-host :deep(canvas):active {
  cursor: grabbing;
}

/* HUD 公共 */
.hud {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  color: var(--text-2);
  font-size: calc(12px * var(--site-type, 1));
}
.hud-interactive {
  pointer-events: auto;
}
.hud-tl {
  left: 14px;
  top: 14px;
  padding: 10px 12px;
  border-radius: var(--radius);
  background: rgba(7, 15, 28, 0.76);
  border: 1px solid var(--border);
  backdrop-filter: blur(8px);
  min-width: 176px;
}
.hud-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: calc(12.5px * var(--site-type, 1));
  font-weight: 600;
  color: #dcecff;
  margin-bottom: 8px;
}
.leg-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px 12px;
}
.leg-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-2);
  white-space: nowrap;
}
.leg-item .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
}
.leg-item i.dash {
  width: 14px;
  height: 0;
  border-top: 2px dashed #22d3ee;
  display: inline-block;
}
.leg-item i.zone {
  width: 11px;
  height: 8px;
  border-radius: 2px;
  border: 1px dashed #f87171;
  background: rgba(248, 113, 113, 0.16);
  display: inline-block;
}
.leg-item i.nest {
  width: 8px;
  height: 8px;
  background: #0e7490;
  border: 1px solid #22d3ee;
  transform: rotate(45deg);
  display: inline-block;
}
.leg-sep {
  height: 1px;
  background: var(--border);
  margin: 8px 0;
}

.hud-tc {
  left: 50%;
  top: 14px;
  transform: translateX(-50%);
  display: flex;
  gap: 8px;
}
.chip-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  min-width: 78px;
  padding: 6px 12px 7px;
  border-radius: var(--radius);
  background: rgba(7, 15, 28, 0.76);
  border: 1px solid var(--border);
  backdrop-filter: blur(8px);
}
.chip-stat .k {
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
}
.chip-stat .v {
  font-family: var(--mono);
  font-size: calc(16px * var(--site-type, 1));
  font-weight: 700;
  color: #f0f8ff;
  line-height: 1.2;
}
.chip-stat .v em {
  font-style: normal;
  font-size: calc(10px * var(--site-type, 1));
  font-weight: 400;
  color: var(--text-3);
  margin-left: 3px;
}
.chip-stat .v.cyan {
  color: var(--cyan);
}
.chip-stat .v.red {
  color: #fca5a5;
}

.hud-tr {
  right: 14px;
  top: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.hbtn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 11px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: rgba(7, 15, 28, 0.8);
  color: var(--text-2);
  font-size: calc(12px * var(--site-type, 1));
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
  backdrop-filter: blur(8px);
  white-space: nowrap;
}
.hbtn:hover {
  color: #e6f6ff;
  border-color: var(--border-strong);
}
.hbtn.on {
  color: var(--cyan);
  border-color: rgba(34, 211, 238, 0.5);
  background: rgba(34, 211, 238, 0.12);
}
.hbtn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.hud-bl {
  left: 14px;
  bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 300px;
  max-width: 380px;
}
.sel-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 13px;
  border-radius: var(--radius);
  background: rgba(7, 15, 28, 0.8);
  border: 1px solid var(--border);
  backdrop-filter: blur(8px);
}
.sel-name {
  font-size: calc(13.5px * var(--site-type, 1));
  font-weight: 600;
  color: #f0f8ff;
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.sel-name .mono {
  font-size: calc(10.5px * var(--site-type, 1));
  font-weight: 400;
  color: var(--text-3);
}
.sel-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.sel-metrics {
  display: flex;
  gap: 12px;
}
.sm {
  display: flex;
  flex-direction: column;
  gap: 1px;
  align-items: flex-end;
}
.sm .k {
  font-size: calc(10px * var(--site-type, 1));
  color: var(--text-3);
}
.sm .v {
  font-family: var(--mono);
  font-size: calc(12.5px * var(--site-type, 1));
  font-weight: 600;
  color: #e8f2ff;
  white-space: nowrap;
}
.sel-task {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 12px;
  border-radius: var(--radius-sm);
  background: rgba(7, 15, 28, 0.8);
  border: 1px solid var(--border);
  font-size: calc(11.5px * var(--site-type, 1));
  color: var(--text-2);
  backdrop-filter: blur(8px);
}
.sel-task-name {
  max-width: 170px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #dcecff;
}
.sel-task .progress {
  flex: 1;
}
.sel-task .mono {
  width: 34px;
  text-align: right;
  color: var(--cyan);
}

.hud-br {
  right: 14px;
  bottom: 14px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  padding: 4px 10px;
  border-radius: calc(var(--site-radius) * 0.5833);
  background: rgba(7, 15, 28, 0.66);
  border: 1px solid rgba(86, 150, 255, 0.1);
}

.fallback {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--text-2);
  text-align: center;
  padding: 24px;
}
.fallback .icon {
  color: var(--cyan);
  opacity: 0.7;
}
.fb-title {
  font-size: calc(16px * var(--site-type, 1));
  font-weight: 600;
  color: #e6f2ff;
}
.fb-text {
  font-size: calc(12.5px * var(--site-type, 1));
  color: var(--text-3);
  max-width: 380px;
  line-height: 1.7;
}

@media (max-width: 768px) {
  .air3d {
    height: 100%;
    min-height: 0;
  }
  .stage-host {
    min-height: 0;
  }
  .hud-tc,
  .hud-br {
    display: none;
  }
  .hud-tl {
    left: 8px;
    top: 8px;
    min-width: 0;
    max-width: 168px;
    padding: 7px 9px;
    border-radius: var(--radius-sm);
  }
  .hud-title {
    font-size: 11px;
    margin-bottom: 6px;
    gap: 5px;
  }
  .leg-grid {
    gap: 4px 8px;
  }
  .leg-item {
    font-size: 10px;
    gap: 4px;
  }
  .leg-sep {
    margin: 6px 0;
  }
  .hud-tr {
    right: 8px;
    top: 8px;
    gap: 5px;
  }
  .hbtn {
    height: 32px;
    padding: 0 9px;
    font-size: 11px;
    gap: 4px;
  }
  .hud-bl {
    left: 8px;
    right: 8px;
    bottom: 8px;
    min-width: 0;
    max-width: none;
    gap: 5px;
  }
  .sel-card {
    gap: 8px;
    padding: 8px 10px;
  }
  .sel-name {
    font-size: 12.5px;
  }
  .sel-sub {
    font-size: 10.5px;
  }
  .sel-metrics {
    gap: 10px;
  }
  .sm .v {
    font-size: 12px;
  }
  .sel-task {
    padding: 6px 10px;
    font-size: 11px;
  }
  .sel-task-name {
    max-width: 130px;
  }
}
</style>
