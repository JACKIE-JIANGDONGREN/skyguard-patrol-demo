# SkyGuard · 无人机低空巡检与智能管理平台（前端演示项目）

面向「无人机低空巡检与智能管理平台」的前端演示项目：覆盖 **实时遥测、GIS 空域、3D 可视化、巡检任务、FLV/HLS 视频流、数据分析大屏、AI 对话与智能报告生成** 等完整业务闭环。

项目**零外部依赖**：GIS 地图（SVG 自绘）、3D 空域（three.js）、实时视频（Canvas 模拟）、AI 助手（内置规则引擎 + 流式输出）均由前端与内置 Mock 服务提供，`npm install && npm run dev` 即可完整演示；地图巡检模块已接入**高德地图在线瓦片**（无需 API Key，断网自动降级为内置离线底图）。

## 技术栈

| 分类 | 选型 |
| --- | --- |
| 框架 | Vue 3.5（`<script setup>` + Composition API）· TypeScript 5.9（strict）· Vite 8 |
| 状态 / 路由 | Pinia 3（setup store）· Vue Router 4（路由懒加载） |
| 可视化 | ECharts 6（折线 / 柱状 / 饼图 / 雷达 / 热力 / 海量散点）· three.js 0.188（WebGL 3D + OrbitControls） |
| 实时通信 | 原生 WebSocket（1 Hz 遥测推送、心跳 ping/pong、断线自动重连）· Fetch 流式读取（AI 逐字输出） |
| Mock 服务 | Vite 插件内置 Node.js REST + `ws` WebSocket 服务（`dev` / `preview` 均可用，无需单独启动后端） |

## 页面与功能

| 路由 | 页面 | 核心能力 |
| --- | --- | --- |
| `/dashboard` | 运营总览 | KPI 卡片、全域空域缩略图（点击跳转实时监控）、机群状态分布、实时告警处理、近 7 日趋势、执行中任务 |
| `/monitor` | 实时监控 | 机群列表（搜索 / 状态筛选）、GIS 矢量地图（缩放 / 拖拽 / 航线动画 / 禁飞区 / 机巢 / 选中聚焦）、单机实时遥测（电量环、姿态、链路、任务进度） |
| `/airspace` | 3D 空域 | three.js 三维场景：建筑 / 河道 / 储罐 / 跑道 / 机巢 / 巡检航线 / 禁飞区 / 24 架无人机；自动巡航、射线拾取选中、定位与复位视角 |
| `/map-patrol` | 地图巡检 | 对接高德地图（GCJ-02）：标准地图 / 卫星影像切换、Web Mercator 瓦片渲染与离线降级、巡检航线流动动画 / 禁飞区 / 机巢 / 实时机群叠加、目标搜索、图层开关、航线聚焦、跟随选中与经纬度遥测 |
| `/tasks` | 巡检任务 | 状态标签页、搜索、状态机操作（开始 / 暂停 / 继续 / 完成 / 取消）、新建任务弹窗（航线、无人机可用性校验、优先级）、任务详情与航线预览 |
| `/video` | 视频监控 | 2×2 多路实时画面（FLV / HLS 标识）、AI 目标检测框与 HUD、暂停 / 继续、截图下载 PNG、单画面放大、暂停全部 |
| `/analytics` | 数据分析 | 时间范围切换（今日 / 近 7 日 / 近 30 日）、趋势双轴图、缺陷类型环形图、多源感知雷达、区域风险热力图、风险清单、**1 万 / 5 万 / 10 万点海量散点渲染耗时实测** |
| `/assistant` | AI 智能助手 | 提示词模板、实时业务上下文注入、流式 Markdown 回复、停止生成、复制、**一键导出巡检报告 `.md`** |

## 与岗位技术点的对应

