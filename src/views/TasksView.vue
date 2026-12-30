<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { CreateTaskPayload, Task, TaskAction, TaskPriority, TaskStatus } from '@shared/types'
import { useFleetStore } from '@/stores/fleet'
import { useToastStore } from '@/stores/toast'
import { TASK_PRIORITY, TASK_STATUS, TASK_STATUS_ORDER, TASK_TYPES } from '@/utils/labels'
import { fmtDateTime, fmtNum } from '@/utils/format'
import Panel from '@/components/base/Panel.vue'
import Modal from '@/components/base/Modal.vue'
import Icon from '@/components/base/Icon.vue'

const fleet = useFleetStore()
const toast = useToastStore()

const filter = ref<'all' | TaskStatus>('all')
const keyword = ref('')
const busyId = ref<string | null>(null)
const detailId = ref<string | null>(null)

const tabs = computed(() => [
  { key: 'all' as const, label: '全部', count: fleet.tasks.length, color: '#9db2ce' },
  ...TASK_STATUS_ORDER.map((s) => ({
    key: s,
    label: TASK_STATUS[s].label,
    count: fleet.tasks.filter((t) => t.status === s).length,
    color: TASK_STATUS[s].color,
  })),
])

const RANK: Record<TaskStatus, number> = { running: 0, paused: 1, pending: 2, completed: 3, cancelled: 4 }

const filteredTasks = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return fleet.tasks
    .filter((t) => {
      if (filter.value !== 'all' && t.status !== filter.value) return false
      if (!kw) return true
      return `${t.id} ${t.name} ${t.type} ${t.droneId ?? ''}`.toLowerCase().includes(kw)
    })
    .sort((a, b) => RANK[a.status] - RANK[b.status] || b.createdAt - a.createdAt)
})

function routeOf(id: string) {
  return fleet.routes.find((r) => r.id === id) ?? null
}

interface ActionDef {
  action: TaskAction
  label: string
  icon: string
  cls: string
}

function actionsFor(status: TaskStatus): ActionDef[] {
  switch (status) {
    case 'pending':
      return [
        { action: 'running', label: '开始', icon: 'play', cls: 'primary' },
        { action: 'cancelled', label: '取消', icon: 'close', cls: 'danger' },
      ]
    case 'running':
      return [
        { action: 'paused', label: '暂停', icon: 'pause', cls: 'amber' },
        { action: 'completed', label: '完成', icon: 'check', cls: 'green' },
      ]
    case 'paused':
      return [
        { action: 'running', label: '继续', icon: 'play', cls: 'primary' },
        { action: 'cancelled', label: '取消', icon: 'close', cls: 'danger' },
      ]
    default:
      return []
  }
}

async function act(task: Task, action: TaskAction, label: string): Promise<void> {
  if (busyId.value) return
  busyId.value = task.id
  try {
    const updated = await fleet.updateTask(task.id, action)
    const idx = fleet.tasks.findIndex((t) => t.id === updated.id)
    if (idx >= 0) fleet.tasks[idx] = updated
    toast.push(`任务「${task.name}」${label}成功`, 'success')
  } catch (err) {
    toast.push(err instanceof Error ? err.message : '操作失败', 'error')
  } finally {
    busyId.value = null
  }
}

/* ------------------------- 新建任务 ------------------------- */
const createOpen = ref(false)
const creating = ref(false)
const formError = ref('')
const form = reactive({
  name: '',
  type: TASK_TYPES[0],
  routeId: '',
  droneId: '',
  priority: 'medium' as TaskPriority,
})

const availableDrones = computed(() =>
  fleet.drones.filter(
    (d) =>
      d.battery >= 25 &&
      (d.status === 'hover' || d.status === 'charging' || (d.status === 'patrol' && !d.taskId)),
  ),
)

function calcRouteKm(points: [number, number][], closed: boolean): number {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  }
  if (closed && points.length > 1) {
    total += Math.hypot(points[0][0] - points[points.length - 1][0], points[0][1] - points[points.length - 1][1])
  }
  return total * 0.02
}

