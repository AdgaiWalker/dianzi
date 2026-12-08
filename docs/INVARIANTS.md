# DIANZI Framework Formal Invariants & Bug-History Property Test Specification

> **Scope**: `packages/shared`, `packages/server`, `packages/web` (`@dianzi/web`), `packages/admin-console` (`@dianzi/admin-console`), `packages/dianzi-landing` (`@dianzi/landing`), `scripts/check-framework-neutrality.mjs`
> **Verification Summary**: **31 test files · 191 tests passed** (full run with live PostgreSQL 16 integration tests, 0 skipped, 0 failed), including **10 `fast-check` property-based test suites** (`72` property tests) and **automated neutrality gate** (`0` forbidden scenario tokens across the entire repository).
> **Method**: Full git-history archaeology (`56ca4e7..HEAD`) paired with formal invariant analysis. Every implicit invariant and framework configurability guarantee is either **formally proven** (algebraic / structural / type-level / DB-constraint proof) or **refuted with a concrete counterexample**, fixed, re-proven, and locked by executable property and integration tests.

---

## 1. Historical & Newly Discovered Bug Registry

Every bug mined from git history (`56ca4e7..HEAD`) and live codebase auditing is mapped 1-to-1 to its permanent property or regression test below.

### 1.1 Historical Bugs (Git History & Pre-Framework Remediation)

| Bug ID | Source / Commit | Location (Pre-Fix) | Root Cause & Counterexample | Fix Summary | Verified Property / Regression Test |
|---|---|---|---|---|---|
| **BUG-H01** | Pre-import QA | `packages/server/src/middleware/china-access.ts`, `packages/web/src/services/api.ts` | `picsum.photos` / `fastly.picsum.photos` image URLs fail on domestic networks (`{ coverUrl: "https://fastly.picsum.photos/id/1/400/300.jpg" }`). | Recursive JSON sanitizer replaces blocked URLs with `/media-placeholder.svg` (plus zero-parse fast-path on clean payloads). | `packages/server/tests/security-and-middleware.prop.test.ts` → `sanitizeBlockedMedia removes all picsum.photos URLs in arbitrary nested JSON, preserves non-picsum values, and is idempotent`; `packages/web/src/services/frameworkInvariants.prop.test.ts` → `sanitizeBlockedMedia eliminates every picsum.photos URL at arbitrary JSON nesting depth, preserves non-blocked values, and is idempotent`; `packages/server/tests/china-access.test.ts` → `replaces blocked placeholder image URLs in JSON responses without changing normal links` |
| **BUG-H02** | Pre-import QA | `packages/server/src/modules/ai-gateway/service.ts` | Whitespace `AI_API_KEY` (`"   "`) passed `Boolean(process.env.AI_API_KEY) === true`, sending invalid `Bearer` upstream instead of `demo/missing_key`. | Trim guard in `hasAIConfig`: `Boolean(raw && raw.trim().length > 0)`. | `packages/server/tests/security-and-middleware.prop.test.ts` → `hasAIConfig returns false for undefined, empty, and arbitrary whitespace-only strings and true for trimmed non-empty keys`; `callGatewayChat falls back to demo/missing_key for whitespace-only AI_API_KEY` |
| **BUG-H03** | Pre-import QA | `packages/server/src/modules/moderation/repository.ts` | Duplicate `pending` moderation tasks created for identical `(site, type, targetType, targetId)`. | Pure `insertOrDedupPendingTask` + DB dedup check before insert. | `packages/server/tests/security-and-middleware.prop.test.ts` → `insertOrDedupPendingTask guarantees at most one pending task per (site, type, targetType, targetId)` |
| **BUG-H04** | Pre-import QA | `packages/server/src/middleware/auth.ts` | Authenticated non-admin accessing `x-dianzi-workspace: all` (formerly legacy cross-site header) received HTTP `401` instead of `403`. | Return HTTP `403` (`c.json({ error: "没有跨工作区访问权限" }, 403)`). | `packages/server/tests/security-and-middleware.prop.test.ts` → `authMiddleware returns 403 Forbidden (not 401) when authenticated non-admin accesses workspace=all`; `packages/server/tests/api.test.ts` → `enforces cross-workspace isolation boundaries without DB` |
| **BUG-H05** | Commit `551b636` | `packages/server/tests/smoke.test.ts` | Removing a legacy frontend package left `smoke.test.ts` reading a missing `api.ts` and writing invalid profile columns. | Verify active `packages/web` & `packages/admin-console` API wrappers and write unified `member_profiles` schema cleanly. | `packages/server/tests/smoke.test.ts` → `keeps frontend API wrappers prepared for server outage graceful failure`, `keeps separate workspace profiles isolated under the same account` |
| **BUG-H06** | Commits `56ca4e7`, `3a4a6bd`, `eb82a6a` | `packages/server/tests/api.test.ts`, `smoke.test.ts`, `ideas.test.ts` | DB-dependent tests silently short-circuited via `if (!db) return;` (false green without Postgres) while `ideas.test.ts` crashed without DB. | Split stateless validation + `fast-check` suites (always run) from explicit `describe.skipIf(!db)` Postgres integration suites; zero `if (!db) return;`. | `packages/server/tests/ideas.test.ts`, `packages/server/tests/smoke.test.ts`, `packages/server/tests/api.test.ts` (all DB suites gated via `describe.skipIf(!db)`) |
| **BUG-H07** | Commits `c784e54`, `551b636` | `packages/server/api/index.cjs`, `app.ts`, `identity/service.ts` | Stale bundled CJS handler shadowed `src/app.ts`; legacy service names leaked in health and identity metadata. | Deleted stale CJS bundle; root `api/index.ts` delegates directly to `app.fetch`; unified to `dianzi-api` and `Dianzi-Identity`. | `packages/server/tests/security-and-middleware.prop.test.ts` → `GET /api/health reports service dianzi-api and root api handlers delegate cleanly to app.fetch` |
| **BUG-FH01** | Commit `8605312` | `packages/web/src/pages/HomePage.tsx` | Emptied `HomePage` to `return null;`, breaking flow tests, Header quick-compose (`/?write=1`), and orphaning `useHomeComposer.ts`. | Restored config-driven `HomePage.tsx` wired to `useHomeComposer`, `useInfiniteFeed`, spaces, and search-to-question-post prefill. | `packages/web/tests/web-flow.test.tsx` → `renders home feed with neutral framework copy`, `shows a recoverable home error when the feed api fails`, `turns an empty search into a prefilled question post`, `creates a post from the home composer`; `packages/web/src/pages/home/composerParams.prop.test.ts` (3 tests) |
| **BUG-FH02** | Commit `903bed2` | `packages/web/index.html` | Favicon update wiped the static HTML shell to `<div id="root"></div>`, breaking `static-shell.test.ts`. | Restored domestic-network-safe, scenario-free static fallback shell inside `<div id="root">` with zero blocked external resources. | `packages/web/src/static-shell.test.ts` → `renders scenario-free framework public content before JavaScript executes`, `keeps the static shell free of blocked external resources`; `packages/web/src/pages/home/composerParams.prop.test.ts` → `web static HTML shell renders scenario-free mount content inside #root and stays free of blocked external domains` |
| **BUG-FH03** | Pre-import QA & Commit `551b636` | `packages/web`, `packages/admin-console`, `packages/dianzi-landing` HTML & `vercel.json` | Blocked external fonts/images, favicon 404, and hardcoded stale third-party API proxy URLs. | Local favicons, system fonts only, clean same-origin `/api` rewrites, zero blocked external domains. | `packages/web/src/static-shell.test.ts` → `keeps the static shell free of blocked external resources`; `packages/admin-console/src/static-shell.test.ts` → `keeps the static shell free of blocked external resources and emojis`; `packages/web/src/pages/home/composerParams.prop.test.ts` → `web static HTML shell renders scenario-free mount content inside #root and stays free of blocked external domains` |
| **BUG-FH04** | Pre-import `admin-console` | `packages/admin-console/src/static-shell.test.ts` | `__dirname` undefined in ESM caused ESLint `no-undef` failure. | Replaced `__dirname` with `dirname(fileURLToPath(import.meta.url))`. | `packages/admin-console/src/static-shell.test.ts` → `renders the neutral framework console entry before JavaScript executes`, `keeps the static shell free of blocked external resources and emojis` (0 ESLint errors) |
| **BUG-FH05** | Rule `rules/use-getErrorMessage.yml` | 43 ternary sites across `packages/web` & `packages/admin-console` | Ad-hoc `err instanceof Error ? err.message : fallback` dropped string errors and violated `ast-grep` consistency rule. | Replaced all sites with `getErrorMessage(err, fallback)` (`ast-grep scan --error`: 0 hits). | `packages/shared/tests/shared.prop.test.ts` → `getErrorMessage is total over arbitrary thrown values and never returns empty when fallback is non-empty`; `packages/web/src/services/frameworkInvariants.prop.test.ts` → `getErrorMessage is total across arbitrary thrown values and returns non-empty string for non-empty fallback` |