| 岗位关键点 | 项目落点 |
| --- | --- |
| Vue3 / React + TypeScript + Vite | Vue 3 + TS strict + Vite 8；`vue-tsc --noEmit` 全量类型检查，`npm run build` 集成于构建流程 |
| WebSocket 实时数据 | `mock/vitePlugin.ts` 的 `/ws/telemetry` 每秒广播遥测；`src/stores/fleet.ts` 负责连接、心跳、RTT 延迟、指数退避自动重连 |
| GIS 地图可视化 | `src/components/map/AirspaceMap.vue`：SVG 矢量底图，支持滚轮缩放、拖拽平移、双击复位、无人机选中聚焦、航线流动动画、电子围栏与机巢图层；`src/components/map/GaodePatrolMap.vue`：对接高德地图栅格瓦片（标准 / 卫星），世界坐标经 `src/utils/geo.ts` 映射为 GCJ-02 经纬度并叠加至真实底图 |
| 3D 可视化 | `src/views/Airspace3DView.vue`：three.js 场景、OrbitControls、CatmullRom 航线、Extrude 禁飞区、射线拾取、选中高亮、WebGL 不可用降级提示 |
| 实时视频流 FLV / HLS | `src/components/SimVideoFeed.vue`：Canvas 逐帧绘制 4 类业务画面 + 目标检测框 + HUD（LIVE / 协议 / 码率 / 时延）；`VideoView` 支持暂停、截图、放大（真实环境替换为 `flv.js` / `hls.js` 即可） |
| 数据仪表盘 / 统计分析 | `DashboardView`、`AnalyticsView`：ECharts 按需注册、响应式 resize、双轴趋势、环形图、雷达、热力图；海量点场景开启 `large` 模式、关闭动画与交互 |
| 大模型对话 / 提示词工程 | `AssistantView` + `mock/ai.ts`：系统能力说明 + 快捷提示词模板 + 实时业务上下文（在线数 / 任务 / 告警 / 里程）注入 + 分块流式响应 + 安全 Markdown 渲染 + 中断控制 |
| 智能报告生成 | 提问「生成今日巡检报告」→ 结合实时 KPI、任务、告警生成结构化报告（含表格、引用、AI 研判），支持复制与导出 `.md` 文件 |
| 巡检任务管理 | 任务状态机（待执行 → 执行中 ⇄ 已暂停 → 已完成 / 已取消）、无人机可用性校验（离线 / 返航 / 电量 < 25% / 任务冲突）、未分配任务自动派机 |
| 前端架构与工程化 | 组件化拆分（base / layout / map / 业务组件）、Pinia 统一状态、按路由代码分割、工具层（ECharts 按需注册、Markdown 渲染、格式化、标签映射）、统一深色设计令牌 |
| Node.js 基础 | Vite 插件内实现 REST 路由、JSON 校验、WebSocket 升级握手与广播、流式文本输出 |
| 异步与状态管理 | `AbortController` 流式中断、请求竞态序号保护、轮询与 WS 并行、失败重试与友好错误提示 |

## 快速开始

要求 Node.js 20.19+（推荐 22+）。

```bash
npm install
npm run dev        # http://localhost:5173

npm run build      # vue-tsc 类型检查 + 生产构建
npm run preview    # http://localhost:4173（Mock 服务同样可用）
npm run typecheck  # 仅类型检查
```

> 不需要数据库、不需要额外启动后端，也不需要任何 API Key；所有数据由 Vite 插件内置的仿真引擎提供。

## 推荐演示动线

1. **运营总览**：查看 KPI 与告警，点击告警「处理」闭环；点击地图任意无人机自动跳转实时监控并选中。
2. **实时监控**：左侧搜索 / 筛选机群，点击无人机后地图自动聚焦，右侧遥测每秒刷新（电量、高度、速度、链路、任务进度）。
3. **3D 空域**：默认自动巡航，可点击无人机查看选中卡片，或使用「定位选中 / 复位视角」。
4. **地图巡检**：在高德真实底图上切换「标准地图 / 卫星影像」与图层开关，搜索或点击左侧航线聚焦，点击地图无人机查看经纬度与实时遥测，开启「跟随选中」体验目标追踪。
4. **巡检任务**：点击「新建任务」选择航线与无人机（列表仅展示电量 ≥ 25% 的可用机）创建 → 开始 / 暂停 / 继续 / 完成 / 取消；点击「详情」查看航线示意。
5. **视频监控**：单路暂停 / 截图（PNG 下载）/ 放大观看（Esc 退出），或「暂停全部」。
6. **数据分析**：切换「今日 / 近 7 日 / 近 30 日」；在最下方切换 1 万 / 5 万 / 10 万点观察 Canvas 渲染耗时。
7. **AI 智能助手**：点击左侧模板「生成今日巡检报告」→ 观察逐字流式输出与 Markdown 表格渲染 → 点击「下载 .md」导出报告；也可在生成中点「停止生成」或输入自定义问题（Enter 发送，Shift+Enter 换行）。

## 目录结构

```
skyguard/
├─ mock/                    # 内置 Mock 服务（运行在 Vite 插件中）
│  ├─ data.ts               # 航线 / 禁飞区 / 机巢 / 视频源 / 缺陷 / 风险等静态数据与生成器
│  ├─ engine.ts             # 仿真引擎：24 架无人机、1Hz tick、任务状态机、告警、KPI、分析聚合
│  ├─ ai.ts                 # AI 助手规则引擎：意图路由 + 实时业务上下文 → Markdown 回复
│  └─ vitePlugin.ts         # REST 中间件 + WebSocket(/ws/telemetry) 升级与广播 + 流式 AI 输出
├─ shared/
│  └─ types.ts              # 前后端共享类型：Drone / Task / Alarm / WS 协议消息等
├─ src/
│  ├─ components/
│  │  ├─ base/              # Panel、EChart、StatCard、Sparkline、Modal、ToastHost、Icon
│  │  ├─ layout/AppShell.vue# 侧栏 / 顶栏 / 连接状态 / 时钟 / 内容区
│  │  ├─ map/AirspaceMap.vue# SVG GIS 地图（缩放 / 拖拽 / 聚焦 / 动画航线）
│  │  ├─ map/GaodePatrolMap.vue # 高德瓦片地图（Web Mercator / 拖拽缩放 / 叠加层 / 离线降级）
│  │  ├─ DroneTelemetryCard.vue
│  │  └─ SimVideoFeed.vue   # Canvas 模拟实时视频流 + HUD + 检测框
│  ├─ views/                # 7 个业务页面（路由级懒加载）
│  ├─ stores/               # fleet（实时机群/任务/告警 + WS 连接）、toast
│  ├─ services/             # api.ts（REST）、ai.ts（流式对话）
│  ├─ utils/                # echarts 按需注册、markdown 安全渲染、format、labels、palette
│  ├─ composables/useNow.ts
│  ├─ router/index.ts
│  └─ styles/main.css       # 深色大屏设计令牌与基础样式
├─ vite.config.ts           # Vue 插件 + Mock 服务插件 + 别名 + 端口
└─ package.json
```

