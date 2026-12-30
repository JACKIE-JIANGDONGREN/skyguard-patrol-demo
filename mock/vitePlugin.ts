import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import type { Plugin } from 'vite'
import { WebSocketServer, type WebSocket } from 'ws'
import type { AnalyticsRange, ClientMsg, ServerMsg, TaskAction } from '../shared/types'
import { VIDEOS } from './data.ts'
import { HttpError, engine } from './engine.ts'
import { buildAIReply } from './ai.ts'

interface MiddlewareApp {
  use: (handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer))
  }
  if (chunks.length === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf-8')) as Record<string, unknown>
  } catch {
    throw new HttpError(400, '请求体不是合法的 JSON')
  }
}

/** 以流式分片的方式输出文本，模拟大模型逐字生成效果 */
async function streamText(res: ServerResponse, text: string): Promise<void> {
  res.statusCode = 200
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  let aborted = false
  res.on('close', () => {
    if (!res.writableEnded) aborted = true
  })

  let i = 0
  while (i < text.length && !aborted) {
    const size = 2 + Math.floor(Math.random() * 5)
    const chunk = text.slice(i, i + size)
    i += size
    if (!res.write(chunk)) {
      await new Promise<void>((resolve) => res.once('drain', resolve))
    }
    await sleep(16 + Math.random() * 26)
  }
  if (!res.writableEnded) res.end()
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const method = req.method ?? 'GET'
  const path = url.pathname

  if (method === 'GET' && path === '/api/snapshot') return sendJson(res, 200, engine.snapshot())
  if (method === 'GET' && path === '/api/overview') return sendJson(res, 200, engine.overview())
  if (method === 'GET' && path === '/api/drones') return sendJson(res, 200, engine.getDrones())
  if (method === 'GET' && path === '/api/tasks') return sendJson(res, 200, engine.getTasks())
  if (method === 'GET' && path === '/api/alarms') return sendJson(res, 200, engine.getAlarms())
  if (method === 'GET' && path === '/api/routes') return sendJson(res, 200, engine.getRoutes())
  if (method === 'GET' && path === '/api/videos') return sendJson(res, 200, VIDEOS)

  if (method === 'GET' && path === '/api/analytics') {
    const raw = url.searchParams.get('range') ?? 'week'
    const range: AnalyticsRange = raw === 'day' || raw === 'month' ? raw : 'week'
    return sendJson(res, 200, engine.analytics(range))
  }

  if (method === 'POST' && path === '/api/tasks') {
    const body = await readBody(req)
    const task = engine.createTask({
      name: String(body.name ?? ''),
      type: String(body.type ?? '综合巡检'),
      routeId: String(body.routeId ?? ''),
      droneId: body.droneId ? String(body.droneId) : null,
      priority: body.priority === 'high' || body.priority === 'low' ? body.priority : 'medium',
      distanceKm: typeof body.distanceKm === 'number' ? body.distanceKm : undefined,
    })
    return sendJson(res, 201, task)
  }

  const taskMatch = path.match(/^\/api\/tasks\/([^/]+)$/)
  if (method === 'PATCH' && taskMatch) {
    const body = await readBody(req)
    const action = String(body.status ?? '')
    if (!['running', 'paused', 'completed', 'cancelled'].includes(action)) {
      throw new HttpError(400, '不支持的任务状态')
    }
    const task = engine.patchTask(decodeURIComponent(taskMatch[1]), action as TaskAction)
    return sendJson(res, 200, task)
  }

  const ackMatch = path.match(/^\/api\/alarms\/([^/]+)\/ack$/)
  if (method === 'POST' && ackMatch) {
    return sendJson(res, 200, engine.ackAlarm(decodeURIComponent(ackMatch[1])))
  }

  if (method === 'POST' && path === '/api/ai/chat') {
    const body = await readBody(req)
    const messages = Array.isArray(body.messages) ? (body.messages as { role?: string; content?: string }[]) : []
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')
    const reply = buildAIReply(String(lastUser?.content ?? ''), {
      kpis: engine.overview().kpis,
      drones: engine.getDrones(),
      tasks: engine.getTasks(),
      alarms: engine.getAlarms(),
    })
    return streamText(res, reply)
  }

  throw new HttpError(404, `接口不存在：${method} ${path}`)
}

/**
 * 将 Mock API（REST）与实时遥测 WebSocket 挂载到 Vite Dev Server / Preview Server 上，
 * 因此只需 `npm run dev` 或 `npm run preview` 即可完整体验，无需单独启动后端进程。
 */
function attachMock(middlewares: MiddlewareApp, httpServer: Server | null): void {
  const wss = new WebSocketServer({ noServer: true })

  const broadcast = (msg: ServerMsg): void => {
    const data = JSON.stringify(msg)
    for (const client of wss.clients) {
      if (client.readyState === 1) client.send(data)
    }
  }
  engine.start(broadcast)

  if (httpServer) {
    httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const pathname = (req.url ?? '').split('?')[0]
      if (pathname !== '/ws/telemetry') return
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req)
      })
    })
  }

  wss.on('connection', (ws: WebSocket) => {
    ws.send(JSON.stringify(engine.snapshot()))
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientMsg
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', t: msg.t }))
        }
      } catch {
        /* 忽略非法消息 */
      }
    })
  })

  middlewares.use((req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith('/api/')) return next()
    handleApi(req, res, url).catch((err: unknown) => {
      const status = err instanceof HttpError ? err.status : 500
      if (status >= 500) console.error('[skyguard-mock] API error:', err)
      const message = err instanceof Error ? err.message : '服务内部错误'
      if (!res.headersSent) sendJson(res, status, { error: message })
      else if (!res.writableEnded) res.end()
    })
  })
}

export function mockServerPlugin(): Plugin {
  return {
    name: 'skyguard-mock-server',
    configureServer(server) {
      attachMock(server.middlewares as unknown as MiddlewareApp, (server.httpServer as unknown as Server | null) ?? null)
    },
    configurePreviewServer(server) {
      attachMock(server.middlewares as unknown as MiddlewareApp, (server.httpServer as unknown as Server | null) ?? null)
    },
  }
}