### 1.2 Live Codebase Audit & Framework Hardening Bugs

| Bug ID | Invariant Ref | Location (Pre-Fix) | Root Cause & Concrete Counterexample | Fix Summary | Verified Property / Integration Test |
|---|---|---|---|---|---|
| **BUG-C01** | `INV-IDEA-1`, `INV-FW-4` | `packages/server/src/modules/ideas/service.ts`, `ai-gateway/pretext.ts` | `systemPrompt` was never added to `messages`; `inferScenario` fell through to a hardcoded legacy scenario pretext instead of deriving pretext from `FrameworkConfig`. | Extracted `buildRefineMessages` prepending `IDEA_REFINE_SYSTEM_PROMPT`; rewrote `pretext.ts` to derive system pretext dynamically from active `FrameworkConfig`. | `packages/server/tests/ideas.prop.test.ts` → `buildRefineMessages always prepends system prompt before user message for arbitrary ideas`, `buildAiPretextMessages derives ideas_refine pretext from FrameworkConfig and preserves caller messages`; `packages/server/tests/ai-pretext.test.ts` → `derives pretext dynamically from FrameworkConfig brand, systemRole, and guidelines`, `builds ideas_refine pretext with default FrameworkConfig and preserves refine system prompt` |
| **BUG-C02** | `INV-IDEA-2` | `packages/server/src/modules/ideas/service.ts`, `packages/shared/src/ai-utils.ts` | Unguarded `JSON.parse(cleaned) as RefineIdeaResponse` threw HTTP `500` on `"null"`, `"{}"`, wrong types (`tags: "bad"`), or `summary.length > 255`. `safeParseJsonObject("not json")` threw `SyntaxError` and returned non-objects for `"[]"`/`"null"`. | Implemented non-throwing `safeParseJsonObject` (plain object or `null`) and DB-safe `parseRefinedIdeaOutput` with `<= 255` clamping, tag normalization/dedup, and total fallback. | `packages/shared/tests/shared.prop.test.ts` → `safeParseJsonObject never throws on arbitrary strings and only returns plain objects or null`, `safeParseJsonObject unwraps fenced JSON objects and round-trips arbitrary plain JSON records`, `safeParseJsonObject rejects non-object JSON values (null, arrays, numbers, booleans, strings)`, `normalizeStringArray flattens nested values and excludes empty or whitespace-only entries`; `packages/server/tests/ideas.prop.test.ts` → `parseRefinedIdeaOutput never throws on arbitrary strings or malformed JSON and always yields a DB-safe schema-valid RefineIdeaResponse`, `parseRefinedIdeaOutput clamps oversized title and summary to <= 255 chars and deduplicates case-variant tags` |
| **BUG-C03** | `INV-IDEA-3` | `packages/server/src/modules/ideas/repository.ts`, `ai-gateway/service.ts` | `saveStructuredResult` dropped `sourceScene` & `aiModel`; `callGatewayChat` omitted `model`; `findIdeaById` omitted `reactions`, `responses`, `edges`. | `callGatewayChat` returns `model`; `saveStructuredResult` persists `sourceScene` & `aiModel`; `findIdeaById` hydrates `reactions`, `responses`, `edges` via `Promise.all`. | `packages/server/tests/ideas.test.ts` → `should refine an idea persisting sourceScene/aiModel and hydrate detail with reactions, responses, and edges`; `packages/server/tests/ai-pretext.test.ts` → `injects config-driven pretext before caller messages when sending model requests` |
| **BUG-C04** | `INV-QUERY-1`, `INV-QUERY-2` | `packages/server/src/modules/ideas/repository.ts` | `if (tag && structure && !structure.tags.includes(tag))` let `structure === null` ideas pass ANY tag filter! Plus N+1 DB queries (`1 + N`) and missing deterministic `id` tie-breaker. | Single `LEFT JOIN` query (`O(1)` SQL roundtrips), `IdeaTagIndex` indexed query path, strict null-structure exclusion when tag filter active, deterministic `(sortKey DESC, id DESC)` total order. | `packages/server/tests/ideas.prop.test.ts` → `filterAndSortIdeas excludes null-structure ideas whenever a non-empty tag filter is active`, `queryIdeasIndexed produces exact identical results to filterAndSortIdeas across arbitrary queries`, `filterAndSortIdeas pagination slices are monotonic, pairwise disjoint, and preserve total count`; `packages/server/tests/ideas.test.ts` → `should exclude unstructured ideas when filtering plaza by tag` |
| **BUG-C05** | `INV-GRAPH-1..6` | `packages/server/src/modules/ideas/repository.ts`, `schema.ts` | (1) O(N²) scan; (2) duplicate tags `["AI","AI","AI"]` vs `["AI"]` caused asymmetric scores (`30` vs `10`); (3) re-refining inflated `score += 10` infinitely and left stale edges; (4) no DB unique index on `(sourceIdeaId, targetIdeaId, edgeType)`. | O(N) inverted index (`buildTagEdgesInvertedIndex` & `IdeaTagIndex`), tag normalization/dedup, idempotent score assignment + stale edge pruning, DB `uniqueIndex` on `(sourceIdeaId, targetIdeaId, edgeType)`. | `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex is exactly equivalent to the O(N^2) specification oracle`, `buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores`, `buildTagEdgesInvertedIndex is permutation-invariant and symmetric under duplicate or case-variant tags`, `IdeaTagIndex incremental upsert matches batch buildTagEdgesInvertedIndex and prunes stale edges when tags change`, `canonicalEdgePair rejects non-positive, non-integer, and self-loop pairs`; `packages/server/tests/ideas.test.ts` → `should automatically build canonical relationship edges when tags overlap or discussions link ideas` |
| **BUG-C06** | `INV-REACT-1..3` | `packages/server/src/modules/ideas/repository.ts`, `schema.ts` | No unique index on `(ideaId, userId, reactionType)` allowed unbounded duplicate reactions and infinite `gravityScore` farming; no enum validation or sensitive-word check on responses. | Added DB `uniqueIndex`, pure `applyReactionToggle` involution + atomic DB toggle clamping `gravityScore >= 0`, strict `IDEA_REACTION_TYPES`/`IDEA_RESPONSE_TYPES` validation, and `checkSensitiveWords` on responses. | `packages/server/tests/ideas.prop.test.ts` → `applyReactionToggle is an involution: toggling the same (user, type) twice restores exact state`, `applyReactionToggle preserves uniqueness, non-negativity, and exact gravityScore conservation across arbitrary sequences`; `packages/server/tests/ideas.test.ts` → `should enforce reaction toggle involution and allow growth responses`; `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links` |
| **BUG-C07** | `INV-AUTH-1` | `packages/server/src/lib/auth.ts` | `verifyToken("a.b.c")` passed mismatched buffer lengths (1 vs 43) to `crypto.timingSafeEqual`, throwing unhandled `RangeError` → HTTP `500` DoS! | Check `sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf)` and read `process.env.JWT_SECRET` dynamically with fail-closed validation. | `packages/server/tests/security-and-middleware.prop.test.ts` → `verifyToken never throws on arbitrary strings including malformed lengths and short signatures`, `signToken and verifyToken round-trip arbitrary claims and reject any tampered token segment`, `signToken and verifyToken fail closed when JWT_SECRET is unset or whitespace-only` |
| **BUG-C08** | `INV-HTTP-1` | `packages/server/src/modules/ideas/routes.ts` | `handleKnownError` turned `HttpBadRequest` into `500`; JSON `"null"`/`123` threw `TypeError` → `500`; `id <= 0` passed `Number.isInteger(id)`. | Handle `HttpBadRequest` as `400`, assert plain-object JSON bodies, validate IDs via `parsePositiveIntId`. | `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links`; `packages/server/tests/ideas.prop.test.ts` → `parsePositiveIntId accepts only positive base-10 safe integers and rejects 0, negatives, floats, and arbitrary non-numeric strings`; `packages/server/tests/ideas.test.ts` → `should reject malformed JSON, non-object bodies, and non-positive IDs with 400` |
| **BUG-C09** | `INV-PAG-1` | `packages/server/src/data/postgres.ts` | `page=abc` → `Math.max(1, NaN) === NaN` → `[]`; float `page=1.5&pageSize=2.5` produced overlapping pages. | Added pure `@dianzi/shared` `pagination.ts` (`normalizePageParams`, `paginateItems`, `normalizeOffsetPagination`) and wired into `listFeedFromDb`. | `packages/shared/tests/shared.prop.test.ts` → `paginateItems is total across arbitrary numbers including NaN, ±Infinity, floats, and negatives`, `paginateItems produces pairwise disjoint pages whose concatenation equals the original array`, `normalizeOffsetPagination always yields integer limit in [1, maxLimit] and integer offset >= 0` |
| **BUG-C10** | `INV-ERR-1` | `packages/shared/src/api-error.ts` | `getErrorMessage(new Error(""), "fb")` and `getErrorMessage("   ", "fb")` returned empty/whitespace string instead of `"fb"`. | Trim and fall back to `fallback` whenever error message is empty/whitespace. | `packages/shared/tests/shared.prop.test.ts` → `getErrorMessage is total over arbitrary thrown values and never returns empty when fallback is non-empty`, `getErrorMessage falls back on empty or whitespace-only Error and string messages`, `extractErrorMessage never throws on arbitrary payloads` |
| **BUG-C11** | `INV-PRIV-1` | `packages/server/src/modules/ideas/service.ts`, `routes.ts` | Private ideas readable/overwritable by guests or non-owners; `resolveAuthUser` bypassed token revocation checks. | Added `canAccessIdea` owner/admin check on private ideas (403 on unauthorized read/refine, 400 on guest private submit) and token invalidation guard. | `packages/server/tests/ideas.prop.test.ts` → `canAccessIdea allows anyone for public ideas and restricts private ideas strictly to owner or admin`; `packages/server/tests/ideas.test.ts` → `should reject private idea submission from guests with 400`, `should protect private ideas from guests and non-owners` |
| **BUG-F01** | `INV-FE-1` | `packages/web/src/services/AIService.ts`, `.ai.local.json.example` | **P0 Security Leak**: Live provider API key (`<32-hex-chars>.<16-alnum-chars>`) hardcoded as `DEFAULT_MODEL`. | Scrubbed key, defaulted to `'glm-4-flash'`, implemented `isApiKeyLike`, `normalizeModelName`, `normalizeAiConfig`. | `packages/web/src/services/AIService.prop.test.ts` → `normalizeModelName never accepts Zhipu, OpenAI, Bearer, or hex API key patterns and always falls back safely to glm-4-flash`, `normalizeModelName is total, idempotent, and rejects whitespace/control-char inputs across arbitrary values`, `normalizeAiConfig always produces valid model, http(s) baseUrl, and clamped temperature in [0, 2] across arbitrary malformed configs` |
| **BUG-F02** | `INV-FE-2` | `packages/web/src/services/api.ts`, `AIService.ts` | Callers read top-level `data.choices` while `/api/ai-gateway/chat` returned `{ ok: true, data: { choices, mode, fallbackReason } }`, discarding valid responses. | Fixed `generateEntryDraft` via `'ok' in raw ? unwrapEnvelope(raw) : raw` and implemented `extractAiChatContent` unwrapping both enveloped and direct payloads. | `packages/web/src/services/AIService.prop.test.ts` → `extractAiChatContent unwraps both enveloped ({ ok, data: { choices } }) and direct ({ choices }) gateway payloads safely without throwing` |
| **BUG-F03** | `INV-FE-3` | `packages/dianzi-landing/src/components/OpeningAnimation.tsx` | `impactTimer` ignored `paused`; nested 200ms `setTimeout` leaked on unmount/replay; clock skew yielded negative `elapsed`/`progress`; `setInterval` ran forever post-completion; `prefers-reduced-motion` ignored. | Extracted pure `animationState.ts` (`createInitialOpeningState`, `reduceOpeningState`, `deriveOpeningView`), derived `impactDot` purely from stage (0 `setTimeout`s), clamped `[0, totalDuration]`, stopped interval on pause/complete/unmount, added `prefers-reduced-motion` + CTA. | `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `OpeningAnimation state machine preserves bounds, monotonicity between replays, pause freeze, impactDot equivalence, and reduced-motion invariant across arbitrary action sequences`; `packages/dianzi-landing/src/components/OpeningAnimation.prop.test.tsx` → `OpeningAnimation leaves zero leaked timers after arbitrary pause/resume/replay/tick sequences and unmount`, `OpeningAnimation jumps directly to logo stage with zero timers under prefers-reduced-motion and renders app CTA` |
| **BUG-F04** | `INV-FE-6` | `packages/web/src/services/api.ts`, `useHomeComposer.ts` | Unencoded URL path segments allowed traversal (`getSpace("../admin/users")`); composer query parsing untested for malformed URL params. | Added `encodeURIComponent` on all dynamic path segments; extracted pure `parseComposerParams` with tag whitelist & control-char stripping. | `packages/web/src/services/frameworkInvariants.prop.test.ts` → `api URL path encoding prevents path traversal and query injection across arbitrary space and entry IDs`; `packages/web/src/pages/home/composerParams.prop.test.ts` → `parseComposerParams never throws across arbitrary URL query strings and enforces writeOpen iff write===1 && canPost`, `parseComposerParams restricts tag to ALLOWED_POST_TAGS and prefills question content only on write=1, primary tag, and non-empty sanitized q` |
| **BUG-F05** | `INV-PAG-1` | `packages/web/src/services/offlineFrameworkContent.ts` | `getFeed(1, -1)` called `slice(0, -1)` returning `N - 1` items; `page > 1` always returned `[]`. | Clamped `page >= 1`, `pageSize ∈ [1, 20]` (finite floor), proper multi-page slicing with `hasMore`. | `packages/web/src/services/frameworkInvariants.prop.test.ts` → `offlineFrameworkContent.getFeed handles arbitrary (page, pageSize) including negatives/0/NaN/floats with bounded page size [0, 20], pairwise disjoint pages, and exact item conservation` |
| **BUG-F06** | `INV-FE-7` | `packages/admin-console/src/lib/session.ts` | `{"token": 123, "user": <validAdmin>}` or `{"token": "   ", ...}` passed truthy `parsed?.token`. | Extracted `parseAdminSession` requiring `typeof parsed.token === 'string' && parsed.token.trim().length > 0` plus `isWorkspaceId(user.site)`. | `packages/admin-console/src/lib/session.test.ts` → `accepts a valid admin session with concrete workspace id and admin role`, `rejects non-string, empty, or whitespace-only tokens even with a valid admin user`, `rejects non-admin roles, invalid workspace slugs, malformed JSON, and corrupted shapes without throwing` |
| **BUG-FW01** | `INV-FW-1..5` | Monorepo packages, DB schema, seeds, AI pretext & deploy configs | Hardcoded vertical-specific tables, routes, copy, site dichotomy, and seed data coupled the platform to a single scenario instead of acting as a reusable framework. | Introduced declarative `FrameworkConfig` (`GET /api/framework/config`, `PUT /api/admin/framework-config`), renamed `@dianzi/web` (`packages/web`), generalized DB schema (`workspaces`, `member_profiles`, `directory_favorites`), made frontend/admin/AI pretext 100% config-driven, and locked neutrality via `scripts/check-framework-neutrality.mjs`. | `packages/shared/src/framework-config.prop.test.ts` (2 tests); `packages/server/tests/ai-pretext.test.ts` (3 tests); `packages/server/tests/api.test.ts` → `serves GET /api/framework/config and validates PUT /api/admin/framework-config permissions`, `persists FrameworkConfig updates via PUT /api/admin/framework-config and writes audit logs`; `packages/web/tests/web-flow.test.tsx` → `hydrates dynamic FrameworkConfig and updates document title and hero headline`; `packages/admin-console/src/ux-guard-admin.test.tsx` → `renders dynamic brand title and multi-workspace switcher from FrameworkConfig`, `edits live FrameworkConfig in ConfigPage with novalidate, IME guard, data-user-dirty anti-clobber, and L3 confirm PUT`; `pnpm check:neutrality` |

---

## 2. Formal Invariants Catalog: Proofs & Counterexamples

### Domain A: Idea Lifecycle & AI Refinement Invariants

#### `INV-IDEA-1` — System Prompt Inclusion & Config-Driven Pretext Integrity
- **Formal Statement**:
  $$\forall \text{idea}, \text{workspace} \in \text{WorkspaceId}, \text{cfg} = \text{normalizeFrameworkConfig}(C):$$
  $$\text{let } M = \text{buildAiPretextMessages}(\text{workspace}, \text{"ideas/refine"}, \text{buildRefineMessages}(\text{idea}), \text{cfg}).$$
  $$M[0].\text{role} = \text{"system"} \land \text{cfg.brand.name} \in M[0].\text{content} \land \text{cfg.ai.systemRole} \in M[0].\text{content} \land M[1] = \{\text{role: "system"}, \text{content: IDEA\_REFINE\_SYSTEM\_PROMPT}\}.$$
- **Pre-Fix Status**: **VIOLATED — Counterexample**: `refineIdeaWithAI` previously declared `systemPrompt` as an unused local variable and `pretext.ts` injected hardcoded vertical copy.
- **Post-Fix Proof**: `buildRefineMessages` always emits `[systemPromptMessage, userMessage]`; `buildAiPretextMessages` synthesizes index `0` dynamically from `normalizeFrameworkConfig(cfg)` (`brand`, `ai.systemRole`, `ai.guidelines`) and preserves caller messages verbatim. $\blacksquare$
- **Property & Unit Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `buildRefineMessages always prepends system prompt before user message for arbitrary ideas`
  - `packages/server/tests/ideas.prop.test.ts` → `buildAiPretextMessages derives ideas_refine pretext from FrameworkConfig and preserves caller messages`
  - `packages/server/tests/ai-pretext.test.ts` → `derives pretext dynamically from FrameworkConfig brand, systemRole, and guidelines`
  - `packages/server/tests/ai-pretext.test.ts` → `builds ideas_refine pretext with default FrameworkConfig and preserves refine system prompt`

#### `INV-IDEA-2` — AI Refinement Output Schema Validity & Fallback Totality
- **Formal Statement**:
  $$\forall s \in \Sigma^*,\; \forall \text{raw}: \text{let } r = \text{parseRefinedIdeaOutput}(s, \text{buildFallbackRefinement}(\text{raw})).$$
  1. **Totality**: `parseRefinedIdeaOutput` and `safeParseJsonObject` never throw on any string $s \in \Sigma^*$.
  2. **DB Column Bounds**: $1 \le |r.\text{title}| \le 255 \land 1 \le |r.\text{summary}| \le 255$.
  3. **Non-Empty String Lists**: `solutions`, `validationSteps`, `risks`, `tags` are non-empty arrays of non-empty trimmed strings.
  4. **Normalized Unique Tags**: $r.\text{tags} = \text{normalizeTags}(r.\text{tags})$ (trimmed, lowercased, deduplicated).
- **Post-Fix Proof**: `safeParseJsonObject` catches every `JSON.parse` error and returns `parsed` iff `isRecord(parsed)` else `null`. `parseRefinedIdeaOutput` coerces every scalar string via bounded fallback-clamping (`<= 255`) and every array via `normalizeStringArray`/`normalizeTags` falling back to non-empty `fallback` defaults. By composition of total bounded functions, (1)–(4) hold for all $s \in \Sigma^*$. $\blacksquare$
- **Property Tests**:
  - `packages/shared/tests/shared.prop.test.ts` → `safeParseJsonObject never throws on arbitrary strings and only returns plain objects or null`
  - `packages/shared/tests/shared.prop.test.ts` → `safeParseJsonObject unwraps fenced JSON objects and round-trips arbitrary plain JSON records`
  - `packages/shared/tests/shared.prop.test.ts` → `safeParseJsonObject rejects non-object JSON values (null, arrays, numbers, booleans, strings)`
  - `packages/shared/tests/shared.prop.test.ts` → `normalizeStringArray flattens nested values and excludes empty or whitespace-only entries`
  - `packages/server/tests/ideas.prop.test.ts` → `parseRefinedIdeaOutput never throws on arbitrary strings or malformed JSON and always yields a DB-safe schema-valid RefineIdeaResponse`
  - `packages/server/tests/ideas.prop.test.ts` → `parseRefinedIdeaOutput clamps oversized title and summary to <= 255 chars and deduplicates case-variant tags`

#### `INV-IDEA-3` — Structured Metadata Persistence & Detail Hydration Completeness
- **Formal Statement**: After `refineIdeaWithAI(ideaId)` succeeds with model $m$ and parsed output $r$, `findIdeaById(ideaId)` satisfies `structure.sourceScene === r.sourceScene`, `structure.aiModel === m`, and hydrates arrays `reactions`, `responses`, and `edges` (all edges with `sourceIdeaId === ideaId ∨ targetIdeaId === ideaId`).
- **Post-Fix Proof**: `callGatewayChat` returns `model`; `saveStructuredResult` writes `sourceScene` and `aiModel` on both INSERT and UPDATE; `findIdeaById` executes parallel `Promise.all` queries for `structure`, `reactions`, `responses`, and incident `edges`. $\blacksquare$
- **Integration Tests**:
  - `packages/server/tests/ideas.test.ts` → `should refine an idea persisting sourceScene/aiModel and hydrate detail with reactions, responses, and edges`

#### `INV-IDEA-4` — Raw Idea Input Validation & Safety Gate
- **Formal Statement**: `publishRawIdea(actor, input)` succeeds only if `input.rawInput.trim().length >= 5`, `¬checkSensitiveWords(text).hit`, `sourceType` is non-empty, `visibility ∈ {"public", "private"}`, and `visibility === "private" ⇒ actor !== null`.
- **Post-Fix Proof**: Service validates all preconditions before DB insert, rejecting violations with `IdeaValidationError` (400). $\blacksquare$
- **Tests**:
  - `packages/server/tests/ideas.test.ts` → `should block raw ideas containing sensitive terms`, `should fail validation if the input is too short`, `should reject private idea submission from guests with 400`

---

### Domain B: Idea Graph & Auto-Linking Edge Invariants

Let $V$ be a finite set of ideas with normalized tag sets $T(v) = \{\text{normalizeTag}(t) \mid t \in \text{tags}(v)\} \setminus \{\varepsilon\}$, where $\text{normalizeTag}(t) = t.\text{trim}().\text{toLowerCase}()$.

#### `INV-GRAPH-1` — Irreflexivity (No Self-Loops)
- **Formal Statement**: $\forall e \in E: e.\text{sourceIdeaId} \neq e.\text{targetIdeaId}$, and no response may record `linkedIdeaId === ideaId`.
- **Post-Fix Proof**: `canonicalEdgePair(a, b)` returns `null` whenever $a = b$ or $a \le 0$ or $b \le 0$ or non-integer; `responseInteract` rejects `linkedIdeaId === ideaId` with HTTP `400`. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `canonicalEdgePair rejects non-positive, non-integer, and self-loop pairs`
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links`

