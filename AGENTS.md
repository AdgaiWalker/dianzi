# AGENTS.md

Repository guidance for AI coding agents working in `dianzi`.

## Architecture

DIANZI is a **scenario-agnostic, config-driven full-stack TypeScript framework** for knowledge spaces, structured discussions, resource directories, and AI-assisted idea incubation. All branding, workspaces, navigation, labels, post tags, verification fields, space categories, AI system prompts, and feature toggles are driven declaratively by `FrameworkConfig` (`packages/shared/src/framework-config.ts`).

Flat pnpm workspace monorepo (Node 22, pnpm 10, TypeScript 5.8). Run all commands from the repository root.

```text
packages/
├── shared/          @dianzi/shared          FrameworkConfig schema/normalizer, API contracts, ux-guard, pagination, sensitive-word engine
├── server/          @dianzi/server          Hono + Drizzle ORM + PostgreSQL scenario-free framework API → :4000
├── web/             @dianzi/web             Config-driven framework web app (React 19 + Tailwind CSS v4 + Vite 6) → :3001
├── admin-console/   @dianzi/admin-console   Multi-workspace framework console & live FrameworkConfig editor (React 19 + Tailwind CSS v3 + Vite 6) → :3002
└── dianzi-landing/  @dianzi/landing         Framework showcase & opening animation (React 18 + Vite 6) → :3003
```

## Key Documents

- **框架使用与定制指南**：[README.md](./README.md)
- **唯一活交互账本（UX/UI 契约与墓碑）**：[INTERACTION_LEDGER.md](./INTERACTION_LEDGER.md)
- **形式化不变量与属性测试映射**：[docs/INVARIANTS.md](./docs/INVARIANTS.md)
- **产品定位与 V1 规格**：[PRD.md](./PRD.md) · [specs/PRD-dianzi-v1.md](./specs/PRD-dianzi-v1.md)

## Commands

```bash
# Install dependencies (strict lockfile)
pnpm install --frozen-lockfile

# Dev servers
pnpm dev:server    # API :4000
pnpm dev:web       # web :3001
pnpm dev:admin     # admin-console :3002
pnpm dev:landing   # dianzi-landing :3003

# Quality gates
pnpm check:neutrality  # Automated neutrality gate (0 hardcoded scenario keywords)
pnpm typecheck         # tsc --noEmit across all workspace packages
pnpm lint              # ESLint across packages with lint configured
pnpm scan              # ast-grep static rules (rules/)
pnpm test              # Vitest unit, property, and (when DATABASE_URL is set) Postgres integration tests
pnpm test:prop         # Run fast-check property-based test suites across workspace
pnpm build             # Production build for all apps
pnpm bench             # Server hot-path performance benchmark
pnpm check             # Full gate: check:neutrality + typecheck + lint + scan + test + build

# Database (Drizzle)
pnpm --filter @dianzi/server db:push
pnpm --filter @dianzi/server db:seed
```

## Key Patterns

### 1. Declarative `FrameworkConfig` & Multi-Workspace Scoping
- Schema & total idempotent normalizer: `packages/shared/src/framework-config.ts` (`DEFAULT_FRAMEWORK_CONFIG`, `normalizeFrameworkConfig`).
- HTTP endpoints: `GET /api/framework/config` (public) and `PUT /api/admin/framework-config` (operator/admin persistence).
- Workspace scoping uses header `x-dianzi-workspace` (`DEFAULT_WORKSPACE_ID = 'default'`, `'all'` restricted to admins).
- Seed accounts in workspace `'default'`: `admin` / `password`, `editor` / `password`, `member` / `password`.

### 2. Server Three-Layer Architecture (`@dianzi/server`)
Each module under `packages/server/src/modules/` follows `routes → service → repository`:
- `routes.ts`: Request parsing, input validation, HTTP envelope responses.
- `service.ts`: Domain rules, AI gateway orchestration (pretext derived dynamically from `FrameworkConfig`), pure algorithmic logic.
- `repository.ts`: Batched Drizzle ORM persistence (avoid N+1 queries; use indexed lookups).

### 3. Shared Package (`@dianzi/shared`)
- Pure TypeScript with zero build step (`exports` points to `./src/index.ts`).
- Never import React, DOM, or server-only dependencies in `@dianzi/shared`.
- Owns `FrameworkConfig`, API contracts, `ux-guard` primitives, pagination helpers, error helpers (`getErrorMessage`), and compliance helpers (`sensitive.ts`).

### 4. Invariants & Property-Based Testing
- Every fixed bug, framework configurability rule, and domain invariant is encoded as a `fast-check` property test (`*.prop.test.ts` / `.tsx`) and cataloged in `docs/INVARIANTS.md`.
- Pure unit & property tests must never silently pass with `if (!db) return;`; database integration tests are gated with `describe.skipIf(!process.env.DATABASE_URL)` and run against PostgreSQL 16 in CI.

## Constraints

- **Zero scenario leakage**: Keep all code, seeds, configs, UI copy, and docs 100% scenario-agnostic; verify with `pnpm check:neutrality`.
- Never commit API keys, secrets, server IPs, local absolute paths, or IDE/agent state directories.
- Use `getErrorMessage(err, fallback)` from `@dianzi/shared` instead of inline `err instanceof Error ? err.message : ...` (enforced by `pnpm scan`).
- Use Lucide SVG icons in UI components; zero emojis across code, UI, and documentation.
- Keep `INTERACTION_LEDGER.md` as the single living UX contract; never break `TB-01`..`TB-07`.
- Use English camelCase/PascalCase for code identifiers; Chinese is welcome for product copy and documentation.
