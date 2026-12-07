# AGENTS.md

Repository guidance for AI coding agents working in `dianzi`.

## Architecture

Flat pnpm workspace monorepo (Node 22, pnpm 10, full-stack TypeScript). Run all commands from the repository root.

```text
packages/
├── shared/          @dianzi/shared          Pure TS types, API contracts, Drizzle schema & shared helpers
├── server/          @dianzi/server          Hono + Drizzle ORM + PostgreSQL API  → :4000
├── frontlife-web/   @dianzi/web-campus      点子实践现场 (React 19 + Tailwind CSS v4 + Vite 6) → :3001
├── admin-console/   @dianzi/admin-console   管理后台 (React 19 + Tailwind CSS v3 + Vite 6) → :3002
└── dianzi-landing/  @dianzi/landing         点子品牌落页 (React 18 + Vite 6) → :3003
```

## Key Documents

- **产品 PRD（主文档）**：[PRD.md](./PRD.md)
- **点子 V1 规格**：[specs/PRD-dianzi-v1.md](./specs/PRD-dianzi-v1.md)
- **形式化不变量与属性测试映射**：[docs/INVARIANTS.md](./docs/INVARIANTS.md)

## Commands

```bash
# Install dependencies (strict lockfile)
pnpm install --frozen-lockfile

# Dev servers
pnpm dev:server    # API :4000
pnpm dev:web       # frontlife-web :3001
pnpm dev:admin     # admin-console :3002
pnpm dev:landing   # dianzi-landing :3003

# Quality gates
pnpm typecheck     # tsc --noEmit across all workspace packages
pnpm lint          # ESLint across packages with lint configured
pnpm scan          # ast-grep static rules (rules/)
pnpm test          # Vitest unit, property, and (when DATABASE_URL is set) Postgres integration tests
pnpm test:prop     # Run fast-check property-based test suites across workspace
pnpm build         # Production build for all apps
pnpm bench         # Server hot-path performance benchmark
pnpm check         # Full gate: typecheck + lint + scan + test + build

# Database (Drizzle)
pnpm --filter @dianzi/server db:push
pnpm --filter @dianzi/server db:seed
```

## Key Patterns

### 1. Server Three-Layer Architecture (`@dianzi/server`)
Each module under `packages/server/src/modules/` follows `routes → service → repository`:
- `routes.ts`: Request parsing, input validation, HTTP envelope responses.
- `service.ts`: Domain rules, AI gateway orchestration, pure algorithmic logic.
- `repository.ts`: Batched Drizzle ORM persistence (avoid N+1 queries; use indexed lookups).

### 2. Shared Package (`@dianzi/shared`)
- Pure TypeScript with zero build step (`exports` points to `./src/index.ts`).
- Never import React, DOM, or server-only dependencies in `@dianzi/shared`.
- Owns shared API contracts, error helpers (`getErrorMessage`), and compliance helpers (`sensitive.ts`).

### 3. Invariants & Property-Based Testing
- Every fixed bug and domain invariant is encoded as a `fast-check` property test (`*.prop.test.ts` / `.tsx`) and cataloged in `docs/INVARIANTS.md`.
- Pure unit & property tests must never silently pass with `if (!db) return;`; database integration tests are gated with `describe.skipIf(!process.env.DATABASE_URL)` and run against PostgreSQL 16 in CI.

## Constraints

- Never commit API keys, secrets, server IPs, local absolute paths, or IDE/agent state directories.
- Use `getErrorMessage(err, fallback)` from `@dianzi/shared` instead of inline `err instanceof Error ? err.message : ...` (enforced by `pnpm scan`).
- Use Lucide SVG icons in UI components; avoid emoji as UI chrome.
- Use English camelCase/PascalCase for code identifiers; Chinese is welcome for product copy and documentation.