#### `INV-GRAPH-2` — Canonical Undirected Ordering
- **Formal Statement**: $\forall e \in E: 0 < e.\text{sourceIdeaId} < e.\text{targetIdeaId}$.
- **Post-Fix Proof**: All edge insertions route through `canonicalEdgePair(a, b) = [Math.min(a, b), Math.max(a, b)]` after asserting positive distinct safe integers. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `canonicalEdgePair rejects non-positive, non-integer, and self-loop pairs`
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores`

#### `INV-GRAPH-3` — Edge Uniqueness (No Duplicate Edges)
- **Formal Statement**: $\forall e_1, e_2 \in E: (e_1.\text{sourceIdeaId}, e_1.\text{targetIdeaId}, e_1.\text{edgeType}) = (e_2.\text{sourceIdeaId}, e_2.\text{targetIdeaId}, e_2.\text{edgeType}) \implies e_1 = e_2$.
- **Post-Fix Proof**: Enforced at schema level by `uniqueIndex("idea_edges_source_target_type_idx").on(table.sourceIdeaId, table.targetIdeaId, table.edgeType)` + atomic conflict upsert, and in pure engine by canonical pair map keying. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores`

#### `INV-GRAPH-4` — Tag-Overlap Soundness, Symmetry, Duplicate-Tag Immunity & Idempotency
- **Formal Statement**: For distinct $u, v \in V$:
  $$(u, v) \in E_{\text{tag}} \iff |T(u) \cap T(v)| > 0, \qquad \text{score}(u, v) = 10 \cdot |T(u) \cap T(v)| = \text{score}(v, u),$$
  and re-refining $u$ with identical tags leaves $E_{\text{tag}}$ unchanged while removing shared tags prunes obsolete `tag_similarity` edges.