const selectedRoute = computed(() => routeOf(form.routeId))
const selectedRouteKm = computed(() =>
  selectedRoute.value ? calcRouteKm(selectedRoute.value.points, selectedRoute.value.closed) : 0,
)

function openCreate(): void {
  form.name = ''
  form.type = TASK_TYPES[0]
  form.routeId = fleet.routes[0]?.id ?? ''
  form.droneId = ''
  form.priority = 'medium'
  formError.value = ''
  createOpen.value = true
}

function suggestName(): void {
  const r = selectedRoute.value
  if (!form.name.trim() && r) form.name = `${r.name}例行巡检`
}

async function submitCreate(): Promise<void> {
  if (creating.value) return
  if (!form.name.trim()) {
    formError.value = '请填写任务名称'
    return
  }
  if (!form.routeId) {
    formError.value = '请选择巡检航线'
    return
  }
  creating.value = true
  formError.value = ''
  try {
    const payload: CreateTaskPayload = {
      name: form.name.trim(),
      type: form.type,
      routeId: form.routeId,
      droneId: form.droneId || null,
      priority: form.priority,
      distanceKm: selectedRoute.value ? Number(selectedRouteKm.value.toFixed(1)) : undefined,
    }
    const created = await fleet.createTask(payload)
    if (!fleet.tasks.some((t) => t.id === created.id)) fleet.tasks.unshift(created)
    toast.push(`任务 ${created.id} 创建成功，等待执行`, 'success')
    createOpen.value = false
    filter.value = 'all'
    keyword.value = ''
  } catch (err) {
    formError.value = err instanceof Error ? err.message : '创建失败'
  } finally {
    creating.value = false
  }
}