## 内置 Mock 服务协议

### REST

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/snapshot` | 全量快照（连接初始化 / 调试用） |
| GET | `/api/overview` | 运营总览：KPI、7 日趋势、状态分布、执行中任务 |
| GET | `/api/analytics?range=day\|week\|month` | 分析数据：趋势、缺陷类型、雷达、热力、风险清单 |
| GET | `/api/drones` / `/api/tasks` / `/api/alarms` / `/api/routes` / `/api/videos` | 业务列表 |
| POST | `/api/tasks` | 新建任务（校验名称、航线、无人机离线等） |
| PATCH | `/api/tasks/:id` | 任务状态流转：`{ "status": "running" \| "paused" \| "completed" \| "cancelled" }` |
| POST | `/api/alarms/:id/ack` | 确认处理告警 |
| POST | `/api/ai/chat` | AI 对话，`text/plain` 分片流式返回（模拟逐字输出） |

错误统一返回非 2xx + `{ "error": "错误说明" }`。

### WebSocket `/ws/telemetry`

- 服务端 → 客户端：`snapshot`（连接即发全量）、`telemetry`（1 Hz 机群遥测）、`tasks`、`alarms`、`pong`
- 客户端 → 服务端：`{ "type": "ping", "t": 时间戳 }`，用于计算链路 RTT
- 断线后前端按 0.8s → 8s 指数退避自动重连

## 关键设计说明

- **单进程演示**：Mock REST + WebSocket 通过 Vite 插件挂载到 Dev Server / Preview Server 的中间件与 `upgrade` 事件上，一个命令即可完整运行；升级后路径严格限定 `/ws/telemetry`，不影响 Vite HMR。
- **数据流**：`engine`（服务端仿真）→ WebSocket 广播 → `fleet` store（唯一数据源）→ 各页面响应式渲染；任务 / 告警操作走 REST 后由服务端广播最新状态，避免前后端状态不一致。
- **仿真引擎**：24 架无人机沿 5 条航线飞行，电量随航程衰减、低于 20% 自动返航并在机巢充电，任务进度联动缺陷数，随机事件与阈值告警持续产生动态告警。
- **流式 AI**：服务端按 2~6 个字符分片输出，前端用 `ReadableStream` 增量拼接；`AbortController` 支持随时停止；Markdown 渲染器在解析前做 HTML 转义，杜绝注入。
- **海量数据渲染**：10 万点散点使用 `large` 模式、关闭动画 / 交互，并在 `setOption` + `zr.flush()` 后实测耗时，对比不同点数的渲染性能。
- **3D 与 2D 坐标统一**：以地图 1000×620 世界坐标按 0.1 缩放映射到 three.js 平面，2D 地图与 3D 空域中的航线、禁飞区、机巢位置保持一致。

## 接入真实生产环境

| 演示实现 | 生产替换建议 |
| --- | --- |
| `GaodePatrolMap.vue` 高德瓦片地图 | 可直接替换为高德 JS API（`AMap.Map` + `AMap.Marker` / `AMap.Polyline`），或扩展 `tileUrl` 适配百度地图 / Mapbox GL 与真实无人机轨迹 |
| `Airspace3DView.vue` three.js 场景 | CesiumJS + 3D Tiles / 地形影像，或基于真实高程与倾斜摄影的 three.js 场景 |
| `SimVideoFeed.vue` Canvas 画面 | `flv.js`（HTTP-FLV）/ `hls.js`（HLS）播放网关转发的真实视频流，叠加 AI 检测框（WebSocket 推送） |
| `mock/vitePlugin.ts` | Node.js（NestJS / Fastify）或 Python（FastAPI）实现同一 REST / WS 协议，接入真实飞控、机巢、视频网关与告警中心 |
| `mock/ai.ts` | 对接真实大模型网关：保持 `POST /api/ai/chat` 的流式协议，服务端做系统提示词、业务上下文注入（RAG / Function Calling）与报告模板编排 |

## 说明

- 地图巡检页通过浏览器直接请求高德公开栅格瓦片（标准 / 卫星），无需 API Key；若网络不可用会自动切换为内置离线网格底图并支持重新加载，其余页面不依赖任何第三方云服务；刷新页面后 Mock 数据会重置。
- 推荐使用 Chrome / Edge 最新版，桌面分辨率 ≥ 1440×900 体验最佳。