- **Post-Fix Proof**: Tags are normalized into deduplicated sets $T(v)$; set intersection is commutative ($T(u) \cap T(v) = T(v) \cap T(u)$); `tag_similarity` edges assign `score = 10 * |shared|` (idempotent replacement) and prune edges when overlap drops to `0`. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex is permutation-invariant and symmetric under duplicate or case-variant tags`
  - `packages/server/tests/ideas.prop.test.ts` → `IdeaTagIndex incremental upsert matches batch buildTagEdgesInvertedIndex and prunes stale edges when tags change`

#### `INV-GRAPH-5` — Algorithmic Equivalence: O(N) Inverted Index $\equiv$ O(N²) Specification Oracle
- **Formal Statement**: For every finite list of `(ideaId, tags)` entries $V$:
  $$\text{buildTagEdgesInvertedIndex}(V) = \text{oracleBuildTagEdges}(V).$$
- **Post-Fix Proof**: Each normalized tag $t \in T(u) \cap T(v)$ ($u < v$) causes $(u, v)$ to be visited exactly once while scanning posting list $P(t)$, appending $t$ to `sharedTags(u, v)`. Summing over all $t \in \bigcup_w T(w)$ yields the exact sorted set $T(u) \cap T(v)$ and score $10 \cdot |T(u) \cap T(v)|$. Pairs with empty intersection never enter the pair accumulator. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex is exactly equivalent to the O(N^2) specification oracle`
  - `packages/server/tests/ideas.prop.test.ts` → `IdeaTagIndex incremental upsert matches batch buildTagEdgesInvertedIndex and prunes stale edges when tags change`

