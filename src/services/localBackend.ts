import type {
  Alarm,
  AnalyticsPayload,
  AnalyticsRange,
  CreateTaskPayload,
  OverviewPayload,
  ServerMsg,
  Task,
  TaskAction,
  VideoFeed,
} from '@shared/types'
import type { ChatTurn } from './ai'

/**
 * 生产静态部署时无 Node 服务：直接复用 mock 引擎在浏览器内运行，
 * 与开发期 Vite 插件提供相同的 REST / 遥测 / AI 流式行为。
 */
export const useLocalRuntime = import.meta.env.PROD

interface LocalRuntime {
  engine: (typeof import('../../mock/engine'))['engine']
  VIDEOS: (typeof import('../../mock/data'))['VIDEOS']
  buildAIReply: (typeof import('../../mock/ai'))['buildAIReply']
}

let runtimePromise: Promise<LocalRuntime> | null = null

export function loadLocalRuntime(): Promise<LocalRuntime> {
  if (!runtimePromise) {
    runtimePromise = Promise.all([
      import('../../mock/engine'),
      import('../../mock/data'),
      import('../../mock/ai'),
    ]).then(([engineMod, dataMod, aiMod]) => ({
      engine: engineMod.engine,
      VIDEOS: dataMod.VIDEOS,
      buildAIReply: aiMod.buildAIReply,
    }))
  }
  return runtimePromise
}

async function withRuntime<T>(fn: (rt: LocalRuntime) => T): Promise<T> {
  const rt = await loadLocalRuntime()
  try {
    return fn(rt)
  } catch (err) {
    const e = err as { status?: number; message?: string }
    const error = new Error(e.message ?? '服务内部错误') as Error & { status?: number }
    error.status = e.status ?? 500
    throw error
  }
}

export function localGetOverview(): Promise<OverviewPayload> {
  return withRuntime((rt) => rt.engine.overview())
}

export function localGetAnalytics(range: AnalyticsRange): Promise<AnalyticsPayload> {
  return withRuntime((rt) => rt.engine.analytics(range))
}

export function localGetVideos(): Promise<VideoFeed[]> {
  return withRuntime((rt) => rt.VIDEOS)
}

export function localCreateTask(payload: CreateTaskPayload): Promise<Task> {
  return withRuntime((rt) => rt.engine.createTask(payload))
}

export function localUpdateTask(id: string, action: TaskAction): Promise<Task> {
  return withRuntime((rt) => rt.engine.patchTask(id, action))
}

export function localAckAlarm(id: string): Promise<Alarm> {
  return withRuntime((rt) => rt.engine.ackAlarm(id))
}

export async function startLocalTelemetry(onMsg: (msg: ServerMsg) => void): Promise<void> {
  const rt = await loadLocalRuntime()
  rt.engine.start(onMsg)
  onMsg(rt.engine.snapshot())
}

function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError')
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    let timer = 0
    const onAbort = (): void => {
      window.clearTimeout(timer)
      reject(abortError())
    }
    timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export async function localStreamChat(
  messages: ChatTurn[],
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const rt = await loadLocalRuntime()
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')
  const reply = rt.buildAIReply(String(lastUser?.content ?? ''), {
    kpis: rt.engine.overview().kpis,
    drones: rt.engine.getDrones(),
    tasks: rt.engine.getTasks(),
    alarms: rt.engine.getAlarms(),
  })

  let i = 0
  while (i < reply.length) {
    if (signal?.aborted) throw abortError()
    const size = 2 + Math.floor(Math.random() * 5)
    onDelta(reply.slice(i, i + size))
    i += size
    await sleep(16 + Math.random() * 26, signal)
  }
}
