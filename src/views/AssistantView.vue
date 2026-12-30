<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { streamChat, type ChatTurn } from '@/services/ai'
import { renderMarkdown } from '@/utils/markdown'
import { useFleetStore } from '@/stores/fleet'
import { useToastStore } from '@/stores/toast'
import Panel from '@/components/base/Panel.vue'
import Icon from '@/components/base/Icon.vue'

interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  streaming?: boolean
  stopped?: boolean
  error?: boolean
  welcome?: boolean
}

const WELCOME = `### 你好，我是 SkyGuard 智能巡检助手

我已接入平台的**实时遥测、巡检任务与告警中心**数据，可以帮你：

- 生成今日巡检报告，并一键导出 Markdown 文件
- 分析当前告警，给出处置优先级与根因判断
- 统计 AI 缺陷识别结果与类型占比
- 评估任务执行进度，预测完成时间
- 诊断机队健康状态，输出调度建议

> 在下方输入问题，或点击左侧提示词模板快速体验。`

const SUGGESTIONS = [
  {
    icon: 'download',
    color: '#22d3ee',
    label: '生成今日巡检报告',
    desc: '汇总巡检概况、异常告警与 AI 研判，支持导出 Markdown',
    prompt: '请生成今日巡检报告',
  },
  {
    icon: 'bell',
    color: '#f87171',
    label: '分析当前告警',
    desc: '未处理告警分级、高频类型与处置优先级',
    prompt: '分析当前告警情况',
  },
  {
    icon: 'alert',
    color: '#fbbf24',
    label: '统计缺陷识别结果',
    desc: '多源载荷识别结果、类型占比与复检建议',
    prompt: '统计缺陷识别结果',
  },
  {
    icon: 'tasks',
    color: '#818cf8',
    label: '评估任务进度',
    desc: '执行中 / 暂停 / 待执行任务与完成时间预测',
    prompt: '评估当前任务进度',
  },
  {
    icon: 'drone',
    color: '#34d399',
    label: '机队状态总览',
    desc: '在线率、电量分布与调度建议',
    prompt: '机队状态总览',
  },
  {
    icon: 'compass',
    color: '#4c8dff',
    label: '优化航线建议',
    desc: '结合禁飞区与告警分布优化航点与高度',
    prompt: '给我一些航线优化建议',
  },
]

const fleet = useFleetStore()
const toast = useToastStore()

const messages = ref<ChatMessage[]>([])
const draft = ref('')
const streaming = ref(false)
const scroller = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLTextAreaElement | null>(null)

let seq = 0
let controller: AbortController | null = null
let stick = true

function makeWelcome(): ChatMessage {
  return { id: ++seq, role: 'assistant', content: WELCOME, welcome: true }
}

messages.value = [makeWelcome()]

/* ------------------------- 左侧上下文 ------------------------- */
const totalKm = computed(() => fleet.tasks.reduce((s, t) => s + t.inspectedKm, 0))
const criticalCount = computed(() => fleet.criticalUnhandled.length)

/* ------------------------- 滚动控制 ------------------------- */
function onScroll(): void {
  const el = scroller.value
  if (!el) return
  stick = el.scrollHeight - el.scrollTop - el.clientHeight < 60
}

async function scrollBottom(): Promise<void> {
  await nextTick()
  const el = scroller.value
  if (el && stick) el.scrollTop = el.scrollHeight
}

/* ------------------------- 发送 / 流式接收 ------------------------- */
async function send(text?: string): Promise<void> {
  const content = (text ?? draft.value).trim()
  if (!content || streaming.value) return
  if (text === undefined) draft.value = ''

  const history: ChatTurn[] = messages.value
    .filter((m) => !m.welcome && !m.error && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content }))
  history.push({ role: 'user', content })

  messages.value.push({ id: ++seq, role: 'user', content })
  messages.value.push({ id: ++seq, role: 'assistant', content: '', streaming: true })
  const reply = messages.value[messages.value.length - 1]

  streaming.value = true
  stick = true
  void scrollBottom()

  const ctrl = new AbortController()
  controller = ctrl
  try {
    await streamChat(
      history,
      (chunk) => {
        reply.content += chunk
        if (stick) void scrollBottom()
      },
      ctrl.signal,
    )
  } catch (err) {
    const e = err as Error
    if (e.name === 'AbortError') {
      reply.stopped = true
      reply.content = reply.content ? `${reply.content}\n\n> 已停止生成` : '> 已停止生成'
    } else {
      reply.error = true
      reply.content = reply.content ? `${reply.content}\n\n> ${e.message}` : `> ${e.message}`
    }
  } finally {
    reply.streaming = false
    streaming.value = false
    controller = null
    void scrollBottom()
  }
}