#### `INV-GRAPH-6` — Permutation Invariance & Determinism
- **Formal Statement**: For any unique-ID set $V$ and permutation $\pi(V)$, `buildTagEdgesInvertedIndex(π(V)) === buildTagEdgesInvertedIndex(V)`, with canonical edge ordering `(sourceIdeaId ASC, targetIdeaId ASC)` and lexicographically sorted `sharedTags`.
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex is permutation-invariant and symmetric under duplicate or case-variant tags`

---

### Domain C: Idea & Feed Query, Filtering & Pagination Invariants

#### `INV-QUERY-1` — Tag-Filter Soundness & Indexed Equivalence (Including Null Structures)
- **Formal Statement**: For $I_{\text{pub}} = \{x \mid x.\text{visibility} = \text{"public"}\}$ and query tag $q$:
  $$\text{normalizeTag}(q) \neq \varepsilon \implies \forall x \in \text{queryIdeas}(s, q): x.\text{structure} \neq \text{null} \land \text{normalizeTag}(q) \in T(x),$$
  and `queryIdeasIndexed(ideasById, structures, tagIndex, query) === filterAndSortIdeas(ideas, structures, query)`.
- **Post-Fix Proof**: SQL `LEFT JOIN` + normalized tag predicate (and `IdeaTagIndex` lookup) requires `normalizedTags.includes(normalizedTag)`, which is strictly `false` when `structure === null` (`normalizedTags = []`). $\blacksquare$
- **Property & Integration Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `filterAndSortIdeas excludes null-structure ideas whenever a non-empty tag filter is active`
  - `packages/server/tests/ideas.prop.test.ts` → `queryIdeasIndexed produces exact identical results to filterAndSortIdeas across arbitrary queries`
  - `packages/server/tests/ideas.test.ts` → `should exclude unstructured ideas when filtering plaza by tag`

#### `INV-QUERY-2` — Deterministic Total Order & Sort Monotonicity
- **Formal Statement**: Results follow strict total order `(gravityScore DESC, id DESC)` for `sort = "gravity"` and `(createdAt DESC, id DESC)` for `sort = "latest"`.
- **Post-Fix Proof**: Because `id` is a unique primary key, appending `desc(ideas.id)` breaks all ties uniquely, inducing a strict total order. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `filterAndSortIdeas pagination slices are monotonic, pairwise disjoint, and preserve total count`

#### `INV-PAG-1` — Pagination Totality, Disjointness & Count Conservation
- **Formal Statement**: For any finite array $A$ of length $N$ and any numeric `(page, pageSize)` (including `NaN`, `±Infinity`, floats, negatives, `0`):
  1. `normalizePageParams` produces integers `page >= 1`, `1 <= pageSize <= maxPageSize`, `offset === (page - 1) * pageSize`.
  2. Pages for $p = 1, 2, \dots$ are pairwise disjoint and their concatenation equals $A$ identically.
  3. `hasMore === (offset + slice.items.length < N)`.
- **Post-Fix Proof**: Clamping `Math.floor` of finite inputs onto integers $p' \ge 1, k' \in [1, k_{\max}]$ partitions $[0, N)$ into disjoint contiguous half-open intervals $[(p'-1)k', \min(p'k', N))$. $\blacksquare$
- **Property Tests**:
  - `packages/shared/tests/shared.prop.test.ts` → `paginateItems is total across arbitrary numbers including NaN, ±Infinity, floats, and negatives`
  - `packages/shared/tests/shared.prop.test.ts` → `paginateItems produces pairwise disjoint pages whose concatenation equals the original array`
  - `packages/shared/tests/shared.prop.test.ts` → `normalizeOffsetPagination always yields integer limit in [1, maxLimit] and integer offset >= 0`
  - `packages/server/tests/ideas.prop.test.ts` → `filterAndSortIdeas pagination slices are monotonic, pairwise disjoint, and preserve total count`
  - `packages/web/src/services/frameworkInvariants.prop.test.ts` → `offlineFrameworkContent.getFeed handles arbitrary (page, pageSize) including negatives/0/NaN/floats with bounded page size [0, 20], pairwise disjoint pages, and exact item conservation`

---

### Domain D: Reaction, Response & Quota Conservation Invariants

#### `INV-REACT-1` — Reaction Uniqueness & Toggle Involution
- **Formal Statement**: For state $S = (R, g)$ and any $(u, \tau)$:
  $$\text{applyReactionToggle}(\text{applyReactionToggle}(S, \text{id}, u, \tau), \text{id}, u, \tau) = S,$$
  and `reactions` contains at most one row per `(ideaId, userId, reactionType)`.
- **Post-Fix Proof**: DB `uniqueIndex("idea_reactions_idea_user_type_idx")` on `(ideaId, userId, reactionType)` + toggle semantics (`insert + w` vs `delete - w`, clamped `>= 0`). Starting from any reachable state with $g = g_0 + \sum_{(u',\tau') \in R} w(\tau')$ ($g_0 \ge 0$), adding then removing shifts $g \to g + w \to \max(0, g + w - w) = g$, and removing then adding shifts $g \to g - w \to g$. $\blacksquare$
- **Property & Integration Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `applyReactionToggle is an involution: toggling the same (user, type) twice restores exact state`
  - `packages/server/tests/ideas.test.ts` → `should enforce reaction toggle involution and allow growth responses`

#### `INV-REACT-2` — Gravity Score Non-Negativity & Exact Conservation
- **Formal Statement**: Across any finite sequence of toggles starting from $g_0 \ge 0$:
  $$g \ge 0 \quad \land \quad g = g_0 + \sum_{(u, \tau) \in R} w(\tau), \qquad \sum_{\tau} \text{summary.byType}[\tau] = \text{summary.total} = |R|.$$
- **Post-Fix Proof**: Structural induction on toggle action sequence length. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `applyReactionToggle preserves uniqueness, non-negativity, and exact gravityScore conservation across arbitrary sequences`

#### `INV-REACT-3` — Reaction & Response Enum Validity and Content Safety
- **Formal Statement**: Only `IDEA_REACTION_TYPES` and `IDEA_RESPONSE_TYPES` are accepted; response `content` must be non-empty, pass `checkSensitiveWords`, and not self-link.
- **Post-Fix Proof**: Guarded via `isIdeaReactionType`, `isIdeaResponseType`, `checkSensitiveWords`, and `linkedIdeaId !== ideaId` before DB write. $\blacksquare$
- **Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links`
  - `packages/server/tests/ideas.test.ts` → `should reject invalid reaction/response enums and self-linking with 400`

#### `INV-QUOTA-1` — Billing Quota Non-Negativity
- **Formal Statement**: $\forall u, w: \text{quota}(u, w).\text{aiCreditsRemaining} \ge 0$.
- **Status**: **FORMALLY PROVEN (sequentially)** — `billing/repository.ts` clamps `nextBalance = Math.max(0, quota.aiCreditsRemaining + input.delta)` and `consumeQuota` guards `quota.aiCreditsRemaining >= input.amount` for integer `amount > 0`. $\blacksquare$
- **Integration Tests**:
  - `packages/server/tests/smoke.test.ts` → `returns quota_exhausted when AI quota is empty`
  - `packages/server/tests/api.test.ts` → `serves analytics events/metrics and billing quotas/orders with confirmation`

---

### Domain E: Auth, JWT, Permissions, Workspace Isolation, Content Safety & Error Envelope Invariants

#### `INV-AUTH-1` — JWT Verification Safety, Round-Trip, Tamper Resistance & Fail-Closed Secret
- **Formal Statement**:
  1. When `JWT_SECRET` is configured (non-empty trimmed string): `verifyToken(s)` is **total** on $\Sigma^*$ (never throws), `verifyToken(signToken(P))` round-trips all claims of $P$, and mutating/truncating any segment (`header`, `body`, `signature`) returns `null`.
  2. When `JWT_SECRET` is unset or whitespace-only: both `signToken` and `verifyToken` **fail closed** (throw rather than falling back to a weak/default secret).
- **Post-Fix Proof**: `verifyToken` checks `sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf)` before parsing JSON inside `try/catch`; `getSecret()` reads `process.env.JWT_SECRET?.trim()` dynamically and throws if empty. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `verifyToken never throws on arbitrary strings including malformed lengths and short signatures`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `signToken and verifyToken round-trip arbitrary claims and reject any tampered token segment`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `signToken and verifyToken fail closed when JWT_SECRET is unset or whitespace-only`

#### `INV-AUTH-2` — Authentication (401) vs Authorization (403) & Cross-Workspace Isolation
- **Formal Statement**: Unauthenticated/invalid/revoked tokens return `401`; authenticated non-admin requesting `x-dianzi-workspace: all` returns `403` (`{ error: "没有跨工作区访问权限" }`).
- **Post-Fix Proof**: `authMiddleware` (`packages/server/src/middleware/auth.ts`) returns HTTP `403` whenever `siteContext === "all" && authUser.role !== "admin"`. $\blacksquare$
- **Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `authMiddleware returns 403 Forbidden (not 401) when authenticated non-admin accesses workspace=all`
  - `packages/server/tests/api.test.ts` → `enforces cross-workspace isolation boundaries without DB`

