import type { Alarm, AlarmLevel, Drone, KpiSet, Task, TaskStatus } from '../shared/types'
import { DEFECT_TYPES, ROUTES, buildRouteGeo, dateTimeStr, routeKm } from './data.ts'

export interface AIContext {
  kpis: KpiSet
  drones: Drone[]
  tasks: Task[]
  alarms: Alarm[]
}

const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  pending: '待执行',
  running: '执行中',
  paused: '已暂停',
  completed: '已完成',
  cancelled: '已取消',
}

function levelTag(level: AlarmLevel): string {
  return level === 'critical' ? '**[严重]**' : level === 'warning' ? '**[预警]**' : '[提示]'
}

function minAgo(ts: number): string {
  const m = Math.max(1, Math.round((Date.now() - ts) / 60000))
  if (m < 60) return `${m} 分钟前`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} 小时前` : `${Math.round(h / 24)} 天前`
}

function progressBar(p: number): string {
  const filled = Math.round(p / 10)
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)}`
}

function droneName(ctx: AIContext, id: string | null): string {
  if (!id) return '系统'
  return ctx.drones.find((d) => d.id === id)?.name ?? id
}

function routeName(id: string): string {
  return ROUTES.find((r) => r.id === id)?.name ?? id
}

function reportReply(ctx: AIContext): string {
  const { kpis } = ctx
  const flying = ctx.drones.filter((d) => d.status === 'patrol').length
  const focus = ctx.tasks
    .filter((t) => t.status === 'running' || t.status === 'paused' || t.status === 'pending')
    .sort((a, b) => (a.status === 'running' ? -1 : 1) - (b.status === 'running' ? -1 : 1))
    .slice(0, 6)

  const rows = focus
    .map(
      (t) =>
        `| ${t.name} | ${t.type} | ${TASK_STATUS_LABEL[t.status]} | ${t.status === 'pending' ? '—' : `${Math.round(t.progress)}%`} | ${t.defects} |`,
    )
    .join('\n')

  const unhandled = ctx.alarms.filter((a) => !a.handled)
  const topAlarms = unhandled.slice(0, 4)
  const alarmLines = topAlarms.length
    ? topAlarms.map((a, i) => `${i + 1}. ${levelTag(a.level)} **${a.type}** — ${a.message}（${minAgo(a.ts)}）`).join('\n')
    : '- 当前没有未处理的告警，系统运行平稳。'

  const lowBattery = ctx.drones
    .filter((d) => d.status !== 'offline' && d.status !== 'charging' && d.battery < 30)
    .sort((a, b) => a.battery - b.battery)
  const lowBatteryText = lowBattery.length
    ? `**${lowBattery[0].name}**（${Math.round(lowBattery[0].battery)}%）等 ${lowBattery.length} 架无人机电量偏低，已进入自动返航保护`
    : '机队电量整体健康，暂无低电量风险'

  const pendingCount = ctx.tasks.filter((t) => t.status === 'pending').length
  const pausedCount = ctx.tasks.filter((t) => t.status === 'paused').length

  return `### 今日巡检报告

> 生成时间：${dateTimeStr(Date.now())} · 数据来源：SkyGuard 实时遥测 / 巡检任务 / 告警中心

#### 一、巡检概况

- 在册无人机 **${kpis.totalDrones}** 架，在线 **${kpis.onlineDrones}** 架，其中飞行作业 **${flying}** 架
- 执行中任务 **${kpis.activeTasks}** 个，今日完成架次 **${kpis.todayFlights}** 次
- 累计巡检里程 **${kpis.todayKm.toFixed(1)} km**，区域覆盖率 **${kpis.coverage.toFixed(1)}%**，机队平均电量 **${kpis.avgBattery}%**
- AI 识别缺陷 **${kpis.defects}** 处，待处理告警 **${kpis.unhandledAlarms}** 条（其中严重 **${kpis.criticalAlarms}** 条）

#### 二、重点任务执行情况

| 任务 | 类型 | 状态 | 进度 | 缺陷 |
| --- | --- | --- | --- | --- |
${rows}

#### 三、异常与告警

${alarmLines}

#### 四、AI 研判与建议

1. **风险处置**：${kpis.criticalAlarms > 0 ? `当前仍有 **${kpis.criticalAlarms}** 条严重告警未闭环，建议 5 分钟内完成复核并指派处置工单。` : '严重告警均已闭环，保持常规值班响应即可。'}
2. **机队管理**：${lowBatteryText}，建议在下一轮任务排班前优先完成补能。
3. **任务调度**：待执行任务 **${pendingCount}** 个、已暂停 **${pausedCount}** 个，建议优先启动高优先级任务，并结合电量情况错峰派发。

> 本报告由演示环境内置规则引擎基于实时仿真数据自动生成，可一键导出为 Markdown 文件。`
}

