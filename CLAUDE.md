# CLAUDE.md

Guidance for Claude Code when working in the `dianzi` monorepo.

## Architecture

Flat pnpm workspace monorepo (Node 22, pnpm 10, full-stack TypeScript). Execute all workspace commands from the repository root.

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
# Install dependencies
pnpm install --frozen-lockfile

# Development servers
pnpm dev:server    # :4000
pnpm dev:web       # :3001
pnpm dev:admin     # :3002
pnpm dev:landing   # :3003

# Verification & benchmarks
pnpm typecheck
pnpm lint
pnpm scan
pnpm test
pnpm test:prop
pnpm build
pnpm bench
pnpm check

# Database (Drizzle)
pnpm --filter @dianzi/server db:push
pnpm --filter @dianzi/server db:seed
```

## Engineering Conventions

- **Server layering (`@dianzi/server`)**: `routes.ts` (HTTP/validation) → `service.ts` (business/AI logic) → `repository.ts` (batched Drizzle queries, zero N+1).
- **Shared purity (`@dianzi/shared`)**: Pure TypeScript only; no React, DOM, or runtime framework dependencies.
- **Error handling**: Use `getErrorMessage(err, fallback)` (checked via `ast-grep` in `pnpm scan`).
- **Invariants & property tests**: Document new invariants and bug-regression properties in `docs/INVARIANTS.md` and encode them with `fast-check` (`*.prop.test.ts` / `.tsx`).
- **Security**: Never hardcode credentials, API keys, host IPs, or local filesystem paths anywhere in tracked files.