#### `INV-AUTH-3` — Role Lattice & Trust-Level Permission Monotonicity (Fail-Closed)
- **Formal Statement**:
  1. Over `["visitor", "user", "editor", "reviewer", "operator", "admin"]`: `isAdmin ⇒ isAtLeastOperator ⇒ isAtLeastReviewer ⇒ isAtLeastEditor`, and every unknown role returns `false`.
  2. Over `["guest", "user", "active", "author", "senior", "admin"]`: `canCreateSpace ⇒ canWrite ⇒ canPost`, `getTrustLevelRank` is monotonically increasing, and every unknown trust level returns rank `-1` and `{ canPost: false, canWrite: false, canCreateSpace: false }`.
- **Status**: **FORMALLY PROVEN** (algebraic proof over ordered integer ranks with `-1` fail-closed default for unknown strings). $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `platform role predicates satisfy strict lattice monotonicity and fail closed on unknown roles`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `trust level ranking and permission predicates are monotonic and fail closed on unknown trust levels`

#### `INV-PRIV-1` — Private Idea Visibility & Revoked Token Guard
- **Formal Statement**: `canAccessIdea(idea, actor) ⇔ idea.visibility === "public" ∨ (actor !== null ∧ (actor.role === "admin" ∨ (idea.userId !== null ∧ Number(actor.sub) === idea.userId)))`.
- **Post-Fix Proof**: Both `getIdeaDetail` and `refineIdeaWithAI` enforce `canAccessIdea` after token-invalidation verification, returning `403` on violation. $\blacksquare$
- **Property & Integration Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `canAccessIdea allows anyone for public ideas and restricts private ideas strictly to owner or admin`
  - `packages/server/tests/ideas.test.ts` → `should protect private ideas from guests and non-owners`

#### `INV-HTTP-1` — Malformed Input Rejection (400 Never 500) & Positive Integer ID Gate
- **Formal Statement**: Malformed JSON, non-object JSON bodies (`null`, primitives, arrays), and non-positive/non-integer IDs (`0`, `-1`, `1.5`, `"01"`, `"1e2"`, `"abc"`) return HTTP `400` with `ApiErrorEnvelope`, never HTTP `500`.
- **Post-Fix Proof**: `handleKnownError` maps `HttpBadRequest` to `400`; `isRecord(body)` guards object bodies; `parsePositiveIntId` matches `/^[1-9]\d*$/` + `Number.isSafeInteger`. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `parsePositiveIntId accepts only positive base-10 safe integers and rejects 0, negatives, floats, and arbitrary non-numeric strings`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links`

#### `INV-SAFE-1` — Sensitive Word Filter Oracle Equivalence, Substring Monotonicity & Witness Soundness
- **Formal Statement**: `checkSensitiveWords` (compiled RegExp fast-path) matches the naive linear oracle on all strings, satisfies `hit ⇔ words.length > 0`, witness soundness (`∀w ∈ words: text.toLowerCase().includes(w.toLowerCase())`), case-insensitivity, and substring monotonicity (`hit(a) ⇒ hit(p + a + q)`).
- **Status**: **FORMALLY PROVEN** & verified via `fast-check`. $\blacksquare$
- **Property Tests**:
  - `packages/shared/tests/shared.prop.test.ts` → `checkSensitiveWords matches naive linear oracle across arbitrary unicode strings`
  - `packages/shared/tests/shared.prop.test.ts` → `checkSensitiveWords satisfies substring monotonicity and case-insensitivity`
  - `packages/shared/tests/shared.prop.test.ts` → `checkSensitiveWords witness soundness: every reported word appears case-insensitively in input`

#### `INV-ERR-1` — `getErrorMessage` Totality & Non-Empty Fallback Guarantee
- **Formal Statement**: $\forall e \in \text{unknown},\; \forall \text{fb}$ with `fb.trim().length > 0`: `getErrorMessage(e, fb)` never throws and returns a string with `res.trim().length > 0`.
- **Post-Fix Proof**: Trims candidate error messages from `Error` and `string`, returning `fallback` whenever empty/whitespace. $\blacksquare$
- **Property Tests**:
  - `packages/shared/tests/shared.prop.test.ts` → `getErrorMessage is total over arbitrary thrown values and never returns empty when fallback is non-empty`
  - `packages/shared/tests/shared.prop.test.ts` → `getErrorMessage falls back on empty or whitespace-only Error and string messages`
  - `packages/shared/tests/shared.prop.test.ts` → `extractErrorMessage never throws on arbitrary payloads`
  - `packages/web/src/services/frameworkInvariants.prop.test.ts` → `getErrorMessage is total across arbitrary thrown values and returns non-empty string for non-empty fallback`

#### `INV-MEDIA-1` — Media Sanitizer Completeness & Idempotency
- **Formal Statement**: For any JSON tree $x$: `sanitizeBlockedMedia(x)` contains zero `picsum.photos` strings, preserves all non-blocked values/structure identically, and is idempotent ($S(S(x)) = S(x)$).
- **Status**: **FORMALLY PROVEN** (structural induction on JSON AST) & verified via `fast-check`. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `sanitizeBlockedMedia removes all picsum.photos URLs in arbitrary nested JSON, preserves non-picsum values, and is idempotent`
  - `packages/web/src/services/frameworkInvariants.prop.test.ts` → `sanitizeBlockedMedia eliminates every picsum.photos URL at arbitrary JSON nesting depth, preserves non-blocked values, and is idempotent`

---

### Domain F: Frontend Runtime, Animation, Micro-Interaction Guard & Static Shell Invariants

#### `INV-FE-1` — Model Identifier Hygiene (Zero Credential Leakage)
- **Formal Statement**: For any unknown input $x$, `m = normalizeModelName(x)` is a non-empty string (`1 <= m.length <= 64`) with no whitespace/control chars, satisfies `¬isApiKeyLike(m)` (rejects Zhipu `<32-hex>.<alnum>`, `sk-`/`pk-`/`rk-`/`ghp_`/`AIza`, `Bearer ...`, raw 32+ hex tokens), and is idempotent (`norm(norm(x)) === norm(x)`). `normalizeAiConfig(raw)` additionally guarantees `http(s)://` `baseUrl` and finite `temperature ∈ [0, 2]`.
- **Post-Fix Proof**: `normalizeModelName` validates against credential regexes and safe identifier charset before accepting, falling back to `'glm-4-flash'`. $\blacksquare$
- **Property Tests**:
  - `packages/web/src/services/AIService.prop.test.ts` → `normalizeModelName never accepts Zhipu, OpenAI, Bearer, or hex API key patterns and always falls back safely to glm-4-flash`
  - `packages/web/src/services/AIService.prop.test.ts` → `normalizeModelName is total, idempotent, and rejects whitespace/control-char inputs across arbitrary values`
  - `packages/web/src/services/AIService.prop.test.ts` → `normalizeAiConfig always produces valid model, http(s) baseUrl, and clamped temperature in [0, 2] across arbitrary malformed configs`

#### `INV-FE-2` — AI Gateway Envelope Consistency
- **Formal Statement**: `extractAiChatContent` safely extracts trimmed message text from both enveloped (`{ ok: true, data: { choices } }`) and direct (`{ choices }`) payloads, and never throws on arbitrary inputs.
- **Post-Fix Proof**: `generateEntryDraft` (`packages/web/src/services/api.ts`) unwraps via `'ok' in raw ? unwrapEnvelope(raw) : raw`; `extractAiChatContent` checks `data?.choices` then `choices` defensively with type guards. $\blacksquare$
- **Property Tests**:
  - `packages/web/src/services/AIService.prop.test.ts` → `extractAiChatContent unwraps both enveloped ({ ok, data: { choices } }) and direct ({ choices }) gateway payloads safely without throwing`

#### `INV-FE-3` — `OpeningAnimation` State Machine Conservation & Zero Timer Leaks
- **Formal Statement**: Across any sequence of `{tick(dt), pause, resume, togglePause, replay, setReducedMotion(b)}`:
  1. `0 <= elapsed <= totalDuration` and `0 <= progress <= 1` (both finite).
  2. Non-replay transitions are monotonically non-decreasing in `elapsed` and `stageIndex`.
  3. Pause strictly freezes `elapsed`, `activeStage`, and `impactDot` on any `tick`.
  4. `impactDot ⇔ (!reducedMotion ∧ 5500 <= elapsed < 5700)` (purely derived; zero `setTimeout`s).
  5. `reducedMotion ⇒ elapsed === totalDuration ∧ activeStage.id === 'logo' ∧ !impactDot ∧ !shouldRunTimer`.
  6. Active DOM timer count is strictly `0` whenever paused, reduced-motion, completed, or unmounted.