function stop(): void {
  controller?.abort()
}

function onEnter(e: KeyboardEvent): void {
  if (e.isComposing || e.keyCode === 229) return
  e.preventDefault()
  void send()
}

function clearChat(): void {
  controller?.abort()
  messages.value = [makeWelcome()]
  draft.value = ''
  stick = true
  toast.push('已开启新会话', 'info')
  void nextTick(() => inputRef.value?.focus())
}

/* ------------------------- 消息操作 ------------------------- */
function canDownload(m: ChatMessage): boolean {
  return !m.welcome && (m.content.includes('报告') || m.content.length > 1200)
}

async function copyMessage(m: ChatMessage): Promise<void> {
  try {
    await navigator.clipboard.writeText(m.content)
    toast.push('已复制到剪贴板', 'success')
    return
  } catch {
    /* 非安全上下文或未授权时退化为 execCommand */
  }
  const ta = document.createElement('textarea')
  ta.value = m.content
  ta.style.position = 'fixed'
  ta.style.left = '-9999px'
  ta.style.top = '0'
  document.body.appendChild(ta)
  ta.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  ta.remove()
  if (ok) toast.push('已复制到剪贴板', 'success')
  else toast.push('复制失败，请手动选择文本复制', 'error')
}

function downloadMessage(m: ChatMessage): void {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
  const blob = new Blob([m.content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `SkyGuard-巡检报告-${stamp}.md`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  toast.push('报告已导出为 Markdown 文件', 'success')
}

onMounted(() => {
  void scrollBottom()
  inputRef.value?.focus()
})
onBeforeUnmount(() => {
  controller?.abort()
})
</script>

<template>
  <div class="assistant">
    <!-- 左侧：上下文 + 提示词模板 -->
    <aside class="aside">
      <Panel title="实时数据上下文" sub="自动注入对话">
        <div class="ctx-list">
          <div class="ctx-row">
            <span class="ctx-k"><Icon name="drone" :size="14" />在线无人机</span>
            <span class="ctx-v mono">{{ fleet.onlineCount }}<em>/ {{ fleet.drones.length }} 架</em></span>
          </div>
          <div class="ctx-row">
            <span class="ctx-k"><Icon name="tasks" :size="14" />执行中任务</span>
            <span class="ctx-v mono">{{ fleet.activeTasks }}<em>个</em></span>
          </div>
          <div class="ctx-row">
            <span class="ctx-k"><Icon name="bell" :size="14" />未处理告警</span>
            <span class="ctx-v mono" :class="{ crit: criticalCount > 0 }">
              {{ fleet.unhandledAlarms.length }}<em>条</em>
              <i v-if="criticalCount > 0" class="ctx-crit">严重 {{ criticalCount }}</i>
            </span>
          </div>
          <div class="ctx-row">
            <span class="ctx-k"><Icon name="activity" :size="14" />累计巡检里程</span>
            <span class="ctx-v mono">{{ totalKm.toFixed(1) }}<em>km</em></span>
          </div>
        </div>
        <div class="ctx-foot">
          <i class="pulse-dot" />连接 {{ fleet.conn === 'online' ? '实时' : '重连中' }} · 快照随遥测每秒刷新
        </div>
      </Panel>

      <Panel class="prompt-panel" title="提示词模板" sub="点击即发送">
        <div class="prompt-list">
          <button
            v-for="s in SUGGESTIONS"
            :key="s.label"
            class="prompt-item"
            :disabled="streaming"
            @click="send(s.prompt)"
          >
            <span class="prompt-icon" :style="{ color: s.color, background: `${s.color}1a`, borderColor: `${s.color}33` }">
              <Icon :name="s.icon" :size="15" />
            </span>
            <span class="prompt-main">
              <span class="prompt-label">{{ s.label }}</span>
              <span class="prompt-desc">{{ s.desc }}</span>
            </span>
            <Icon name="send" :size="13" class="prompt-go" />
          </button>
        </div>
      </Panel>

      <div class="model-card">
        <div class="model-head">
          <span class="model-logo"><Icon name="sparkles" :size="15" /></span>
          <b>SkyGuard-LLM</b>
          <span class="model-tag">Mock</span>
          <span class="model-stream"><i />Stream</span>
        </div>
        <p>
          演示环境由本地规则引擎 + 实时业务上下文驱动，逐字流式输出 Markdown；生产环境可将
          <code>/api/ai/chat</code> 替换为任意大模型 SSE 网关。
        </p>
        <div class="model-tags">
          <span>流式输出</span><span>上下文注入</span><span>报告导出</span>
        </div>
      </div>
    </aside>

    <!-- 右侧：对话区 -->
    <Panel class="chat-panel" title="智能对话" :sub="streaming ? 'AI 正在生成…' : `${messages.length} 条消息`">
      <template #action>
        <button class="btn ghost sm" :disabled="streaming && messages.length <= 2" @click="clearChat">
          <Icon name="refresh" :size="13" />清空会话
        </button>
      </template>

      <div class="chat">
        <div ref="scroller" class="chat-scroll" @scroll.passive="onScroll">
          <div class="chat-inner">
            <div v-for="m in messages" :key="m.id" class="msg" :class="m.role === 'user' ? 'msg-user' : 'msg-ai'">
              <div class="msg-avatar" :class="m.role === 'assistant' ? 'ai' : 'me'">
                <Icon v-if="m.role === 'assistant'" name="sparkles" :size="16" />
                <template v-else>我</template>
              </div>

              <div class="msg-main">
                <div class="msg-who">
                  <template v-if="m.role === 'assistant'">
                    <span>SkyGuard 智能助手</span>
                    <span v-if="m.welcome" class="who-tag">已接入实时数据</span>
                    <span v-else-if="m.streaming" class="who-live"><i />生成中</span>
                    <span v-else-if="m.stopped" class="who-stop">已手动停止</span>
                  </template>
                  <template v-else>
                    <span>值班运营员</span>
                  </template>
                </div>

                <template v-if="m.role === 'user'">
                  <div class="user-bubble">{{ m.content }}</div>
                </template>
                <template v-else>
                  <div class="ai-bubble" :class="{ error: m.error, welcome: m.welcome }">
                    <div v-if="m.streaming && !m.content" class="typing">
                      <i /><i /><i /><span>正在结合实时业务数据生成回复…</span>
                    </div>
                    <div v-else class="md" v-html="renderMarkdown(m.content)" />
                    <span v-if="m.streaming && m.content" class="stream-caret" />
                  </div>

                  <div v-if="!m.streaming && !m.welcome && !m.error" class="msg-actions">
                    <button class="btn ghost sm" @click="copyMessage(m)">
                      <Icon name="copy" :size="12" />复制
                    </button>
                    <button v-if="canDownload(m)" class="btn ghost sm" @click="downloadMessage(m)">
                      <Icon name="download" :size="12" />下载 .md
                    </button>
                    <span v-if="m.stopped" class="acts-note">内容不完整，可重新提问</span>
                  </div>
                </template>
              </div>
            </div>
          </div>
        </div>

        <div class="composer">
          <div class="composer-box">
            <textarea
              ref="inputRef"
              v-model="draft"
              class="composer-input"
              rows="2"
              placeholder="输入你的问题，例如：生成今日巡检报告 / 分析当前告警 / 评估任务进度…"
              @keydown.enter.exact="onEnter"
              @keydown.esc="streaming && stop()"
            />
            <button v-if="streaming" class="btn danger send-btn" title="停止生成 (Esc)" @click="stop">
              <Icon name="stop" :size="14" />停止生成
            </button>
            <button v-else class="btn primary send-btn" :disabled="!draft.trim()" @click="send()">
              <Icon name="send" :size="14" />发送
            </button>
          </div>
          <div class="composer-hint">
            <span><kbd>Enter</kbd> 发送 · <kbd>Shift</kbd> + <kbd>Enter</kbd> 换行 · <kbd>Esc</kbd> 停止</span>
            <span>内容由 AI 结合实时数据生成，仅供演示参考</span>
          </div>
        </div>
      </div>
    </Panel>
  </div>
</template>

<style scoped>
.assistant {
  display: grid;
  grid-template-columns: 292px minmax(0, 1fr);
  gap: 14px;
  height: calc(100vh - 60px - 34px);
  min-height: 560px;
}
.aside {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  overflow-y: auto;
  padding-right: 2px;
}
.aside > * {
  flex-shrink: 0;
}
.aside::-webkit-scrollbar {
  width: 4px;
}

/* 上下文 */
.ctx-list {
  display: flex;
  flex-direction: column;
}
.ctx-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 2px;
  border-bottom: 1px dashed rgba(86, 150, 255, 0.12);
}
.ctx-row:last-child {
  border-bottom: none;
}
.ctx-k {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: calc(12.5px * var(--site-type, 1));
  color: var(--text-2);
  white-space: nowrap;
}
.ctx-k .icon {
  color: var(--text-3);
}
.ctx-v {
  font-size: calc(14px * var(--site-type, 1));
  font-weight: 600;
  color: #e6f2ff;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.ctx-v em {
  font-style: normal;
  font-weight: 400;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.ctx-v.crit {
  color: #fca5a5;
}
.ctx-crit {
  font-style: normal;
  font-size: calc(10px * var(--site-type, 1));
  padding: 1px 6px;
  border-radius: 999px;
  color: #fecaca;
  background: rgba(248, 113, 113, 0.16);
  border: 1px solid rgba(248, 113, 113, 0.32);
}
.ctx-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(86, 150, 255, 0.1);
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.pulse-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--green);
  box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.5);
  animation: pulse-ring calc(2s * var(--site-motion, 1)) infinite;
}
@keyframes pulse-ring {
  0% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.5);
  }
  70% {
    box-shadow: 0 0 0 5px rgba(52, 211, 153, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(52, 211, 153, 0);
  }
}