/* ------------------------- 任务详情 ------------------------- */
const detailTask = computed<Task | null>(() => fleet.tasks.find((t) => t.id === detailId.value) ?? null)
const detailRoute = computed(() => (detailTask.value ? routeOf(detailTask.value.routeId) : null))
const detailPreview = computed(() => {
  const r = detailRoute.value
  if (!r || !r.points.length) return null
  const xs = r.points.map((p) => p[0])
  const ys = r.points.map((p) => p[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const w = Math.max(1, maxX - minX)
  const h = Math.max(1, maxY - minY)
  const pad = Math.max(w, h) * 0.12
  return {
    viewBox: `${minX - pad} ${minY - pad} ${w + pad * 2} ${h + pad * 2}`,
    points: r.points.map((p) => `${p[0]},${p[1]}`).join(' '),
    color: r.color,
    closed: r.closed,
  }
})
</script>

<template>
  <div class="tasks-page">
    <Panel class="table-panel">
      <div class="task-toolbar">
        <div class="tabs">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            class="tab"
            :class="{ active: filter === tab.key }"
            :style="filter === tab.key ? { borderColor: `${tab.color}66`, color: tab.color } : undefined"
            @click="filter = tab.key"
          >
            <i class="tab-dot" :style="{ background: tab.color }" />
            {{ tab.label }}
            <em>{{ tab.count }}</em>
          </button>
        </div>
        <div class="toolbar-right">
          <div class="search-box">
            <Icon name="search" :size="14" />
            <input v-model="keyword" class="input" placeholder="搜索任务名称 / 编号 / 无人机" />
          </div>
          <button class="btn primary" @click="openCreate">
            <Icon name="plus" :size="15" />新建任务
          </button>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table task-table">
          <thead>
            <tr>
              <th>任务</th>
              <th>类型</th>
              <th>巡检航线</th>
              <th>无人机</th>
              <th>优先级</th>
              <th style="width: 150px">执行进度</th>
              <th>状态</th>
              <th style="width: 196px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in filteredTasks" :key="t.id" :class="{ busy: busyId === t.id }">
              <td class="td-task">
                <div class="t-name">{{ t.name }}</div>
                <div class="t-id mono">{{ t.id }}</div>
              </td>
              <td data-label="类型">
                <span class="type-tag">{{ t.type }}</span>
              </td>
              <td data-label="航线">
                <span class="route-cell">
                  <i v-if="routeOf(t.routeId)" class="route-dot" :style="{ background: routeOf(t.routeId)!.color }" />
                  {{ routeOf(t.routeId)?.name ?? t.routeId }}
                </span>
              </td>
              <td class="mono t-drone" data-label="无人机">{{ t.droneId ?? '—' }}</td>
              <td data-label="优先级">
                <span
                  class="badge"
                  :style="{
                    color: TASK_PRIORITY[t.priority].color,
                    background: `${TASK_PRIORITY[t.priority].color}1a`,
                    borderColor: `${TASK_PRIORITY[t.priority].color}33`,
                  }"
                >
                  {{ TASK_PRIORITY[t.priority].label }}
                </span>
              </td>
              <td class="td-prog" data-label="进度">
                <div class="prog-cell">
                  <div class="progress" :class="{ green: t.status === 'completed', amber: t.status === 'paused' }">
                    <i :style="{ width: `${t.progress}%` }" />
                  </div>
                  <span class="mono prog-num">{{ Math.round(t.progress) }}%</span>
                </div>
              </td>
              <td data-label="状态">
                <span
                  class="badge"
                  :style="{
                    color: TASK_STATUS[t.status].color,
                    background: `${TASK_STATUS[t.status].color}1a`,
                    borderColor: `${TASK_STATUS[t.status].color}33`,
                  }"
                >
                  <i class="bdot" />{{ TASK_STATUS[t.status].label }}
                </span>
              </td>
              <td class="td-ops">
                <div class="ops">
                  <button
                    v-for="a in actionsFor(t.status)"
                    :key="a.action"
                    class="btn sm"
                    :class="a.cls"
                    :disabled="busyId !== null"
                    @click="act(t, a.action, a.label)"
                  >
                    <Icon :name="a.icon" :size="12" />{{ a.label }}
                  </button>
                  <button class="btn sm ghost" @click="detailId = t.id">详情</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-if="!filteredTasks.length" class="empty">
          <Icon name="tasks" :size="24" />
          {{ fleet.tasks.length ? '没有符合条件的任务' : '暂无任务，点击右上角「新建任务」创建巡检计划' }}
        </div>
      </div>
    </Panel>

    <!-- 新建任务 -->
    <Modal :open="createOpen" title="新建巡检任务" width="600px" @close="createOpen = false">
      <div class="form-grid">
        <div class="field span-2">
          <label class="field-label">任务名称<span class="req">*</span></label>
          <input v-model="form.name" class="input" placeholder="例如：北区输电走廊例行巡检" maxlength="40" />
        </div>
        <div class="field">
          <label class="field-label">任务类型</label>
          <select v-model="form.type" class="select">
            <option v-for="ty in TASK_TYPES" :key="ty" :value="ty">{{ ty }}</option>
          </select>
        </div>
        <div class="field">
          <label class="field-label">优先级</label>
          <div class="prio-row">
            <button
              v-for="p in (['high', 'medium', 'low'] as TaskPriority[])"
              :key="p"
              class="prio-btn"
              :class="{ active: form.priority === p }"
              :style="form.priority === p ? { color: TASK_PRIORITY[p].color, borderColor: `${TASK_PRIORITY[p].color}88`, background: `${TASK_PRIORITY[p].color}1a` } : undefined"
              @click="form.priority = p"
            >
              {{ TASK_PRIORITY[p].label }}优先级
            </button>
          </div>
        </div>
        <div class="field span-2">
          <label class="field-label">巡检航线<span class="req">*</span></label>
          <select v-model="form.routeId" class="select" @change="suggestName">
            <option v-for="r in fleet.routes" :key="r.id" :value="r.id">{{ r.name }}</option>
          </select>
          <div v-if="selectedRoute" class="field-hint">
            航线全长约 {{ fmtNum(selectedRouteKm) }} km · {{ selectedRoute.points.length }} 个航点 ·
            {{ selectedRoute.closed ? '闭环航线' : '往返航线' }}
          </div>
        </div>
        <div class="field span-2">
          <label class="field-label">执行无人机</label>
          <select v-model="form.droneId" class="select">
            <option value="">暂不分配（创建后待命，可由运控员随时指派）</option>
            <option v-for="d in availableDrones" :key="d.id" :value="d.id">
              {{ d.id }} · {{ d.name }}（{{ d.status === 'charging' ? '充电中' : d.status === 'hover' ? '待命' : '作业空隙' }} · 电量 {{ Math.round(d.battery) }}%）
            </option>
          </select>
          <div class="field-hint">仅列出电量 ≥ 25% 且当前可用的无人机；任务启动时系统会再次校验电量与航向冲突。</div>
        </div>
      </div>
      <div v-if="formError" class="form-error"><Icon name="alert" :size="14" />{{ formError }}</div>
      <template #footer>
        <button class="btn ghost" :disabled="creating" @click="createOpen = false">取消</button>
        <button class="btn primary" :disabled="creating" @click="submitCreate">
          <span v-if="creating" class="spinner" style="width: 13px; height: 13px" />
          {{ creating ? '正在创建…' : '创建任务' }}
        </button>
      </template>
    </Modal>

    <!-- 任务详情 -->
    <Modal :open="!!detailTask" :title="`任务详情 · ${detailTask?.id ?? ''}`" width="640px" @close="detailId = null">
      <template v-if="detailTask">
        <div class="detail-head">
          <div class="detail-name">{{ detailTask.name }}</div>
          <span
            class="badge"
            :style="{
              color: TASK_STATUS[detailTask.status].color,
              background: `${TASK_STATUS[detailTask.status].color}1a`,
              borderColor: `${TASK_STATUS[detailTask.status].color}33`,
            }"
          >
            <i class="bdot" />{{ TASK_STATUS[detailTask.status].label }}
          </span>
        </div>

        <div class="detail-grid">
          <div class="d-item"><span class="k">任务类型</span><span class="v">{{ detailTask.type }}</span></div>
          <div class="d-item"><span class="k">优先级</span><span class="v">{{ TASK_PRIORITY[detailTask.priority].label }}</span></div>
          <div class="d-item"><span class="k">巡检航线</span><span class="v">{{ detailRoute?.name ?? detailTask.routeId }}</span></div>
          <div class="d-item"><span class="k">执行无人机</span><span class="v mono">{{ detailTask.droneId ?? '未分配' }}</span></div>
          <div class="d-item"><span class="k">计划里程</span><span class="v mono">{{ fmtNum(detailTask.distanceKm) }} km</span></div>
          <div class="d-item"><span class="k">已巡里程</span><span class="v mono">{{ fmtNum(detailTask.inspectedKm) }} km</span></div>
          <div class="d-item"><span class="k">识别缺陷</span><span class="v mono">{{ detailTask.defects }} 处</span></div>
          <div class="d-item"><span class="k">执行进度</span><span class="v mono">{{ Math.round(detailTask.progress) }}%</span></div>
          <div class="d-item"><span class="k">创建时间</span><span class="v mono">{{ fmtDateTime(detailTask.createdAt) }}</span></div>
          <div class="d-item"><span class="k">开始时间</span><span class="v mono">{{ detailTask.startAt ? fmtDateTime(detailTask.startAt) : '—' }}</span></div>
          <div class="d-item"><span class="k">完成时间</span><span class="v mono">{{ detailTask.finishedAt ? fmtDateTime(detailTask.finishedAt) : '—' }}</span></div>
          <div class="d-item"><span class="k">当前进度</span><span class="v mono">{{ Math.round(detailTask.progress) }} / 100</span></div>
        </div>

        <div class="detail-sub">航线示意</div>
        <div class="route-preview">
          <svg v-if="detailPreview" :viewBox="detailPreview.viewBox" preserveAspectRatio="xMidYMid meet">
            <polyline
              :points="detailPreview.points"
              fill="none"
              :stroke="detailPreview.color"
              stroke-width="2"
              stroke-dasharray="6 5"
              stroke-linecap="round"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
            />
            <circle
              v-for="(p, i) in detailRoute?.points ?? []"
              :key="i"
              :cx="p[0]"
              :cy="p[1]"
              r="7"
              :fill="detailPreview.color"
              stroke="#08131f"
              stroke-width="2"
              vector-effect="non-scaling-stroke"
            />
          </svg>
          <div v-else class="empty">航线示意不可用</div>
        </div>
        <div class="progress" style="margin-top: 12px">
          <i :style="{ width: `${detailTask.progress}%` }" />
        </div>
      </template>
      <template #footer>
        <button class="btn ghost" @click="detailId = null">关闭</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.tasks-page {
  height: 100%;
  min-height: 560px;
}
.table-panel {
  height: 100%;
}
.table-panel :deep(.panel-body) {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 8px;
}

