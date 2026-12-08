# 点子框架（DIANZI Framework）

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![CI](https://github.com/AdgaiWalker/dianzi/actions/workflows/ci.yml/badge.svg)](https://github.com/AdgaiWalker/dianzi/actions/workflows/ci.yml)
[![Node.js 22](https://img.shields.io/badge/Node.js-22-339933.svg)](https://nodejs.org/)
[![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg)](https://www.typescriptlang.org/)
[![pnpm 10](https://img.shields.io/badge/pnpm-10-f69220.svg)](https://pnpm.io/)

> **零场景锁定 · 配置驱动 · 极简交互 · AI 结构化推进**
>
> 点子框架（DIANZI）是一套 **100% 场景无关**的全栈 TypeScript 开源框架，面向知识空间、结构化讨论、资源目录与 AI 点子孵化器。代码库内不硬编码任何垂直行业或业务场景，仅通过声明式 `FrameworkConfig`（JSON / API / 控制台在线配置）即可在数分钟内装配并上线任意社区、知识库、内部协作台或想法孵化垂直站点。

---

## 核心特性

- **零场景锁定（自动化中立门禁）**：所有文案、工作区、空间分类、讨论标签、成员核验字段、功能开关与 AI 系统提示词均由 `FrameworkConfig` 声明驱动；根目录 `scripts/check-framework-neutrality.mjs`（`pnpm check:neutrality`）接入 `pnpm check` 与 CI，任何场景硬编码词合入即自动阻断。
- **配置驱动的一体化前端与控制台**：
  - `@dianzi/web`（`:3001`）：自动拉取 `GET /api/framework/config` 动态渲染标题、品牌、首页主检索、空间目录（`/spaces`）、条目详情（`/entry/:id`）、点子孵化器（`/ideas`）、检索与 AI 兜底（`/search`）及自定义核验表单（`/me`）。
  - `@dianzi/admin-console`（`:3002`）：根据 `FrameworkConfig.workspaces` 自动适配单/多工作区切换器，内置 `ConfigPage` 支持在线编辑并热更新全局 `FrameworkConfig`（`PUT /api/admin/framework-config`）。
- **AI 结构化推进与图谱关联**：内置 `/api/ideas` 点子提交、AI 结构化拆解、引力反馈与 O(N) 倒排索引自动构边，AI 系统前置上下文完全从当前 `FrameworkConfig.ai` 动态派生。
- **极简交互与安全守卫（`INTERACTION_LEDGER.md`）**：全量前端贯彻无框单焦点舞台、按需显现、WebKit `500ms` IME 守卫、`data-user-dirty` 脏输入防覆写、`L0–L4` 风险分层与原生 `<dialog>` `L3` 高危确认、`L4` 凭据脱敏与负向 Prompt 护栏。
- **形式化不变量与 `fast-check` 属性测试**：全部核心领域算法、配置归一化、鉴权边界与前端状态机均写入 [`docs/INVARIANTS.md`](./docs/INVARIANTS.md) 并由可执行属性测试持续守护。

---

## 架构概览

扁平化 pnpm Workspace Monorepo（Node 22 + pnpm 10 + TypeScript 5.8）：

```text
dianzi/
├── api/                                   # Vercel Serverless API 入口（直接复用 @dianzi/server）
├── packages/
│   ├── shared/                            # @dianzi/shared         FrameworkConfig 契约/归一化、通用 API 契约、ux-guard、分页与敏感词引擎
│   ├── server/                            # @dianzi/server         Hono + Drizzle ORM + PostgreSQL 场景无关框架 API (:4000)
│   ├── web/                               # @dianzi/web            配置驱动框架前台应用 (React 19 + Tailwind CSS v4 + Vite 6, :3001)
│   ├── admin-console/                     # @dianzi/admin-console  动态多工作区框架控制台与在线配置器 (React 19 + Tailwind CSS v3 + Vite 6, :3002)
│   └── dianzi-landing/                    # @dianzi/landing        框架展示页与宣纸开场动效 (React 18 + Vite 6, :3003)
├── scripts/
│   └── check-framework-neutrality.mjs     # 自动化框架中立门禁（零场景词校验）
├── docs/
│   └── INVARIANTS.md                      # 形式化不变量证明、反例修复记录与 fast-check 属性测试全量映射
├── INTERACTION_LEDGER.md                  # 唯一活交互账本（L0-L4 授权边界与 TB-01..TB-07 机器断言）
├── rules/                                 # ast-grep 静态质量规则
├── specs/PRD-dianzi-v1.md                 # 点子核心推进引擎 V1 规格
├── PRD.md                                 # 点子核心理念与产品定位
└── .github/workflows/ci.yml               # GitHub Actions CI（中立门禁 + 全量测试 + PostgreSQL 16 集成测试）
```

---

## 5 分钟定制任意业务场景

通过 `FrameworkConfig`（定义于 [`packages/shared/src/framework-config.ts`](./packages/shared/src/framework-config.ts)）可将框架快速装配为任意垂直应用，提供三种定制方式：

### 方式 1：框架控制台在线热更新（推荐）

1. 启动服务并访问框架控制台 `http://localhost:3002/`（本地种子管理员账号：`admin` / `password`）。
2. 进入「系统配置」，直接编辑品牌名称/副标题、主标题、检索占位词、讨论标签与色调、功能开关（`ideasEnabled` / `discussionsEnabled` / `verificationEnabled` / `aiAssistEnabled`）及 `ai.systemRole`。
3. 通过原生 `<dialog>` `L3` 确认保存，服务端经 `PUT /api/admin/framework-config` 校验归一化后写入 PostgreSQL `site_configs` 并同步 `workspaces`，前台与控制台实时生效。

### 方式 2：通过 HTTP API 推送声明式 JSON 配置

```bash
curl -X PUT http://localhost:4000/api/admin/framework-config \
  -H "Authorization: Bearer <ADMIN_JWT>" \
  -H "x-dianzi-workspace: default" \
  -H "Content-Type: application/json" \
  -d '{
    "brand": {
      "name": "Acme Knowledge Hub",
      "shortName": "Acme Hub",
      "tagline": "团队知识沉淀与方案推进工作台",
      "footerText": "Powered by DIANZI Framework"
    },
    "workspaces": [
      { "id": "default", "label": "默认工作区" },
      { "id": "engineering", "label": "研发空间" }
    ],
    "labels": {
      "heroHeadline": "检索文档、发起讨论、推进下一个产品方案",
      "searchPlaceholder": "搜索知识条目、空间或提案...",
      "spaceLabel": "专栏",
      "entryLabel": "文档",
      "feedLabel": "动态",
      "ideaLabel": "提案",
      "memberLabel": "成员",
      "directoryLabel": "资源库"
    },
    "postTags": [
      { "id": "rfc", "label": "RFC", "tone": "accent" },
      { "id": "qa", "label": "问答", "tone": "info" },
      { "id": "retro", "label": "复盘", "tone": "neutral" },
      { "id": "tool", "label": "工具", "tone": "success" }
    ],
    "verificationFields": [
      { "key": "organization", "label": "所属部门", "placeholder": "输入团队或部门名称", "required": true },
      { "key": "identifier", "label": "工号/编号", "placeholder": "输入成员核验编号", "required": true }
    ],
    "ai": {
      "systemRole": "你是 Acme Knowledge Hub 的内部协作助手，协助团队检索文档、整理复盘与拆解提案。",
      "guidelines": [
        "严格遵循当前工作区隔离边界，不编造未提供的事实。",
        "输出结构清晰、可直接落地执行的中文建议。"
      ]
    },
    "features": {
      "ideasEnabled": true,
      "discussionsEnabled": true,
      "verificationEnabled": true,
      "aiAssistEnabled": true
    }
  }'
```

### 方式 3：环境变量与默认配置基线

- 使用 `WORKSPACE=default` 与 `LOCK_WORKSPACE=1` 在服务端锁定单工作区边界（防客户端伪造 `x-dianzi-workspace` 请求头）。
- 如需自定义冷启动默认基线，直接调整 `packages/shared/src/framework-config.ts` 中的 `DEFAULT_FRAMEWORK_CONFIG` 与 `packages/shared/src/framework-seed.ts`。

---

## 快速开始

### 1. 安装依赖

要求 Node.js `>=22` 与 pnpm `10.x`：

```bash
pnpm install --frozen-lockfile
```

### 2. 配置环境变量

在 `packages/server/.env` 中配置 PostgreSQL 与可选的 AI 网关参数（前端构建产物不持有任何 API Key）：

```dotenv
DATABASE_URL=postgres://postgres:postgres@localhost:5432/dianzi
JWT_SECRET=replace-with-a-strong-random-secret
WORKSPACE=default
AI_API_KEY=your-ai-api-key
AI_BASE_URL=https://open.bigmodel.cn/api/paas/v4
AI_MODEL=glm-4-flash
```

同步数据库 Schema 并写入中立框架种子数据：

```bash
pnpm --filter @dianzi/server db:push
pnpm --filter @dianzi/server db:seed
```

默认种子账号（工作区 `default`，统一初始密码 `password`）：
- `admin`（管理员）
- `editor`（编辑 / 维护者）
- `member`（普通成员）

### 3. 启动本地开发

```bash
pnpm dev:server    # 框架 API 服务     http://localhost:4000
pnpm dev:web       # 框架前台应用      http://localhost:3001
pnpm dev:admin     # 框架控制台        http://localhost:3002
pnpm dev:landing   # 框架展示页        http://localhost:3003
```

---

## 质量门禁、中立校验与形式化不变量

本项目通过自动化中立门禁、`ast-grep` 静态扫描、`fast-check` 属性测试及 PostgreSQL 集成测试构成完整质量防线（详见 [`docs/INVARIANTS.md`](./docs/INVARIANTS.md) 与 [`INTERACTION_LEDGER.md`](./INTERACTION_LEDGER.md)）：

```bash
pnpm check:neutrality  # 自动化框架中立门禁（零场景词）
pnpm typecheck         # 全工作区 tsc --noEmit
pnpm lint              # ESLint 严格检查（0 warnings）
pnpm scan              # ast-grep 静态扫描（rules/ 全部规则）
pnpm test              # 全量单元 + 属性测试（配置 DATABASE_URL 时同时运行 PostgreSQL 集成测试）
pnpm test:prop         # 专项运行全部 fast-check 属性测试
pnpm build             # 构建全部前端产物
pnpm bench             # 复现服务端核心热路径基准测试（含输出等价性断言）
pnpm check             # 一键执行 check:neutrality + typecheck + lint + scan + test + build
```

---

## 性能基准（可复现）

运行 `pnpm bench` 可在本地复现以下热路径对比（每组测试在计时前均断言前后输出完全等价）：

| 热路径 | 数据规模 | 优化前 | 优化后 | 提升 |
| :--- | :--- | ---: | ---: | ---: |
| `queryIdeas` SQL 往返（N+1 → 单次 `LEFT JOIN`） | N=2,000 点子 | 2,001 次查询 | 1 次查询 | **2,001x 减少** |
| `queryIdeas` 标签筛选广场（50 次查询，倒排索引） | N=2,000 点子 | ~176 ms | ~0.24 ms | **~724x** |
| `linkByTagSimilarity` 增量关联（200 次整理） | N=2,000 语料 | ~13.1 ms | ~0.09 ms | **~140x** |
| `autoLinkEdges` 全量图谱构边（O(N²) → O(N) 倒排索引） | N=2,000 点子 | ~173 ms | ~1.96 ms | **~88x** |
| `checkSensitiveWords` 预编译正则快路径 | 50,000 次调用 | ~127 ms | ~16.5 ms | **~7.7x** |
| `@dianzi/web` 首屏入口 JS Chunk | 生产构建 | 1,472 kB (490 kB gz) | 346.16 kB (110.82 kB gz) | **-76.5% (-77.4% gz)** |
| `@dianzi/landing` 静态媒体与构建产物 | 生产构建 | 8.91 MB 媒体 / 6.7 MB dist | 432 KB 媒体 / 692 KB dist | **-95.1% 媒体 / -89.9% dist** |

---

## 部署

### Docker Compose

```bash
export POSTGRES_PASSWORD="your-strong-db-password"
export JWT_SECRET="your-strong-jwt-secret"
export WORKSPACE="default"
./deploy.sh
```

服务端口：`:4000`（API）、`:3001`（框架前台）、`:3002`（框架控制台）、`:3003`（框架展示页）。

### Railway / Vercel

- **Railway**：根目录 `railway.toml` + `Dockerfile` / `Dockerfile.railway` 直接构建并运行 `@dianzi/server`（健康检查 `/api/health`）。
- **Vercel**：根目录 `vercel.json` + `api/index.ts` & `api/[...path].ts` 暴露 Hono API；各前端包内置同源 `/api/*` 路由配置。

---

## 许可证

本项目采用 [Apache License 2.0](./LICENSE) 开源许可。
