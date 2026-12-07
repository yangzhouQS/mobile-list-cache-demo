# mobile-list-cache-demo

移动端「列表缓存」演示项目：完整的前后端分离示例，核心是自研的路由级长期缓存组件 **PageCache**，用于演示移动端经典交互——**列表页 → 详情/编辑页 → 返回列表不丢状态**。

## 技术栈

| 端 | 技术 |
| --- | --- |
| 前端 `frontend/` | Vue 3 + Vue Router 4 + Vite + TDesign Mobile Vue（全量注册）+ vue-page-stack |
| 后端 `backend/` | NestJS 12 + better-sqlite3（SQLite 真实接口，非 mock） |
| 测试 | Vitest 单元测试 + Playwright e2e |

## 功能特性

- **路由级长期缓存（PageCache）**：自研组件，对标 vue-page-stack / 官方 KeepAlive，但按路由 key 缓存、离屏保留 DOM、不拦截路由。列表页滚动位置、筛选条件、已加载数据在跳转详情/编辑后均不丢失
- **列表滚动触底自动加载**：订单列表 / 库存列表均支持分页加载更多
- **下拉刷新**：受控 loading（数据返回立即收起，不靠超时兜底）
- **关键词搜索**：订单按客户、库存按物料名称/编码（后端过滤）
- **列表按时间倒序**：订单按创建时间、库存按更新时间，新的在前
- **新增页双模式**：材料支持手输 / 从选项列表选择（跳转选择页前快照表单，返回不丢字段）
- **表单校验与详情回显**：新增/编辑分离，详情只读回显

## 页面结构

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `/order-list` | 订单列表 | 触底分页 / 下拉刷新 / 搜索 |
| `/order-add` · `/order-edit/:id` · `/order-detail/:id` | 订单新增 / 编辑 / 详情 | 材料多选、表单快照 |
| `/select/:type` | 选项选择页 | 供表单跳转选择（带返回值） |
| `/stock`（嵌套 `list` / `list/detail/:id` / `list/edit/:id` / `report`） | 库存列表 / 详情 / 编辑 / 报表 | 嵌套路由演示 |

## 快速开始

```bash
# ① 启动后端（NestJS + SQLite，端口 3000）
cd backend
npm install
npm run start:dev

# ② 启动前端（Vite，端口 5175，/api 已代理到 backend）
cd frontend
npm install
npm run dev
```

打开 http://localhost:5175 即可。前端 `/api` 前缀的请求由 vite 代理转发到后端。

## 测试

```bash
cd frontend
npm run test:unit   # Vitest 单元测试（tests/unit）
npm run test:e2e    # Playwright e2e（自动拉起 vite dev server + backend API）
npm run test        # 单测 + e2e
npm run typecheck   # vue-tsc --noEmit
```

## 目录结构

```
├─ frontend/                 # Vue 3 前端
│  ├─ src/
│  │  ├─ api/                # 接口封装（order / stock）
│  │  ├─ components/         # PageCache 路由级缓存组件
│  │  ├─ router/             # 路由定义
│  │  ├─ utils/              # request / list-keep-alive / page-cache-control / selection-holder
│  │  ├─ views/
│  │  │  ├─ order/           # 订单：列表 / 新增 / 编辑 / 详情
│  │  │  ├─ select/          # 选项选择页
│  │  │  └─ stock/           # 库存：列表（嵌套路由）/ 编辑 / 详情 / 报表
│  │  └─ main.ts
│  ├─ tests/                 # 单测 + e2e
│  └─ AGENTS.md              # 面向 AI 编码代理的项目说明（人类开发者也可作为快速上手文档）
├─ backend/                  # NestJS 后端（orders / stocks / options 模块 + SQLite）
└─ docs/                     # 项目文档
```

## 核心机制：PageCache

官方 KeepAlive 按组件名缓存、vue-page-stack 按路由拦截缓存；`PageCache` 的差异在于**按路由 key 缓存 vnode、离屏保留 DOM、不拦截路由跳转**：

- 列表页 → 详情页：列表 vnode 被缓存（含滚动位置与已加载数据）
- 详情页 → 返回：直接恢复缓存的 DOM，不重新请求
- 需要刷新时由页面显式触发（如下拉刷新）

实现细节见 `frontend/src/components/page-cache.ts` 与 `frontend/AGENTS.md`。
