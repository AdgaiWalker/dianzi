# 点子（DIANZI）

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![CI](https://github.com/AdgaiWalker/dianzi/actions/workflows/ci.yml/badge.svg)](https://github.com/AdgaiWalker/dianzi/actions/workflows/ci.yml)
[![Node.js 22](https://img.shields.io/badge/Node.js-22-339933.svg)](https://nodejs.org/)
[![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg)](https://www.typescriptlang.org/)
[![pnpm 10](https://img.shields.io/badge/pnpm-10-f69220.svg)](https://pnpm.io/)

> **创造，从一个点子开始。让每个点子都有下一步。**
>
> 点子（DIANZI）是一个围绕「想法捕捉、AI 结构化整理、同频回应、图谱关联与价值共创」的全栈 TypeScript 个人价值网络平台。

---

## 架构概览

扁平化 pnpm Workspace Monorepo（Node 22 + pnpm 10 + TypeScript 5.8）：

```text
dianzi/
├── api/                       # Vercel Serverless API 入口（直接复用 @dianzi/server）
├── packages/
│   ├── shared/                # @dianzi/shared         纯 TS 契约、分页/错误工具、敏感词引擎与 Drizzle Schema
│   ├── server/                # @dianzi/server         Hono + Drizzle ORM + PostgreSQL API (:4000)
│   ├── frontlife-web/         # @dianzi/web-campus     点子实践现场 (React 19 + Tailwind CSS v4 + Vite 6, :3001)
│   ├── admin-console/         # @dianzi/admin-console  管理后台 (React 19 + Tailwind CSS v3 + Vite 6, :3002)
│   └── dianzi-landing/        # @dianzi/landing        品牌落地页与开场动效 (React 18 + Vite 6, :3003)
├── docs/
│   └── INVARIANTS.md          # 31 条形式化不变量证明、反例修复记录与 29 个历史/线上 Bug 属性测试映射
├── specs/
│   └── PRD-dianzi-v1.md       # 点子 V1 规格文档
├── rules/                     # ast-grep 静态质量规则
├── PRD.md                     # 点子核心产品 PRD
└── .github/workflows/ci.yml   # GitHub Actions CI（含 PostgreSQL 16 集成测试）
```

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
AI_API_KEY=your-zhipu-api-key
AI_BASE_URL=https://open.bigmodel.cn/api/paas/v4
AI_MODEL=glm-4-flash
```

同步数据库 Schema 并写入种子数据：

```bash
pnpm --filter @dianzi/server db:push
pnpm --filter @dianzi/server db:seed
```

### 3. 启动本地开发

```bash
pnpm dev:server    # API 服务         http://localhost:4000
pnpm dev:web       # 点子实践现场     http://localhost:3001
pnpm dev:admin     # 管理后台         http://localhost:3002
pnpm dev:landing   # 品牌落地页       http://localhost:3003
```

---

## 质量门禁、属性测试与形式化不变量

本项目将历史与新发现的所有核心缺陷编码为 [`fast-check`](https://fast-check.dev/) 属性测试，并在 [`docs/INVARIANTS.md`](./docs/INVARIANTS.md) 中给出完整证明或反例→修复→复证链路：

```bash
pnpm typecheck     # 全工作区 tsc --noEmit
pnpm lint          # ESLint 严格检查（0 warnings）
pnpm scan          # ast-grep 静态扫描（rules/ 全部规则）
pnpm test          # 全量单元 + 属性测试（配置 DATABASE_URL 时同时运行 PostgreSQL 集成测试）
pnpm test:prop     # 专项运行全部 fast-check 属性测试
pnpm build         # 构建全部前端产物
pnpm bench         # 复现服务端核心热路径基准测试（含输出等价性断言）
pnpm check         # 一键执行 typecheck + lint + scan + test + build
```

---

## 性能基准（可复现）

运行 `pnpm bench` 可在本地复现以下热路径对比（每组测试在计时前均断言前后输出完全等价）：

| 热路径 | 数据规模 | 优化前 | 优化后 | 提升 |
| :--- | :--- | ---: | ---: | ---: |
| `queryIdeas` SQL 往返（N+1 → 单次 `LEFT JOIN`） | N=2,000 点子 | 2,001 次查询 | 1 次查询 | **2,001x 减少** |
| `queryIdeas` 标签筛选广场（50 次查询，倒排索引） | N=2,000 点子 | ~176 ms | ~0.19 ms | **~945x** |
| `linkByTagSimilarity` 增量关联（200 次整理） | N=2,000 语料 | ~13.1 ms | ~0.12 ms | **~109x** |
| `autoLinkEdges` 全量图谱构边（O(N²) → O(N) 倒排索引） | N=2,000 点子 | ~173 ms | ~2.29 ms | **~75x** |
| `checkSensitiveWords` 预编译正则快路径 | 50,000 次调用 | ~127 ms | ~16.6 ms | **~7.7x** |
| `frontlife-web` 首屏入口 JS Chunk | 生产构建 | 1,472 kB (490 kB gz) | 312 kB (100 kB gz) | **-78.8% (-79.6% gz)** |
| `dianzi-landing` 静态媒体与构建产物 | 生产构建 | 8.91 MB 媒体 / 6.7 MB dist | 432 KB 媒体 / 692 KB dist | **-95.1% 媒体 / -89.9% dist** |

---

## 部署

### Docker Compose

```bash
export POSTGRES_PASSWORD="your-strong-db-password"
export JWT_SECRET="your-strong-jwt-secret"
./deploy.sh
```

服务端口：`:4000`（API）、`:3001`（实践现场）、`:3002`（管理后台）、`:3003`（品牌落地页）。

### Railway / Vercel

- **Railway**：根目录 `railway.toml` + `Dockerfile` / `Dockerfile.railway` 直接构建并运行 `@dianzi/server`（健康检查 `/api/health`）。
- **Vercel**：根目录 `vercel.json` + `api/index.ts` & `api/[...path].ts` 暴露 Hono API；各前端包内置同源 `/api/*` 路由配置。

---

## 许可证

本项目采用 [Apache License 2.0](./LICENSE) 开源许可。