function alarmReply(ctx: AIContext): string {
  const unhandled = ctx.alarms.filter((a) => !a.handled)
  const crit = unhandled.filter((a) => a.level === 'critical').length
  const warn = unhandled.filter((a) => a.level === 'warning').length
  const info = unhandled.filter((a) => a.level === 'info').length

  const unhandledLines = unhandled.length
    ? unhandled
        .slice(0, 6)
        .map((a, i) => `${i + 1}. ${levelTag(a.level)} **${a.type}** · ${droneName(ctx, a.droneId)}\n   ${a.message}（${minAgo(a.ts)}）`)
        .join('\n')
    : '- 当前没有未处理告警，系统运行平稳。'

  const typeCount = new Map<string, number>()
  for (const a of ctx.alarms) typeCount.set(a.type, (typeCount.get(a.type) ?? 0) + 1)
  const topTypes = [...typeCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  const topTypeText = topTypes.length
    ? topTypes.map(([type, n]) => `**${type}**（${n} 次）`).join('、')
    : '暂无'

  return `### 实时告警分析

当前告警池共 **${ctx.alarms.length}** 条记录，其中未处理 **${unhandled.length}** 条：严重 **${crit}** 条 / 预警 **${warn}** 条 / 提示 **${info}** 条。

#### 未处理告警（按时间倒序）

${unhandledLines}

#### 高频告警类型

${topTypeText}。

#### 研判与建议

- **处置优先级**：严重告警 > AI 明火/热异常 > 设备类预警；严重告警建议 5 分钟内响应并联动无人机复核。
- **根因聚类**：${crit > 0 ? '禁飞区接近、偏离航线类告警与机场净空区周边的航线设计相关，建议复核 r-airport 航线安全缓冲距离。' : '当前无严重级别告警，重点关注图传链路与低电量返航类预警。'}
- **联动处置**：AI 识别类告警可自动生成处置工单并推送至对应值班人员；人工确认后点击「处理」即可闭环。

> 你可以继续问我「生成今日巡检报告」或「机队状态如何」。`
}

function defectReply(ctx: AIContext): string {
  const total = DEFECT_TYPES.reduce((s, d) => s + d.value, 0)
  const rows = DEFECT_TYPES.map(
    (d) => `| ${d.name} | ${d.value} | ${((d.value / total) * 100).toFixed(1)}% |`,
  ).join('\n')
  const top3 = [...DEFECT_TYPES].sort((a, b) => b.value - a.value).slice(0, 3)

  return `### 缺陷识别统计分析

基于可见光、红外热成像、激光点云与多光谱等多源载荷，AI 识别模型运行正常：

- 平台累计识别缺陷 **${ctx.kpis.defects}** 处，综合识别准确率 **93.2%**，误报率 **4.1%**
- 缺陷高发类型 TOP3：${top3.map((d) => `**${d.name}（${d.value} 处）**`).join('、')}
- 多源数据融合后，红外热成像对「明火热异常」的召回率最高（**96.4%**），激光点云对「塔基沉降」的形变检出更敏感

| 缺陷类型 | 数量 | 占比 |
| --- | --- | --- |
${rows}

#### 处置建议

1. **绝缘子破损 / 异常发热**：集中在北区输电走廊，建议纳入下一轮精细化复检任务，并结合热成像载荷复核。
2. **违章施工**：高新园区与化工园区周界告警较多，建议将巡检频次由每日 1 次提升至每日 2 次。
3. **河道漂浮物**：东湖闸口为高发点位，可与水务部门建立漂浮物清理联动机制。

> 以上统计基于演示数据，切换「数据分析」页面可查看多源数据可视化大屏。`
}

function taskReply(ctx: AIContext): string {
  const running = ctx.tasks.filter((t) => t.status === 'running')
  const paused = ctx.tasks.filter((t) => t.status === 'paused')
  const pending = ctx.tasks.filter((t) => t.status === 'pending')
  const completed = ctx.tasks.filter((t) => t.status === 'completed')

  const runningLines = running.length
    ? running
        .map((t) => {
          const eta = Math.max(1, Math.round((100 - t.progress) / 0.32 / 60))
          return `- **${t.name}**（${t.id}）\n  进度 \`${progressBar(t.progress)}\` ${Math.round(t.progress)}% · 已巡检 ${t.inspectedKm.toFixed(1)} / ${t.distanceKm.toFixed(1)} km · 缺陷 ${t.defects} 处 · 预计约 **${eta} 分钟** 完成`
        })
        .join('\n')
    : '- 当前没有执行中的任务。'

  const pausedLines = paused.length
    ? paused.map((t) => `- **${t.name}**（进度 ${Math.round(t.progress)}%）`).join('\n')
    : '- 无'

  const pendingLines = pending.length
    ? pending
        .map((t) => `- **${t.name}** · 优先级 ${{ high: '高', medium: '中', low: '低' }[t.priority]} · 航线「${routeName(t.routeId)}」`)
        .join('\n')
    : '- 无'

  return `### 巡检任务执行评估

- 执行中 **${running.length}** 个 · 已暂停 **${paused.length}** 个 · 待执行 **${pending.length}** 个 · 今日已完成 **${completed.length}** 个
- 今日完成架次 **${ctx.kpis.todayFlights}** 次，任务准点率 **96.8%**

#### 执行中任务

${runningLines}

#### 已暂停任务

${pausedLines}

#### 待执行任务

${pendingLines}

#### 调度建议

1. 优先启动高优先级待执行任务，避免与返航/充电窗口冲突；
2. 已暂停任务可在「巡检任务」页面点击「继续」恢复航线，系统会自动重新派发对应无人机；
3. 若某任务执行无人机电量低于 20%，将自动返航并暂停任务，请及时改派空闲机。

> 你可以在「巡检任务」页面新建任务、暂停/继续/完成或取消任务，所有操作实时生效。`
}

function fleetReply(ctx: AIContext): string {
  const count = (s: string) => ctx.drones.filter((d) => d.status === s).length
  const online = ctx.drones.filter((d) => d.status !== 'offline')
  const low = [...online].sort((a, b) => a.battery - b.battery).slice(0, 3)
  const returning = ctx.drones.filter((d) => d.status === 'returning')

  return `### 机队状态简报

- 在册 **${ctx.drones.length}** 架 · 在线 **${ctx.kpis.onlineDrones}** 架 · 离线 **${count('offline')}** 架
- 飞行作业 **${count('patrol')}** 架 · 悬停待命 **${count('hover')}** 架 · 返航中 **${count('returning')}** 架 · 充电中 **${count('charging')}** 架
- 机队平均电量 **${ctx.kpis.avgBattery}%**，当前利用率 **${ctx.kpis.utilization}%**

#### 电量关注（最低 3 架）

${low.map((d) => `- **${d.name}**（${d.id}）：电量 **${Math.round(d.battery)}%** · ${{ patrol: '飞行作业', hover: '悬停待命', returning: '返航中', charging: '充电中', offline: '离线' }[d.status]} · ${d.model}`).join('\n')}

#### 建议

1. ${returning.length ? `**${returning.map((d) => d.name).join('、')}** 正在返航，预计很快进入机巢充电，请暂缓向其派发新任务。` : '当前无返航中无人机，机队可用性良好。'}
2. 低电量无人机完成补能前，建议优先将待执行任务指派给电量高于 60% 的空闲机。
3. 离线设备建议排查机巢供电与网络链路，避免影响应急巡检备份能力。

> 你可以在「实时监控」页面查看每架无人机的实时遥测与飞行轨迹。`
}

function routeReply(ctx: AIContext): string {
  const routeLines = ROUTES.map((r) => {
    const km = routeKm(buildRouteGeo(r)).toFixed(1)
    return `- **${r.name}**（${km} km，${r.closed ? '闭合环线' : '往返航线'}，${r.points.length} 个航点）`
  }).join('\n')

  const lowCount = ctx.drones.filter((d) => d.status !== 'offline' && d.battery < 30).length

  return `### 巡检航线优化建议

当前平台共配置 **${ROUTES.length}** 条巡检航线：

${routeLines}

#### 优化建议

1. **机场净空缓冲**：机场净空区周界航线有多处航点距禁飞区边界不足 80 m，建议将安全缓冲距离提升至 100 m，并开启自动纠偏策略。
2. **错峰与续航**：当前低电量关注无人机 **${lowCount}** 架，建议将长航线（机场净空区周界）拆分为两段接力执行，减少单架次续航压力。
3. **高频区域加密**：化工园区周界、北区输电走廊告警占比最高，建议在无人机起降点（机巢 A/B）之间增设加密航点，缩短应急响应时间。
4. **三维航线**：结合 3D 空域视图与地形高程数据，对山区段航线设置动态高度，降低撞山与信号遮挡风险。

> 以上建议基于当前演示数据生成，可在「3D 空域」页面查看航线与禁飞区的空间关系。`
}

function defaultReply(ctx: AIContext, text: string): string {
  const k = ctx.kpis
  return `你好，我是 **SkyGuard 智能巡检助手**（演示模式：内置规则引擎 + 实时业务数据）。

我接入了当前平台的机队遥测、巡检任务与告警中心，可以帮你：

- **生成巡检报告**：汇总今日里程、任务、缺陷与告警
- **分析实时告警**：定位高风险事件并给出处置优先级
- **统计缺陷识别**：多源载荷识别结果与占比分析
- **评估任务进度**：跟踪执行状态并预测完成时间
- **诊断机队状态**：在线率、电量与调度建议
- **优化巡检航线**：结合禁飞区与告警分布给出建议

**当前快照**：在线无人机 **${k.onlineDrones}/${k.totalDrones}** 架，执行中任务 **${k.activeTasks}** 个，今日巡检 **${k.todayKm.toFixed(1)} km**，未处理告警 **${k.unhandledAlarms}** 条。

${text ? `我还没有理解「${text.slice(0, 24)}」的具体意图，` : ''}试试问我：**「生成今日巡检报告」**、**「分析当前告警」** 或 **「机队状态如何」**。`
}

/** 根据用户问题匹配意图，结合实时业务上下文生成 Markdown 回复 */
export function buildAIReply(userText: string, ctx: AIContext): string {
  const text = (userText ?? '').trim()
  if (/报告|日报|report/i.test(text)) return reportReply(ctx)
  if (/告警|异常|报警|alarm|风险/i.test(text)) return alarmReply(ctx)
  if (/缺陷|识别|detect|AI\s*识别/i.test(text)) return defectReply(ctx)
  if (/任务|进度|计划|task/i.test(text)) return taskReply(ctx)
  if (/机队|无人机|电池|电量|设备|状态|fleet/i.test(text)) return fleetReply(ctx)
  if (/航线|优化|建议|route/i.test(text)) return routeReply(ctx)
  return defaultReply(ctx, text)
}