/* 提示词模板 */
.prompt-panel {
  flex-shrink: 0;
}
.prompt-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.prompt-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  text-align: left;
  padding: 8px 9px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(86, 150, 255, 0.12);
  background: rgba(8, 16, 30, 0.45);
  color: inherit;
  cursor: pointer;
  transition: all calc(0.16s * var(--site-motion, 1));
}
.prompt-item:hover:not(:disabled) {
  border-color: rgba(34, 211, 238, 0.38);
  background: rgba(34, 211, 238, 0.07);
  transform: translateX(2px);
}
.prompt-item:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.prompt-icon {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.prompt-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.prompt-label {
  font-size: calc(12.5px * var(--site-type, 1));
  font-weight: 600;
  color: #e2f0ff;
  white-space: nowrap;
}
.prompt-desc {
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.prompt-go {
  color: var(--text-3);
  flex-shrink: 0;
  transition: color calc(0.16s * var(--site-motion, 1)), transform calc(0.16s * var(--site-motion, 1));
}
.prompt-item:hover .prompt-go {
  color: var(--cyan);
  transform: translateX(2px);
}

/* 模型说明 */
.model-card {
  flex-shrink: 0;
  padding: 11px 12px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background:
    radial-gradient(280px 120px at 100% 0%, rgba(129, 140, 248, 0.12), transparent 70%),
    linear-gradient(180deg, rgba(15, 28, 48, 0.9), rgba(9, 18, 33, 0.86));
  font-size: calc(11.5px * var(--site-type, 1));
  line-height: 1.65;
  color: var(--text-2);
}
.model-head {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 5px;
}
.model-head b {
  font-size: calc(12.5px * var(--site-type, 1));
  color: #e8f3ff;
  letter-spacing: 0.2px;
}
.model-logo {
  width: 24px;
  height: 24px;
  border-radius: calc(var(--site-radius) * 0.5833);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #a5f3fc;
  background: linear-gradient(135deg, rgba(34, 211, 238, 0.22), rgba(129, 140, 248, 0.24));
  border: 1px solid rgba(34, 211, 238, 0.3);
}
.model-tag {
  font-size: calc(9.5px * var(--site-type, 1));
  padding: 1px 6px;
  border-radius: 5px;
  color: #c7d2fe;
  background: rgba(129, 140, 248, 0.16);
  border: 1px solid rgba(129, 140, 248, 0.3);
  letter-spacing: 0.4px;
}
.model-stream {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: calc(10px * var(--site-type, 1));
  font-family: var(--mono);
  color: var(--green);
}
.model-stream i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--green);
  box-shadow: 0 0 6px var(--green);
}
.model-card p {
  margin: 0;
}
.model-card code {
  font-family: var(--mono);
  font-size: calc(10.5px * var(--site-type, 1));
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(34, 211, 238, 0.1);
  color: #67e8f9;
}
.model-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 7px;
}
.model-tags span {
  font-size: calc(10px * var(--site-type, 1));
  padding: 1px 7px;
  border-radius: 999px;
  color: var(--text-2);
  background: rgba(86, 150, 255, 0.08);
  border: 1px solid rgba(86, 150, 255, 0.16);
}

