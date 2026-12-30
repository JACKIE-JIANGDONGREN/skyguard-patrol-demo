import { localStreamChat, useLocalRuntime } from './localBackend'

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

/**
 * 以流式方式请求 AI 对话接口（Mock 服务按字符分片返回，模拟大模型逐字输出）。
 * 真实环境只需将 /api/ai/chat 替换为任意大模型网关（SSE / 流式响应）。
 */
export async function streamChat(
  messages: ChatTurn[],
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (useLocalRuntime) return localStreamChat(messages, onDelta, signal)
  let res: Response
  try {
    res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
      signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new Error('无法连接 AI 服务，请确认通过 npm run dev / npm run preview 启动项目')
  }

  if (!res.ok || !res.body) {
    let detail = `HTTP ${res.status}`
    try {
      const data = (await res.json()) as { error?: string }
      if (data.error) detail = data.error
    } catch {
      /* ignore */
    }
    throw new Error(`AI 服务暂不可用（${detail}）`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    const text = decoder.decode(value, { stream: true })
    if (text) onDelta(text)
  }
  const tail = decoder.decode()
  if (tail) onDelta(tail)
}