.task-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  flex-shrink: 0;
}
.tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 11px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: rgba(8, 16, 30, 0.55);
  color: var(--text-2);
  font-size: calc(12.5px * var(--site-type, 1));
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
  white-space: nowrap;
}
.tab:hover {
  color: var(--text-1);
  border-color: var(--border-strong);
}
.tab.active {
  background: rgba(34, 211, 238, 0.09);
  font-weight: 600;
}
.tab-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.tab em {
  font-style: normal;
  font-family: var(--mono);
  font-size: calc(11px * var(--site-type, 1));
  opacity: 0.8;
}
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.search-box {
  position: relative;
  width: 240px;
}
.search-box .icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-3);
  pointer-events: none;
}
.search-box .input {
  padding-left: 31px;
  height: 32px;
  font-size: calc(12.5px * var(--site-type, 1));
}

.table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.task-table {
  min-width: 980px;
}
.task-table th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: #0d1c31;
  padding: 9px 10px;
}
.task-table td {
  padding: 9px 10px;
}
.task-table tr.busy {
  opacity: 0.55;
}
.t-name {
  font-size: calc(13px * var(--site-type, 1));
  font-weight: 500;
  color: #eaf4ff;
  line-height: 1.35;
}
.t-id {
  font-size: calc(10.5px * var(--site-type, 1));
  color: var(--text-3);
  margin-top: 2px;
}
.type-tag {
  display: inline-block;
  padding: 1px 8px;
  border-radius: calc(var(--site-radius) * 0.5);
  background: rgba(76, 141, 255, 0.1);
  border: 1px solid rgba(76, 141, 255, 0.2);
  color: #a9c4f5;
  font-size: calc(11.5px * var(--site-type, 1));
  white-space: nowrap;
}
.route-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: calc(12.5px * var(--site-type, 1));
  color: var(--text-2);
  white-space: nowrap;
}
.route-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.t-drone {
  font-size: calc(12px * var(--site-type, 1));
  color: var(--text-2);
  white-space: nowrap;
}
.prog-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}
.prog-cell .progress {
  flex: 1;
}
.prog-num {
  width: 36px;
  text-align: right;
  font-size: calc(11.5px * var(--site-type, 1));
  color: var(--text-2);
}
.ops {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: nowrap;
}