/* 对话面板 */
.chat-panel {
  height: 100%;
}
.chat-panel :deep(.panel-body) {
  padding: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.chat-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 20px 8px;
  scroll-behavior: smooth;
}
.chat-inner {
  max-width: 920px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding-bottom: 6px;
}

.msg {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.msg-user {
  flex-direction: row-reverse;
}
.msg-avatar {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 2px;
}
.msg-avatar.ai {
  color: #e0f7ff;
  background: linear-gradient(135deg, #0e7490, #4c8dff);
  box-shadow: 0 0 14px rgba(34, 211, 238, 0.28);
}
.msg-avatar.me {
  color: var(--text-2);
  background: rgba(86, 150, 255, 0.14);
  border: 1px solid var(--border-strong);
  font-size: calc(12px * var(--site-type, 1));
  font-weight: 600;
}
.msg-main {
  min-width: 0;
  max-width: 84%;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.msg-user .msg-main {
  align-items: flex-end;
  max-width: 72%;
}
.msg-who {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
  padding: 0 2px;
}
.who-tag {
  font-size: calc(9.5px * var(--site-type, 1));
  padding: 1px 6px;
  border-radius: 999px;
  color: #a5f3fc;
  background: rgba(34, 211, 238, 0.1);
  border: 1px solid rgba(34, 211, 238, 0.24);
}
.who-live {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--cyan);
  font-family: var(--mono);
  font-size: calc(10.5px * var(--site-type, 1));
}
.who-live i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cyan);
  animation: blink calc(1s * var(--site-motion, 1)) infinite;
}
.who-stop {
  color: var(--amber);
  font-size: calc(10.5px * var(--site-type, 1));
}
@keyframes blink {
  50% {
    opacity: 0.3;
  }
}

