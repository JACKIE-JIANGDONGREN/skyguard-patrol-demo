import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  Alarm,
  ClientMsg,
  CreateTaskPayload,
  Drone,
  GeoFence,
  Nest,
  PatrolRoute,
  ServerMsg,
  Task,
  TaskAction,
} from '@shared/types'
import { api } from '@/services/api'
import { startLocalTelemetry, useLocalRuntime } from '@/services/localBackend'

export type ConnState = 'connecting' | 'online' | 'offline'

export const useFleetStore = defineStore('fleet', () => {
  const drones = ref<Drone[]>([])
  const tasks = ref<Task[]>([])
  const alarms = ref<Alarm[]>([])
  const routes = ref<PatrolRoute[]>([])
  const fences = ref<GeoFence[]>([])
  const nests = ref<Nest[]>([])
  const conn = ref<ConnState>('connecting')
  const latency = ref(0)
  const lastFrameAt = ref(0)
  const selectedId = ref<string | null>(null)

  let ws: WebSocket | null = null
  let pingTimer: number | null = null
  let reconnectTimer: number | null = null
  let attempts = 0
  let started = false

  const selectedDrone = computed(() => drones.value.find((d) => d.id === selectedId.value) ?? null)
  const onlineCount = computed(() => drones.value.filter((d) => d.status !== 'offline').length)
  const activeTasks = computed(() => tasks.value.filter((t) => t.status === 'running').length)
  const unhandledAlarms = computed(() => alarms.value.filter((a) => !a.handled))
  const criticalUnhandled = computed(() => unhandledAlarms.value.filter((a) => a.level === 'critical'))

  function taskById(id: string | null): Task | null {
    if (!id) return null
    return tasks.value.find((t) => t.id === id) ?? null
  }

  function handle(msg: ServerMsg): void {
    switch (msg.type) {
      case 'snapshot':
        drones.value = msg.drones
        tasks.value = msg.tasks
        alarms.value = msg.alarms
        routes.value = msg.routes
        fences.value = msg.fences
        nests.value = msg.nests
        lastFrameAt.value = msg.ts
        break
      case 'telemetry':
        drones.value = msg.drones
        lastFrameAt.value = msg.ts
        break
      case 'tasks':
        tasks.value = msg.tasks
        break
      case 'alarms':
        alarms.value = msg.alarms
        break
      case 'pong':
        latency.value = Math.max(0, Math.round(Date.now() - msg.t))
        break
    }
  }

  function sendPing(): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const msg: ClientMsg = { type: 'ping', t: Date.now() }
      ws.send(JSON.stringify(msg))
    }
  }

  function scheduleReconnect(): void {
    if (reconnectTimer) return
    attempts += 1
    const delay = Math.min(8000, 800 * 2 ** Math.min(attempts, 4))
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null
      connect()
    }, delay)
  }

  function connect(): void {
    if (useLocalRuntime) {
      conn.value = 'connecting'
      startLocalTelemetry(handle)
        .then(() => {
          conn.value = 'online'
          latency.value = 1
        })
        .catch(() => {
          conn.value = 'offline'
        })
      return
    }
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return
    conn.value = 'connecting'
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const sock = new WebSocket(`${proto}://${window.location.host}/ws/telemetry`)
    ws = sock

    sock.onopen = () => {
      if (ws !== sock) return
      conn.value = 'online'
      attempts = 0
      sendPing()
      if (pingTimer) window.clearInterval(pingTimer)
      pingTimer = window.setInterval(sendPing, 4000)
    }
    sock.onmessage = (ev) => {
      try {
        handle(JSON.parse(ev.data as string) as ServerMsg)
      } catch {
        /* 忽略非法消息 */
      }
    }
    sock.onclose = () => {
      if (ws !== sock) return
      conn.value = 'offline'
      if (pingTimer) {
        window.clearInterval(pingTimer)
        pingTimer = null
      }
      scheduleReconnect()
    }
    sock.onerror = () => {
      sock.close()
    }
  }

  function init(): void {
    if (started) return
    started = true
    connect()
  }

  function select(id: string | null): void {
    selectedId.value = id
  }

  async function createTask(payload: CreateTaskPayload): Promise<Task> {
    return api.createTask(payload)
  }

  async function updateTask(id: string, action: TaskAction): Promise<Task> {
    return api.updateTask(id, action)
  }

  async function ackAlarm(id: string): Promise<Alarm> {
    return api.ackAlarm(id)
  }

  return {
    drones,
    tasks,
    alarms,
    routes,
    fences,
    nests,
    conn,
    latency,
    lastFrameAt,
    selectedId,
    selectedDrone,
    onlineCount,
    activeTasks,
    unhandledAlarms,
    criticalUnhandled,
    taskById,
    init,
    select,
    createTask,
    updateTask,
    ackAlarm,
  }
})