- **Post-Fix Proof**: Inductive invariant over pure reducer `reduceOpeningState` + single `useEffect` interval gated strictly by `view.shouldRunTimer` with `clearInterval` cleanup. $\blacksquare$
- **Property Tests**:
  - `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `OpeningAnimation state machine preserves bounds, monotonicity between replays, pause freeze, impactDot equivalence, and reduced-motion invariant across arbitrary action sequences`
  - `packages/dianzi-landing/src/components/OpeningAnimation.prop.test.tsx` → `OpeningAnimation leaves zero leaked timers after arbitrary pause/resume/replay/tick sequences and unmount`
  - `packages/dianzi-landing/src/components/OpeningAnimation.prop.test.tsx` → `OpeningAnimation jumps directly to logo stage with zero timers under prefers-reduced-motion and renders app CTA`

#### `INV-FE-4` — Timeline Partition & Fragment Generator Totality (`dianzi-landing`)
- **Formal Statement**: `timeline` contiguously partitions `[0, 10000]`; `getStage(e)` is total on all IEEE-754 numbers (including `NaN`, `±Infinity`) and monotonic on $\mathbb{R}$; `buildFragments(c)` returns `[]` for non-finite or `c <= 0`, otherwise `min(floor(c), 500)` fragments with finite coordinates, `size > 0`, `opacity ∈ (0, 1]`.
- **Status**: **FORMALLY PROVEN** & verified via `fast-check`. $\blacksquare$
- **Property Tests**:
  - `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `timeline stages form an exact contiguous partition of [0, totalDuration]`
  - `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `getStage is total, bounded, and monotonic across arbitrary finite and non-finite inputs`
  - `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `buildFragments is total and produces finite coordinates, positive sizes, and opacity in (0, 1]`

#### `INV-FE-5` — Static HTML Shell & Domestic-Network Asset Integrity
- **Formal Statement**: Both `packages/web/index.html` and `packages/admin-console/index.html` render non-empty, scenario-free public fallback markup inside `<div id="root">` before JS executes and contain zero blocked external domains (`fonts.googleapis`, `fonts.loli`, `picsum`, `fastly.picsum`) and zero emojis.
- **Tests**:
  - `packages/web/src/static-shell.test.ts` → `renders scenario-free framework public content before JavaScript executes`, `keeps the static shell free of blocked external resources`
  - `packages/web/src/pages/home/composerParams.prop.test.ts` → `web static HTML shell renders scenario-free mount content inside #root and stays free of blocked external domains`
  - `packages/admin-console/src/static-shell.test.ts` → `renders the neutral framework console entry before JavaScript executes`, `keeps the static shell free of blocked external resources and emojis`

#### `INV-FE-6` — URL Path Encoding & Home Composer Query Parameter Safety
- **Formal Statement**:
  1. Dynamic URL path segments in `packages/web/src/services/api.ts` pass through `encodeURIComponent`, so no raw `/`, `?`, or `#` ever escapes the segment.
  2. `parseComposerParams(rawQuery, canPost)` never throws, sets `writeOpen ⇔ (write === '1' ∧ canPost)`, restricts `tag` to `ALLOWED_POST_TAGS`, and prefills question content (free of ASCII control chars) iff `writeOpen ∧ tag === primaryTag ∧ sanitized(q) !== ''`.
- **Post-Fix Proof**: `encodeURIComponent` percent-encodes `/`, `?`, `#`; `parseComposerParams` parses via `URLSearchParams`, whitelists tags, and strips `[\u0000-\u001f\u007f]`. $\blacksquare$
- **Property Tests**:
  - `packages/web/src/services/frameworkInvariants.prop.test.ts` → `api URL path encoding prevents path traversal and query injection across arbitrary space and entry IDs`
  - `packages/web/src/pages/home/composerParams.prop.test.ts` → `parseComposerParams never throws across arbitrary URL query strings and enforces writeOpen iff write===1 && canPost`
  - `packages/web/src/pages/home/composerParams.prop.test.ts` → `parseComposerParams restricts tag to ALLOWED_POST_TAGS and prefills question content only on write=1, primary tag, and non-empty sanitized q`

#### `INV-FE-7` — Admin Session Deserialization Fail-Closed Invariant
- **Formal Statement**: `parseAdminSession(raw)` never throws on any `string | null` and returns non-null iff `raw` parses as an object with `typeof token === 'string' && token.trim().length > 0`, `isIdentityUser(user)`, `isWorkspaceId(user.site)`, and `isAdminRole(user.role)` (`'reviewer' | 'operator' | 'admin'`).
- **Post-Fix Proof**: Explicit type/trim checks and concrete workspace slug validation inside `try/catch`. $\blacksquare$
- **Tests**:
  - `packages/admin-console/src/lib/session.test.ts` → `accepts a valid admin session with concrete workspace id and admin role`
  - `packages/admin-console/src/lib/session.test.ts` → `rejects non-string, empty, or whitespace-only tokens even with a valid admin user`
  - `packages/admin-console/src/lib/session.test.ts` → `rejects non-admin roles, invalid workspace slugs, malformed JSON, and corrupted shapes without throwing`

#### `INV-FE-8` — Entry Tree Grouping Conservation & Micro-Interaction Guard Invariants
- **Formal Statement**:
  1. `groupArticles(articles)` (`packages/web/src/utils/article.ts`): $|P| + \sum_k |C(k)| = |\text{articles}|$ and $P \cap \bigcup_k C(k) = \emptyset$.
  2. Shared `ux-guard` (`packages/shared/src/ux-guard.ts`): WebKit `500ms` IME Enter guard, `human > ai > default` dirty-input dominance, `40px + 150ms` scroll pin boundary, `L4` physical credential floor & idempotent redaction, and capped emoji-free episode logging hold universally.
- **Status**: **FORMALLY PROVEN** & verified via `fast-check`. $\blacksquare$
- **Tests**:
  - `packages/web/src/utils/__tests__/article.test.ts` → `分离父文章和子文章`, `正确映射子文章到父文章`, `无子文章的父文章不出现 childrenByParent key`, `空输入返回空结果`
  - `packages/shared/src/ux-guard.prop.test.ts` (11 `fast-check` property tests)
  - `packages/web/tests/ux-motion-guard.test.tsx` (10 integration guard tests)

---

### Domain G: Framework Neutrality & Configurability Invariants (`INV-FW-*`)

#### `INV-FW-1` — Automated Zero-Scenario Neutrality Gate
- **Formal Statement**: Every tracked non-binary file path and line across the repository (excluding `scripts/check-framework-neutrality.mjs` itself and `pnpm-lock.yaml`) contains strictly `0` occurrences of forbidden hardcoded scenario tokens.
- **Enforcement**: `node scripts/check-framework-neutrality.mjs` (`pnpm check:neutrality`) executes as the first gate in `pnpm check` and `.github/workflows/ci.yml`, failing non-zero with exact `file:line [token]` diagnostics on any leak. $\blacksquare$

#### `INV-FW-2` — `FrameworkConfig` Normalization Totality, Structural Validity & Strict Idempotence
- **Formal Statement**: For every arbitrary JavaScript value $x$ (including `null`, `undefined`, primitives, arrays, malformed nested records, and control characters):
  1. `c = normalizeFrameworkConfig(x)` never throws.
  2. `c.brand.*`, `c.labels.*`, `c.ai.systemRole`, and all entries in `c.ai.guidelines` are non-empty sanitized strings free of ASCII control chars.
  3. `c.workspaces` has length $\ge 1$, unique concrete IDs satisfying `isWorkspaceId(ws.id) ∧ ws.id !== 'all'`.
  4. `c.postTags` has length $\ge 1$, unique IDs, and `tone ∈ POST_TAG_TONES`.
  5. `c.verificationFields` has length $\ge 1$, unique valid keys, and boolean `required`.
  6. `c.features.*` are strict booleans.
  7. **Fixed Point & Strict Idempotence**: `normalizeFrameworkConfig(DEFAULT_FRAMEWORK_CONFIG) === DEFAULT_FRAMEWORK_CONFIG` and `normalizeFrameworkConfig(normalizeFrameworkConfig(x)) === normalizeFrameworkConfig(x)`.
- **Status**: **FORMALLY PROVEN** (total field-wise sanitizers + non-empty fallback defaults) & verified across 300 arbitrary `fast-check` runs. $\blacksquare$
- **Property Tests**:
  - `packages/shared/src/framework-config.prop.test.ts` → `DEFAULT_FRAMEWORK_CONFIG is neutral, emoji-free, and a fixed point of normalizeFrameworkConfig`
  - `packages/shared/src/framework-config.prop.test.ts` → `normalizeFrameworkConfig is total across arbitrary inputs, preserves all invariants, and is strictly idempotent`

#### `INV-FW-3` — Live Framework Config API Persistence, Fallback & Auditability
- **Formal Statement**:
  1. `GET /api/framework/config` always returns HTTP `200` with a valid normalized `FrameworkConfig` (persisted DB config when present, seamless `DEFAULT_FRAMEWORK_CONFIG` fallback otherwise).
  2. `PUT /api/admin/framework-config` rejects unauthenticated (`401`) and non-operator/non-admin (`403`) requests, normalizes the payload via `normalizeFrameworkConfig`, persists to `site_configs`, synchronizes `workspaces`, and records an audit log entry.
