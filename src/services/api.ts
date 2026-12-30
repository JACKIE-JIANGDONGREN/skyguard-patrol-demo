import type {
  Alarm,
  AnalyticsPayload,
  AnalyticsRange,
  CreateTaskPayload,
  OverviewPayload,
  Task,
  TaskAction,
  VideoFeed,
} from '@shared/types'
import {
  localAckAlarm,
  localCreateTask,
  localGetAnalytics,
  localGetOverview,
  localGetVideos,
  localUpdateTask,
  useLocalRuntime,
} from './localBackend'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      ...options,
      headers: {
        ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options?.headers ?? {}),
      },
    })
  } catch {
    throw new ApiError(0, '无法连接 Mock 服务，请通过 npm run dev 或 npm run preview 启动项目')
  }
  if (!res.ok) {
    let message = `请求失败（HTTP ${res.status}）`
    try {
      const data = (await res.json()) as { error?: string }
      if (data.error) message = data.error
    } catch {
      /* 保持默认错误信息 */
    }
    throw new ApiError(res.status, message)
  }
  return (await res.json()) as T
}

export const api = {
  getOverview: () =>
    useLocalRuntime ? localGetOverview() : request<OverviewPayload>('/api/overview'),
  getAnalytics: (range: AnalyticsRange) =>
    useLocalRuntime ? localGetAnalytics(range) : request<AnalyticsPayload>(`/api/analytics?range=${range}`),
  getVideos: () => (useLocalRuntime ? localGetVideos() : request<VideoFeed[]>('/api/videos')),
  createTask: (payload: CreateTaskPayload) =>
    useLocalRuntime
      ? localCreateTask(payload)
      : request<Task>('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  updateTask: (id: string, action: TaskAction) =>
    useLocalRuntime
      ? localUpdateTask(id, action)
      : request<Task>(`/api/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status: action }) }),
  ackAlarm: (id: string) =>
    useLocalRuntime
      ? localAckAlarm(id)
      : request<Alarm>(`/api/alarms/${encodeURIComponent(id)}/ack`, { method: 'POST' }),
}
