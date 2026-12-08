# CLAUDE.md

Guidance for Claude Code when working in the `dianzi` monorepo.

## Architecture

DIANZI is a **100% scenario-agnostic, config-driven full-stack TypeScript framework** for knowledge spaces, structured discussions, resource directories, and AI-assisted idea incubation. Zero vertical/scenario copy, schemas, or routes are hardcoded in the codebase; every deployment configures its brand, workspaces, labels, navigation, post tags, member verification fields, space categories, AI system prompt, and feature toggles via `FrameworkConfig`.

Flat pnpm workspace monorepo (Node 22, pnpm 10, TypeScript 5.8). Execute all workspace commands from the repository root.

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

# Development servers
pnpm dev:server    # :4000
pnpm dev:web       # :3001
pnpm dev:admin     # :3002
pnpm dev:landing   # :3003

# Verification, neutrality gate & benchmarks
pnpm check:neutrality  # Fails non-zero on any hardcoded scenario keyword across repo
pnpm typecheck         # Workspace tsc --noEmit
pnpm lint              # ESLint (--max-warnings 0)
pnpm scan              # ast-grep static scan (rules/)
pnpm test              # Vitest unit, property & Postgres integration tests
pnpm test:prop         # fast-check property-based test suites
pnpm build             # Production builds for all frontend apps
pnpm bench             # Server hot-path benchmark with equivalence assertions
pnpm check             # Full gate: check:neutrality + typecheck + lint + scan + test + build

# Database (Drizzle)
pnpm --filter @dianzi/server db:push
pnpm --filter @dianzi/server db:seed
```

## Framework Customization (`FrameworkConfig`)

- Canonical contract: `packages/shared/src/framework-config.ts` (`FrameworkConfig`, `DEFAULT_FRAMEWORK_CONFIG`, `normalizeFrameworkConfig`).
- Runtime API: `GET /api/framework/config` (public read, DB-backed with `DEFAULT_FRAMEWORK_CONFIG` fallback) and `PUT /api/admin/framework-config` (operator/admin write).
- Workspace scoping: header `x-dianzi-workspace` (default `'default'`; `'all'` restricted to admins).
- Local seed accounts (workspace `default`): `admin` / `password`, `editor` / `password`, `member` / `password`.

## Engineering Conventions

- **Strict Scenario Neutrality**: Never introduce domain- or vertical-specific copy, tags, seed rows, routes, or identifiers into framework packages or docs. Enforced automatically by `scripts/check-framework-neutrality.mjs` (`pnpm check:neutrality`).
- **Server layering (`@dianzi/server`)**: `routes.ts` (HTTP/validation) → `service.ts` (business/AI logic) → `repository.ts` (batched Drizzle queries, zero N+1).
- **Shared purity (`@dianzi/shared`)**: Pure TypeScript only; no React, DOM, or server runtime dependencies.
- **Error handling**: Use `getErrorMessage(err, fallback)` from `@dianzi/shared` (enforced by `ast-grep` in `pnpm scan`).
- **UX & Motion Guard**: Follow `INTERACTION_LEDGER.md` (`TB-01`..`TB-07`, zero emojis, native `<dialog>` `L3` confirmations, `novalidate` + WebKit `500ms` IME guard, `data-user-dirty` anti-clobber).
- **Invariants & property tests**: Document new invariants and regression properties in `docs/INVARIANTS.md` and encode them with `fast-check` (`*.prop.test.ts` / `.tsx`).
- **Security**: Never hardcode credentials, API keys, host IPs, or local filesystem paths anywhere in tracked files.