.user-bubble {
  padding: 9px 14px;
  border-radius: 12px 4px 12px 12px;
  background: linear-gradient(135deg, rgba(8, 145, 178, 0.3), rgba(37, 99, 235, 0.24));
  border: 1px solid rgba(34, 211, 238, 0.28);
  color: #eaf7ff;
  font-size: calc(13.5px * var(--site-type, 1));
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}
.ai-bubble {
  position: relative;
  padding: 12px 16px;
  border-radius: 4px 12px 12px 12px;
  border: 1px solid var(--border);
  background: rgba(11, 23, 41, 0.72);
  min-width: 0;
}
.ai-bubble.welcome {
  background:
    radial-gradient(420px 160px at 0% 0%, rgba(34, 211, 238, 0.08), transparent 70%),
    rgba(11, 23, 41, 0.72);
  border-color: rgba(34, 211, 238, 0.2);
}
.ai-bubble.error {
  border-color: rgba(248, 113, 113, 0.35);
}

.typing {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  font-size: calc(12px * var(--site-type, 1));
  color: var(--text-3);
}
.typing i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cyan);
  animation: typing-bounce calc(1.1s * var(--site-motion, 1)) ease-in-out infinite;
}
.typing i:nth-child(2) {
  animation-delay: calc(0.15s * var(--site-motion, 1));
}
.typing i:nth-child(3) {
  animation-delay: calc(0.3s * var(--site-motion, 1));
}
.typing span {
  margin-left: 6px;
}
@keyframes typing-bounce {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.4;
  }
  30% {
    transform: translateY(-4px);
    opacity: 1;
  }
}
.stream-caret {
  display: inline-block;
  width: 7px;
  height: 14px;
  margin-top: 3px;
  border-radius: 1px;
  background: var(--cyan);
  box-shadow: 0 0 8px rgba(34, 211, 238, 0.7);
  animation: blink calc(0.85s * var(--site-motion, 1)) steps(2) infinite;
}

