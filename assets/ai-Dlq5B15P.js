import{DEFECT_TYPES as e,ROUTES as t,buildRouteGeo as n,dateTimeStr as r,routeKm as i}from"./data-BOGb5iBI.js";var a={pending:`待执行`,running:`执行中`,paused:`已暂停`,completed:`已完成`,cancelled:`已取消`};function o(e){return e===`critical`?`**[严重]**`:e===`warning`?`**[预警]**`:`[提示]`}function s(e){let t=Math.max(1,Math.round((Date.now()-e)/6e4));if(t<60)return`${t} 分钟前`;let n=Math.round(t/60);return n<24?`${n} 小时前`:`${Math.round(n/24)} 天前`}function c(c,l){let u=(c??``).trim();return/报告|日报|report/i.test(u)?function(e){let{kpis:t}=e,n=e.drones.filter(e=>e.status===`patrol`).length,i=e.tasks.filter(e=>e.status===`running`||e.status===`paused`||e.status===`pending`).sort((e,t)=>(e.status===`running`?-1:1)-(t.status===`running`?-1:1)).slice(0,6).map(e=>`| ${e.name} | ${e.type} | ${a[e.status]} | ${e.status===`pending`?`—`:`${Math.round(e.progress)}%`} | ${e.defects} |`).join(`
`),c=e.alarms.filter(e=>!e.handled).slice(0,4),l=c.length?c.map((e,t)=>`${t+1}. ${o(e.level)} **${e.type}** — ${e.message}（${s(e.ts)}）`).join(`
`):`- 当前没有未处理的告警，系统运行平稳。`,u=e.drones.filter(e=>e.status!==`offline`&&e.status!==`charging`&&e.battery<30).sort((e,t)=>e.battery-t.battery),d=u.length?`**${u[0].name}**（${Math.round(u[0].battery)}%）等 ${u.length} 架无人机电量偏低，已进入自动返航保护`:`机队电量整体健康，暂无低电量风险`,f=e.tasks.filter(e=>e.status===`pending`).length,p=e.tasks.filter(e=>e.status===`paused`).length;return`### 今日巡检报告

> 生成时间：${r(Date.now())} · 数据来源：SkyGuard 实时遥测 / 巡检任务 / 告警中心

#### 一、巡检概况

- 在册无人机 **${t.totalDrones}** 架，在线 **${t.onlineDrones}** 架，其中飞行作业 **${n}** 架
- 执行中任务 **${t.activeTasks}** 个，今日完成架次 **${t.todayFlights}** 次
- 累计巡检里程 **${t.todayKm.toFixed(1)} km**，区域覆盖率 **${t.coverage.toFixed(1)}%**，机队平均电量 **${t.avgBattery}%**
- AI 识别缺陷 **${t.defects}** 处，待处理告警 **${t.unhandledAlarms}** 条（其中严重 **${t.criticalAlarms}** 条）

#### 二、重点任务执行情况

| 任务 | 类型 | 状态 | 进度 | 缺陷 |
| --- | --- | --- | --- | --- |
${i}

#### 三、异常与告警

${l}

#### 四、AI 研判与建议

1. **风险处置**：${t.criticalAlarms>0?`当前仍有 **${t.criticalAlarms}** 条严重告警未闭环，建议 5 分钟内完成复核并指派处置工单。`:`严重告警均已闭环，保持常规值班响应即可。`}
2. **机队管理**：${d}，建议在下一轮任务排班前优先完成补能。
3. **任务调度**：待执行任务 **${f}** 个、已暂停 **${p}** 个，建议优先启动高优先级任务，并结合电量情况错峰派发。

> 本报告由演示环境内置规则引擎基于实时仿真数据自动生成，可一键导出为 Markdown 文件。`}(l):/告警|异常|报警|alarm|风险/i.test(u)?function(e){let t=e.alarms.filter(e=>!e.handled),n=t.filter(e=>e.level===`critical`).length,r=t.filter(e=>e.level===`warning`).length,i=t.filter(e=>e.level===`info`).length,a=t.length?t.slice(0,6).map((t,n)=>`${n+1}. ${o(t.level)} **${t.type}** · ${function(e,t){return t?e.drones.find(e=>e.id===t)?.name??t:`系统`}(e,t.droneId)}
   ${t.message}（${s(t.ts)}）`).join(`
`):`- 当前没有未处理告警，系统运行平稳。`,c=new Map;for(let t of e.alarms)c.set(t.type,(c.get(t.type)??0)+1);let l=[...c.entries()].sort((e,t)=>t[1]-e[1]).slice(0,3),u=l.length?l.map(([e,t])=>`**${e}**（${t} 次）`).join(`、`):`暂无`;return`### 实时告警分析

当前告警池共 **${e.alarms.length}** 条记录，其中未处理 **${t.length}** 条：严重 **${n}** 条 / 预警 **${r}** 条 / 提示 **${i}** 条。

#### 未处理告警（按时间倒序）

${a}

#### 高频告警类型

${u}。

#### 研判与建议

- **处置优先级**：严重告警 > AI 明火/热异常 > 设备类预警；严重告警建议 5 分钟内响应并联动无人机复核。
- **根因聚类**：${n>0?`禁飞区接近、偏离航线类告警与机场净空区周边的航线设计相关，建议复核 r-airport 航线安全缓冲距离。`:`当前无严重级别告警，重点关注图传链路与低电量返航类预警。`}
- **联动处置**：AI 识别类告警可自动生成处置工单并推送至对应值班人员；人工确认后点击「处理」即可闭环。

> 你可以继续问我「生成今日巡检报告」或「机队状态如何」。`}(l):/缺陷|识别|detect|AI\s*识别/i.test(u)?function(t){let n=e.reduce((e,t)=>e+t.value,0),r=e.map(e=>`| ${e.name} | ${e.value} | ${(e.value/n*100).toFixed(1)}% |`).join(`
`),i=[...e].sort((e,t)=>t.value-e.value).slice(0,3);return`### 缺陷识别统计分析

基于可见光、红外热成像、激光点云与多光谱等多源载荷，AI 识别模型运行正常：

- 平台累计识别缺陷 **${t.kpis.defects}** 处，综合识别准确率 **93.2%**，误报率 **4.1%**
- 缺陷高发类型 TOP3：${i.map(e=>`**${e.name}（${e.value} 处）**`).join(`、`)}
- 多源数据融合后，红外热成像对「明火热异常」的召回率最高（**96.4%**），激光点云对「塔基沉降」的形变检出更敏感

| 缺陷类型 | 数量 | 占比 |
| --- | --- | --- |
${r}

#### 处置建议

1. **绝缘子破损 / 异常发热**：集中在北区输电走廊，建议纳入下一轮精细化复检任务，并结合热成像载荷复核。
2. **违章施工**：高新园区与化工园区周界告警较多，建议将巡检频次由每日 1 次提升至每日 2 次。
3. **河道漂浮物**：东湖闸口为高发点位，可与水务部门建立漂浮物清理联动机制。

> 以上统计基于演示数据，切换「数据分析」页面可查看多源数据可视化大屏。`}(l):/任务|进度|计划|task/i.test(u)?function(e){let n=e.tasks.filter(e=>e.status===`running`),r=e.tasks.filter(e=>e.status===`paused`),i=e.tasks.filter(e=>e.status===`pending`),a=e.tasks.filter(e=>e.status===`completed`),o=n.length?n.map(e=>{let t=Math.max(1,Math.round((100-e.progress)/.32/60));return`- **${e.name}**（${e.id}）
  进度 \`${function(e){let t=Math.round(e/10);return`${`█`.repeat(t)}${`░`.repeat(10-t)}`}(e.progress)}\` ${Math.round(e.progress)}% · 已巡检 ${e.inspectedKm.toFixed(1)} / ${e.distanceKm.toFixed(1)} km · 缺陷 ${e.defects} 处 · 预计约 **${t} 分钟** 完成`}).join(`
`):`- 当前没有执行中的任务。`,s=r.length?r.map(e=>`- **${e.name}**（进度 ${Math.round(e.progress)}%）`).join(`
`):`- 无`,c=i.length?i.map(e=>`- **${e.name}** · 优先级 ${{high:`高`,medium:`中`,low:`低`}[e.priority]} · 航线「${function(e){return t.find(t=>t.id===e)?.name??e}(e.routeId)}」`).join(`
`):`- 无`;return`### 巡检任务执行评估

- 执行中 **${n.length}** 个 · 已暂停 **${r.length}** 个 · 待执行 **${i.length}** 个 · 今日已完成 **${a.length}** 个
- 今日完成架次 **${e.kpis.todayFlights}** 次，任务准点率 **96.8%**

#### 执行中任务

${o}

#### 已暂停任务

${s}

#### 待执行任务

${c}

#### 调度建议

1. 优先启动高优先级待执行任务，避免与返航/充电窗口冲突；
2. 已暂停任务可在「巡检任务」页面点击「继续」恢复航线，系统会自动重新派发对应无人机；
3. 若某任务执行无人机电量低于 20%，将自动返航并暂停任务，请及时改派空闲机。

> 你可以在「巡检任务」页面新建任务、暂停/继续/完成或取消任务，所有操作实时生效。`}(l):/机队|无人机|电池|电量|设备|状态|fleet/i.test(u)?function(e){let t=t=>e.drones.filter(e=>e.status===t).length,n=[...e.drones.filter(e=>e.status!==`offline`)].sort((e,t)=>e.battery-t.battery).slice(0,3),r=e.drones.filter(e=>e.status===`returning`);return`### 机队状态简报

- 在册 **${e.drones.length}** 架 · 在线 **${e.kpis.onlineDrones}** 架 · 离线 **${t(`offline`)}** 架
- 飞行作业 **${t(`patrol`)}** 架 · 悬停待命 **${t(`hover`)}** 架 · 返航中 **${t(`returning`)}** 架 · 充电中 **${t(`charging`)}** 架
- 机队平均电量 **${e.kpis.avgBattery}%**，当前利用率 **${e.kpis.utilization}%**

#### 电量关注（最低 3 架）

${n.map(e=>`- **${e.name}**（${e.id}）：电量 **${Math.round(e.battery)}%** · ${{patrol:`飞行作业`,hover:`悬停待命`,returning:`返航中`,charging:`充电中`,offline:`离线`}[e.status]} · ${e.model}`).join(`
`)}

#### 建议

1. ${r.length?`**${r.map(e=>e.name).join(`、`)}** 正在返航，预计很快进入机巢充电，请暂缓向其派发新任务。`:`当前无返航中无人机，机队可用性良好。`}
2. 低电量无人机完成补能前，建议优先将待执行任务指派给电量高于 60% 的空闲机。
3. 离线设备建议排查机巢供电与网络链路，避免影响应急巡检备份能力。

> 你可以在「实时监控」页面查看每架无人机的实时遥测与飞行轨迹。`}(l):/航线|优化|建议|route/i.test(u)?function(e){let r=t.map(e=>{let t=i(n(e)).toFixed(1);return`- **${e.name}**（${t} km，${e.closed?`闭合环线`:`往返航线`}，${e.points.length} 个航点）`}).join(`
`),a=e.drones.filter(e=>e.status!==`offline`&&e.battery<30).length;return`### 巡检航线优化建议

当前平台共配置 **${t.length}** 条巡检航线：

${r}

#### 优化建议

1. **机场净空缓冲**：机场净空区周界航线有多处航点距禁飞区边界不足 80 m，建议将安全缓冲距离提升至 100 m，并开启自动纠偏策略。
2. **错峰与续航**：当前低电量关注无人机 **${a}** 架，建议将长航线（机场净空区周界）拆分为两段接力执行，减少单架次续航压力。
3. **高频区域加密**：化工园区周界、北区输电走廊告警占比最高，建议在无人机起降点（机巢 A/B）之间增设加密航点，缩短应急响应时间。
4. **三维航线**：结合 3D 空域视图与地形高程数据，对山区段航线设置动态高度，降低撞山与信号遮挡风险。

> 以上建议基于当前演示数据生成，可在「3D 空域」页面查看航线与禁飞区的空间关系。`}(l):function(e,t){let n=e.kpis;return`你好，我是 **SkyGuard 智能巡检助手**（演示模式：内置规则引擎 + 实时业务数据）。

我接入了当前平台的机队遥测、巡检任务与告警中心，可以帮你：

- **生成巡检报告**：汇总今日里程、任务、缺陷与告警
- **分析实时告警**：定位高风险事件并给出处置优先级
- **统计缺陷识别**：多源载荷识别结果与占比分析
- **评估任务进度**：跟踪执行状态并预测完成时间
- **诊断机队状态**：在线率、电量与调度建议
- **优化巡检航线**：结合禁飞区与告警分布给出建议

**当前快照**：在线无人机 **${n.onlineDrones}/${n.totalDrones}** 架，执行中任务 **${n.activeTasks}** 个，今日巡检 **${n.todayKm.toFixed(1)} km**，未处理告警 **${n.unhandledAlarms}** 条。

${t?`我还没有理解「${t.slice(0,24)}」的具体意图，`:``}试试问我：**「生成今日巡检报告」**、**「分析当前告警」** 或 **「机队状态如何」**。`}(l,u)}export{c as buildAIReply};