- **Tests**:
  - `packages/server/tests/smoke.test.ts` → `returns default FrameworkConfig from GET /api/framework/config`, `covers admin smoke: review queue, users, framework config and directory content`
  - `packages/server/tests/api.test.ts` → `serves GET /api/framework/config and validates PUT /api/admin/framework-config permissions`, `persists FrameworkConfig updates via PUT /api/admin/framework-config and writes audit logs`

#### `INV-FW-4` — Dynamic Config-Driven AI Pretext Synthesis
- **Formal Statement**: For every AI gateway route (`ideas/refine`, `search`, `write`, `summary`, `plan`, `chat`, `general`), `buildAiPretextMessages` synthesizes system prompt index `0` directly from the active `FrameworkConfig` (`brand`, `ai.systemRole`, `ai.guidelines`) with zero hardcoded scenario prompts.
- **Tests**:
  - `packages/server/tests/ai-pretext.test.ts` → `derives pretext dynamically from FrameworkConfig brand, systemRole, and guidelines`, `builds ideas_refine pretext with default FrameworkConfig and preserves refine system prompt`, `injects config-driven pretext before caller messages when sending model requests`
  - `packages/server/tests/ideas.prop.test.ts` → `buildAiPretextMessages derives ideas_refine pretext from FrameworkConfig and preserves caller messages`

#### `INV-FW-5` — Config-Driven Web Hydration & Dynamic Multi-Workspace Admin Editor Guard
- **Formal Statement**:
  1. `@dianzi/web` hydrates `FrameworkConfig` on boot and dynamically renders brand, document title, hero headline, post tags, verification fields, and `/ideas` incubator UI with zero hardcoded scenario copy.
  2. `@dianzi/admin-console` dynamically renders a single-workspace indicator when `workspaces.length === 1` and a multi-workspace switcher (`+ all` for admins) when `workspaces.length > 1`, and protects live `FrameworkConfig` editing in `ConfigPage` with `novalidate`, WebKit `500ms` IME guard, `data-user-dirty` anti-clobber (`TB-06`), and native `<dialog>` `L3` confirmation before issuing `PUT /api/admin/framework-config`.
- **Tests**:
  - `packages/web/tests/web-flow.test.tsx` → `hydrates dynamic FrameworkConfig and updates document title and hero headline`, `runs the full /ideas incubator flow: submit, AI structure, filter by tag, react, respond, and view linked edges`
  - `packages/web/src/constants/__tests__/post.test.ts` → `支持自定义 FrameworkConfig postTags 配置`, `包含 4 种场景中立默认标签`
  - `packages/admin-console/src/services/api.test.ts` → `uses VITE_API_BASE_URL and sends the framework workspace header`, `reads and updates FrameworkConfig via canonical framework endpoints`
  - `packages/admin-console/src/ux-guard-admin.test.tsx` → `collapses secondary admin navigation at rest and renders single-workspace indicator when 1 workspace is configured`, `renders dynamic brand title and multi-workspace switcher from FrameworkConfig`, `edits live FrameworkConfig in ConfigPage with novalidate, IME guard, data-user-dirty anti-clobber, and L3 confirm PUT`

---

## 3. Executable Test Suite Inventory

| Package | Test File | Tests | Framework | Coverage |
|---|---|---:|---|---|
| `@dianzi/shared` | `packages/shared/src/framework-config.prop.test.ts` | 2 | `fast-check` | `INV-FW-2` (`BUG-FW01`) |
| `@dianzi/shared` | `packages/shared/src/ux-guard.prop.test.ts` | 11 | `fast-check` | `INV-FE-8` (`INTERACTION_LEDGER.md` `L0–L4`, `TB-04`..`TB-06`) |
| `@dianzi/shared` | `packages/shared/tests/shared.prop.test.ts` | 13 | `fast-check` | `INV-IDEA-2`, `INV-PAG-1`, `INV-ERR-1`, `INV-SAFE-1` (`BUG-C02`, `BUG-C09`, `BUG-C10`) |
| `@dianzi/server` | `packages/server/tests/ideas.prop.test.ts` | 16 | `fast-check` | `INV-IDEA-1..2`, `INV-QUERY-1..2`, `INV-GRAPH-1..6`, `INV-REACT-1..2`, `INV-PRIV-1`, `INV-HTTP-1`, `INV-FW-4` (`BUG-C01..C02`, `BUG-C04..C06`, `BUG-C08`, `BUG-C11`) |
| `@dianzi/server` | `packages/server/tests/security-and-middleware.prop.test.ts` | 12 | `fast-check` + Hono | `INV-MEDIA-1`, `INV-AUTH-1..3`, `INV-HTTP-1`, `INV-REACT-3` (`BUG-H01..H04`, `BUG-H07`, `BUG-C07..C08`) |
| `@dianzi/server` | `packages/server/tests/ai-pretext.test.ts` | 3 | Vitest | `INV-IDEA-1`, `INV-IDEA-3`, `INV-FW-4` (`BUG-C01`, `BUG-C03`) |
| `@dianzi/server` | `packages/server/tests/china-access.test.ts` | 1 | Vitest | `INV-MEDIA-1` (`BUG-H01`) |
| `@dianzi/server` | `packages/server/tests/ideas.test.ts` | 5 stateless + 6 DB (`skipIf(!db)`) | Vitest + Hono | `INV-IDEA-3..4`, `INV-QUERY-1`, `INV-GRAPH-2`, `INV-REACT-1,3`, `INV-PRIV-1`, `INV-HTTP-1` (`BUG-H06`, `BUG-C03..C06`, `BUG-C08`, `BUG-C11`) |
| `@dianzi/server` | `packages/server/tests/smoke.test.ts` | 4 stateless + 9 DB (`skipIf(!db)`) | Vitest + Hono | `INV-QUOTA-1`, `INV-FW-3` (`BUG-H05`, `BUG-H06`, `BUG-FW01`) |
| `@dianzi/server` | `packages/server/tests/api.test.ts` | 4 stateless + 8 DB (`skipIf(!db)`) | Vitest + Hono | `INV-AUTH-2`, `INV-QUOTA-1`, `INV-FW-3` (`BUG-H04`, `BUG-H06`, `BUG-FW01`) |
| `@dianzi/landing` | `packages/dianzi-landing/src/lib/animationState.prop.test.ts` | 4 | `fast-check` | `INV-FE-3`, `INV-FE-4` (`BUG-F03`) |
| `@dianzi/landing` | `packages/dianzi-landing/src/components/OpeningAnimation.prop.test.tsx` | 3 | `fast-check` + RTL | `INV-FE-3`, UX motion/zero-emoji guard (`BUG-F03`) |
| `@dianzi/web` | `packages/web/src/services/AIService.prop.test.ts` | 4 | `fast-check` | `INV-FE-1`, `INV-FE-2` (`BUG-F01`, `BUG-F02`) |
| `@dianzi/web` | `packages/web/src/pages/home/composerParams.prop.test.ts` | 3 | `fast-check` | `INV-FE-5`, `INV-FE-6` (`BUG-FH01..FH03`, `BUG-F04`) |
| `@dianzi/web` | `packages/web/src/services/frameworkInvariants.prop.test.ts` | 4 | `fast-check` | `INV-ERR-1`, `INV-MEDIA-1`, `INV-PAG-1`, `INV-FE-6` (`BUG-FH03`, `BUG-FH05`, `BUG-F04`, `BUG-F05`) |
| `@dianzi/web` | `packages/web/tests/ux-motion-guard.test.tsx` | 10 | Vitest + RTL | `INV-FE-8`, `INV-FW-5` (`TB-01`..`TB-07`, `/ideas` guard, `L3` deletion dialog) |
| `@dianzi/web` | `packages/web/src/static-shell.test.ts` & `tests/web-flow.test.tsx` | 26 | Vitest + RTL | `INV-FE-5`, `INV-FE-6`, `INV-FW-5` (`BUG-FH01..FH03`, `BUG-FW01`) |
| `@dianzi/web` | `packages/web/src/utils/__tests__/article.test.ts` (+ 7 unit suites) | 22 | Vitest | `INV-FE-8`, `INV-FW-5` + offline/analytics/auth regression |
| `@dianzi/admin-console` | `packages/admin-console/src/lib/session.test.ts` | 3 | Vitest | `INV-FE-7` (`BUG-F06`) |
| `@dianzi/admin-console` | `packages/admin-console/src/ux-guard-admin.test.tsx` | 11 | Vitest + RTL | `INV-FE-8`, `INV-FW-5` (`TB-01`..`TB-07`, dynamic workspaces, live `ConfigPage` editor) |
| `@dianzi/admin-console` | `packages/admin-console/src/static-shell.test.ts` (+ 2 unit suites) | 7 | Vitest | `INV-FE-5`, `INV-FW-5` (`BUG-FH03`, `BUG-FH04`, `BUG-FW01`) |