.msg-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: 2px;
}
.msg-actions .btn {
  height: 24px;
  padding: 0 8px;
  font-size: calc(11px * var(--site-type, 1));
  border-radius: calc(var(--site-radius) * 0.5);
  color: var(--text-3);
}
.msg-actions .btn:hover {
  color: var(--cyan);
}
.acts-note {
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-3);
}

/* 输入区 */
.composer {
  flex-shrink: 0;
  padding: 8px 20px 14px;
  border-top: 1px solid rgba(86, 150, 255, 0.1);
  background: linear-gradient(180deg, rgba(8, 16, 30, 0.2), rgba(8, 16, 30, 0.55));
}
.composer-box {
  max-width: 920px;
  margin: 0 auto;
  display: flex;
  align-items: flex-end;
  gap: 10px;
  padding: 9px 9px 9px 13px;
  border-radius: 12px;
  border: 1px solid var(--border-strong);
  background: rgba(6, 13, 25, 0.85);
  transition: border-color calc(0.16s * var(--site-motion, 1)), box-shadow calc(0.16s * var(--site-motion, 1));
}
.composer-box:focus-within {
  border-color: rgba(34, 211, 238, 0.55);
  box-shadow: 0 0 0 3px rgba(34, 211, 238, 0.1);
}
.composer-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--text-1);
  font-size: calc(13.5px * var(--site-type, 1));
  line-height: 1.6;
  padding: 2px 0;
  max-height: 110px;
}
.composer-input::placeholder {
  color: var(--text-3);
}
.send-btn {
  height: 36px;
  padding: 0 15px;
  flex-shrink: 0;
}
.composer-hint {
  max-width: 920px;
  margin: 7px auto 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-3);
}
.composer-hint kbd {
  font-family: var(--mono);
  font-size: calc(10px * var(--site-type, 1));
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid rgba(86, 150, 255, 0.22);
  background: rgba(8, 16, 30, 0.7);
  color: var(--text-2);
}

@media (max-width: 768px) {
  .assistant {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    min-height: 0;
  }
  .aside {
    flex: none;
    overflow: visible;
    padding-right: 0;
    gap: 0;
  }
  .aside > .panel:first-child,
  .model-card {
    display: none;
  }
  .prompt-panel :deep(.panel-body) {
    padding: 0 10px 8px;
  }
  .prompt-list {
    flex-direction: row;
    overflow-x: auto;
    gap: 8px;
    padding-bottom: 2px;
    -webkit-overflow-scrolling: touch;
  }
  .prompt-item {
    flex: 0 0 auto;
    width: auto;
    padding: 7px 10px;
    gap: 7px;
  }
  .prompt-item:hover:not(:disabled) {
    transform: none;
  }
  .prompt-icon {
    width: 26px;
    height: 26px;
  }
  .prompt-main {
    flex: none;
  }
  .prompt-label {
    font-size: 12px;
  }
  .prompt-desc,
  .prompt-go {
    display: none;
  }

  .chat-panel {
    flex: 1;
    min-height: 0;
    height: auto;
  }
  .chat-scroll {
    padding: 10px 12px 6px;
  }
  .chat-inner {
    gap: 14px;
  }
  .msg {
    gap: 8px;
  }
  .msg-avatar {
    width: 26px;
    height: 26px;
  }
  .msg-main {
    max-width: 90%;
  }
  .msg-user .msg-main {
    max-width: 86%;
  }
  .user-bubble {
    padding: 8px 12px;
    font-size: 13px;
  }
  .ai-bubble {
    padding: 10px 12px;
  }
  .md {
    font-size: 13px;
  }
  .composer {
    padding: 8px 10px calc(10px + env(safe-area-inset-bottom, 0px));
  }
  .composer-box {
    gap: 8px;
    padding: 6px 6px 6px 10px;
  }
  .composer-input {
    font-size: 16px;
    line-height: 1.5;
  }
  .send-btn {
    height: 36px;
    padding: 0 12px;
  }
  .composer-hint {
    display: none;
  }
}
</style>