/* 表单 */
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px 16px;
  padding-top: 4px;
}
.span-2 {
  grid-column: span 2;
}
.prio-row {
  display: flex;
  gap: 6px;
}
.prio-btn {
  flex: 1;
  height: 34px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: rgba(6, 13, 25, 0.6);
  color: var(--text-2);
  font-size: calc(12.5px * var(--site-type, 1));
  cursor: pointer;
  transition: all calc(0.15s * var(--site-motion, 1));
}
.prio-btn:hover {
  border-color: var(--border-strong);
  color: var(--text-1);
}
.prio-btn.active {
  font-weight: 600;
}
.form-error {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: rgba(248, 113, 113, 0.1);
  border: 1px solid rgba(248, 113, 113, 0.32);
  color: #fca5a5;
  font-size: calc(12.5px * var(--site-type, 1));
}

/* 详情 */
.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}
.detail-name {
  font-size: calc(15px * var(--site-type, 1));
  font-weight: 600;
  color: #f0f8ff;
}
.detail-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 14px;
}
.d-item {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: rgba(8, 17, 31, 0.65);
  border: 1px solid rgba(86, 150, 255, 0.1);
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.d-item .k {
  font-size: calc(11px * var(--site-type, 1));
  color: var(--text-3);
}
.d-item .v {
  font-size: calc(12.5px * var(--site-type, 1));
  color: #e2eefc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.detail-sub {
  font-size: calc(12px * var(--site-type, 1));
  color: var(--text-2);
  margin-bottom: 6px;
}
.route-preview {
  height: 150px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background:
    radial-gradient(circle at 50% 50%, rgba(34, 211, 238, 0.06), transparent 70%),
    #081426;
  overflow: hidden;
}
.route-preview svg {
  width: 100%;
  height: 100%;
  display: block;
  padding: 10px;
  box-sizing: border-box;
}

@media (max-width: 768px) {
  .tasks-page {
    height: auto;
    min-height: 0;
  }
  .table-panel :deep(.panel-body) {
    padding: 10px 10px 8px;
    gap: 10px;
  }
  .task-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 8px;
  }
  .tabs {
    flex-wrap: nowrap;
    width: 100%;
    min-width: 0;
    max-width: 100%;
    overflow-x: auto;
    gap: 6px;
    padding-bottom: 2px;
    -webkit-overflow-scrolling: touch;
  }
  .tab {
    flex-shrink: 0;
    height: 34px;
  }
  .toolbar-right {
    width: 100%;
    gap: 8px;
  }
  .search-box {
    width: auto;
    flex: 1;
    min-width: 0;
  }
  .search-box .input {
    height: 38px;
    font-size: 16px;
  }
  .toolbar-right .btn {
    flex-shrink: 0;
    height: 38px;
  }

  /* 表格 → 卡片列表 */
  .table-wrap {
    overflow: visible;
  }
  .task-table {
    display: block;
    min-width: 0;
  }
  .task-table thead {
    display: none;
  }
  .task-table tbody {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .task-table tr {
    display: block;
    padding: 10px 12px;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    background: rgba(10, 22, 40, 0.5);
  }
  .task-table td {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 0;
    border-bottom: 1px dashed rgba(86, 150, 255, 0.1);
  }
  .task-table td::before {
    content: attr(data-label);
    flex-shrink: 0;
    font-size: 11px;
    color: var(--text-3);
  }
  .task-table td:last-child {
    border-bottom: none;
  }
  .task-table td.td-task {
    display: block;
    padding: 0 0 8px;
    margin-bottom: 2px;
    border-bottom: 1px solid var(--border);
  }
  .task-table td.td-task::before {
    display: none;
  }
  .task-table td.td-ops {
    display: block;
    padding-top: 9px;
  }
  .task-table td.td-ops::before {
    display: none;
  }
  .t-name {
    font-size: 13.5px;
    white-space: normal;
  }
  .route-cell {
    white-space: normal;
    text-align: right;
    justify-content: flex-end;
  }
  .td-prog .prog-cell {
    flex: 1;
    max-width: 190px;
    justify-content: flex-end;
  }
  .td-prog .prog-num {
    width: 40px;
  }
  .ops {
    flex-wrap: wrap;
    gap: 6px;
  }
  .ops .btn.sm {
    height: 32px;
    padding: 0 12px;
    font-size: 12.5px;
  }
  .task-table tr.busy {
    opacity: 0.7;
  }

  /* 弹窗表单 */
  .form-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .span-2 {
    grid-column: auto;
  }
  .prio-btn {
    height: 38px;
  }
  .detail-grid {
    grid-template-columns: 1fr 1fr;
  }
  .detail-name {
    font-size: 14px;
    min-width: 0;
    word-break: break-word;
  }
  .route-preview {
    height: 132px;
  }
}
</style>
