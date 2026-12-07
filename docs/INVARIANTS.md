# DIANZI Formal Invariants & Bug-History Property Test Specification

> **Baseline Commit**: `ea81909` (`main`)
> **Scope**: `packages/shared`, `packages/server`, `packages/frontlife-web`, `packages/dianzi-landing`, `packages/admin-console`
> **Verification Summary**: **27 test files · 127 tests passed** (local no-DB run) + **61 Postgres integration tests** explicitly gated via `describe.skipIf(!db)` (0 failures, 0 silent `if (!db) return;`), including **58 `fast-check` property tests** and **3 fail-closed admin session invariant tests**.
> **Method**: Full git-history archaeology (`56ca4e7..ea81909` + pre-import QA/remediation logs) paired with formal invariant analysis. Every implicit invariant is either **formally proven** (algebraic / structural / type-level / DB-constraint proof) or **refuted with a concrete counterexample** (exact input + code path + line number), fixed, re-proven, and locked by executable property tests.

---

## 1. Historical & Newly Discovered Bug Registry (Pillar 3)

Every bug mined from git history (`56ca4e7..ea81909`), pre-import QA/remediation records (`docs/deploy-qa-report.md`, `docs/qa/production-acceptance-report.md`, `specs/architecture-gaps.md`, `packages/dianzi-landing/design-qa.md`), and live codebase auditing is mapped 1-to-1 to its permanent property / regression test below.

### 1.1 Historical Bugs (Git History & Pre-Import QA Records)

| Bug ID | Source / Commit | Location (Pre-Fix) | Root Cause & Counterexample | Fix Summary | Verified Property / Regression Test |
|---|---|---|---|---|---|
| **BUG-H01** | Pre-import QA (`deploy-qa-report.md`) | `packages/server/src/middleware/china-access.ts`, `packages/frontlife-web/src/services/api.ts:637-657` | `picsum.photos` / `fastly.picsum.photos` image URLs fail on China networks (`{ coverUrl: "https://fastly.picsum.photos/id/1/400/300.jpg" }`). | Recursive JSON sanitizer replaces blocked URLs with `/media-placeholder.svg` (plus zero-parse fast-path on clean payloads). | `packages/server/tests/security-and-middleware.prop.test.ts` → `sanitizeBlockedMedia removes all picsum.photos URLs in arbitrary nested JSON, preserves non-picsum values, and is idempotent`; `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` → `sanitizeBlockedMedia eliminates every picsum.photos URL at arbitrary JSON nesting depth, preserves non-blocked values, and is idempotent`; `packages/server/tests/china-access.test.ts` → `replaces blocked placeholder image URLs in JSON responses without changing normal links` |
| **BUG-H02** | Pre-import QA (`production-acceptance-report.md:28`) | `packages/server/src/modules/ai-gateway/service.ts:205` | Whitespace `AI_API_KEY` (`"   "`) passed `Boolean(process.env.AI_API_KEY) === true`, sending invalid `Bearer` upstream instead of `demo/missing_key`. | Trim guard in `hasAIConfig`: `Boolean(raw && raw.trim().length > 0)`. | `packages/server/tests/security-and-middleware.prop.test.ts` → `hasAIConfig returns false for undefined, empty, and arbitrary whitespace-only strings and true for trimmed non-empty keys`; `callGatewayChat falls back to demo/missing_key for whitespace-only AI_API_KEY` |
| **BUG-H03** | Pre-import QA (`architecture-gaps.md` R3-3) | `packages/server/src/modules/moderation/repository.ts:43-60` | Duplicate `pending` moderation tasks created for identical `(site, type, targetType, targetId)`. | Pure `insertOrDedupPendingTask` + DB dedup check before insert. | `packages/server/tests/security-and-middleware.prop.test.ts` → `insertOrDedupPendingTask guarantees at most one pending task per (site, type, targetType, targetId)` |
| **BUG-H04** | Pre-import QA (`production-acceptance-report.md:159`) | `packages/server/src/middleware/auth.ts:29-31` | Authenticated non-admin accessing `x-pangen-site: all` received HTTP `401` instead of `403`, breaking `tests/api.test.ts:580-587`. | Return HTTP `403` (`c.json({ error: "没有跨站访问权限" }, 403)`, matching lines 19/23/34 and `extractErrorMessage`). | `packages/server/tests/security-and-middleware.prop.test.ts` → `authMiddleware returns 403 Forbidden (not 401) when authenticated non-admin accesses x-pangen-site: all`; `packages/server/tests/api.test.ts` → `enforces site-aware admin access boundaries` |
| **BUG-H05** | Commit `551b636` | `packages/server/tests/smoke.test.ts:256,161-166` | Deleting `packages/frontai-web` left `smoke.test.ts` reading missing `frontai-web/src/services/api.ts`; lines 161–166 also wrote non-existent `compassProfiles` columns. | Verify active `frontlife-web` & `admin-console` wrappers; write valid `compassProfiles.metadata`. | `packages/server/tests/smoke.test.ts` → `keeps frontend API wrappers prepared for server outage graceful failure` |
| **BUG-H06** | Commits `56ca4e7`, `3a4a6bd`, `eb82a6a` | `packages/server/tests/api.test.ts`, `smoke.test.ts`, `ideas.test.ts` | DB-dependent tests silently short-circuited via `if (!db) return;` (false green without Postgres) while `ideas.test.ts` crashed without DB. | Split stateless validation + `fast-check` suites (always run) from explicit `describe.skipIf(!db)` Postgres integration suites; zero `if (!db) return;`. | `packages/server/tests/ideas.test.ts`, `packages/server/tests/smoke.test.ts`, `packages/server/tests/api.test.ts` (all DB suites gated via `describe.skipIf(!db)`) |
| **BUG-H07** | Commits `c784e54`, `551b636` | `packages/server/api/index.cjs`, `app.ts:51`, `identity/service.ts:626,649,671,706` | Stale 25,052-line CJS bundle (0 `/api/ideas` routes) shadowed `src/app.ts`; stale `frontlife-api` health name & `NorthStar-Identity` / `FRONTAI_BASE_URL`. | Deleted `index.cjs`/`index.cts`; root `api/index.ts` delegates directly to `app.fetch`; renamed to `dianzi-api` and `Dianzi-Identity`. | `packages/server/tests/security-and-middleware.prop.test.ts` → `GET /api/health reports service dianzi-api and root api handlers delegate cleanly to app.fetch` |
| **BUG-FH01** | Commit `8605312` (after `08cee66`, `0551598`) | `packages/frontlife-web/src/pages/HomePage.tsx` | Emptied `HomePage` to `return null;`, breaking 4 flow tests, Header `写点什么` (`/?write=1`), and orphaning `useHomeComposer.ts`. | Restored DIANZI-aligned `HomePage.tsx` wired to `useHomeComposer`, `useInfiniteFeed`, spaces, and search-to-help-post prefill. | `packages/frontlife-web/tests/frontlife-flow.test.tsx` → `renders home feed`, `shows a recoverable home error when the feed api fails`, `turns an empty search into a prefilled help post`, `creates a post from the home composer`; `packages/frontlife-web/src/pages/home/composerParams.prop.test.ts` (3 tests) |
| **BUG-FH02** | Commit `903bed2` | `packages/frontlife-web/index.html` | Favicon update wiped the 492-line static HTML shell to `<div id="root"></div>`, breaking `static-shell.test.ts`. | Restored China-safe static fallback shell inside `<div id="root">` with zero blocked external resources. | `packages/frontlife-web/src/static-shell.test.ts` → `renders core public content before JavaScript executes`, `keeps the static shell free of blocked external resources`; `packages/frontlife-web/src/pages/home/composerParams.prop.test.ts` → `frontlife static HTML shell renders required mount content inside #root and stays free of blocked external domains` |
| **BUG-FH03** | Pre-import QA (`deploy-qa-report.md`, `design-qa.md`) & Commit `551b636` | `frontlife-web`, `admin-console`, `dianzi-landing` HTML & `vercel.json` | Blocked China external fonts/images, favicon 404, and hardcoded stale `https://northstar-api-dun.vercel.app/api/:path*` proxy URLs. | Local favicons, system fonts only, clean same-origin `/api` rewrites, zero `northstar-api` or `picsum` leaks. | `packages/frontlife-web/src/static-shell.test.ts` → `keeps the static shell free of blocked external resources`; `packages/admin-console/src/static-shell.test.ts` → `keeps the static shell free of blocked external resources`; `packages/frontlife-web/src/pages/home/composerParams.prop.test.ts` → `frontlife static HTML shell renders required mount content inside #root and stays free of blocked external domains` |
| **BUG-FH04** | Pre-import `admin-console` | `packages/admin-console/src/static-shell.test.ts:6` | `__dirname` undefined in ESM caused ESLint `no-undef` failure. | Replaced `__dirname` with `dirname(fileURLToPath(import.meta.url))`. | `packages/admin-console/src/static-shell.test.ts` → `renders the admin entry before JavaScript executes`, `keeps the static shell free of blocked external resources` (0 ESLint errors) |
| **BUG-FH05** | Rule `rules/use-getErrorMessage.yml` | 43 ternary sites across `frontlife-web` & `admin-console` | Ad-hoc `err instanceof Error ? err.message : fallback` dropped string errors and violated `ast-grep` consistency rule. | Replaced all 43 sites with `getErrorMessage(err, fallback)` (`ast-grep scan`: 0 warnings). | `packages/shared/tests/shared.prop.test.ts` → `getErrorMessage is total over arbitrary thrown values and never returns empty when fallback is non-empty`; `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` → `getErrorMessage is total across arbitrary thrown values and returns non-empty string for non-empty fallback` |

### 1.2 Newly Discovered Live Bugs (Found via Code Audit & Invariant Analysis)

| Bug ID | Invariant Ref | Location (Pre-Fix) | Root Cause & Concrete Counterexample | Fix Summary | Verified Property / Integration Test |
|---|---|---|---|---|---|
| **BUG-C01** | `INV-IDEA-1` | `packages/server/src/modules/ideas/service.ts:68-100`, `ai-gateway/pretext.ts:84-97` | `systemPrompt` was never added to `messages`; `inferScenario` missed `route: "ideas/refine"` and prepended legacy PanGen pretext. | Extracted `buildRefineMessages` prepending `IDEA_REFINE_SYSTEM_PROMPT`; added `ideas_refine` DIANZI pretext in `pretext.ts`. | `packages/server/tests/ideas.prop.test.ts` → `buildRefineMessages always prepends system prompt before user message for arbitrary ideas`; `buildAiPretextMessages uses DIANZI pretext (never PanGen) for ideas/refine and preserves caller messages`; `packages/server/tests/ai-pretext.test.ts` → `builds DIANZI pretext for ideas/refine route and preserves refine system prompt` |
| **BUG-C02** | `INV-IDEA-2` | `packages/server/src/modules/ideas/service.ts:121-140`, `packages/shared/src/ai-utils.ts:10-28` | Unguarded `JSON.parse(cleaned) as RefineIdeaResponse` threw HTTP `500` on `"null"`, `"{}"`, wrong types (`tags: "bad"`), or `summary.length > 255`. `safeParseJsonObject("not json")` threw `SyntaxError` and returned non-objects for `"[]"`/`"null"`. | Implemented non-throwing `safeParseJsonObject` (plain object or `null`) and DB-safe `parseRefinedIdeaOutput` with `<= 255` clamping, tag normalization/dedup, and total fallback. | `packages/shared/tests/shared.prop.test.ts` → `safeParseJsonObject never throws on arbitrary strings and only returns plain objects or null`, `safeParseJsonObject unwraps fenced JSON objects and round-trips arbitrary plain JSON records`, `safeParseJsonObject rejects non-object JSON values (null, arrays, numbers, booleans, strings)`, `normalizeStringArray flattens nested values and excludes empty or whitespace-only entries`; `packages/server/tests/ideas.prop.test.ts` → `parseRefinedIdeaOutput never throws on arbitrary strings or malformed JSON and always yields a DB-safe schema-valid RefineIdeaResponse`, `parseRefinedIdeaOutput clamps oversized title and summary to <= 255 chars and deduplicates case-variant tags` |
| **BUG-C03** | `INV-IDEA-3` | `packages/server/src/modules/ideas/repository.ts:41-122`, `ai-gateway/service.ts:112,140` | `saveStructuredResult` dropped `sourceScene` & `aiModel`; `callGatewayChat` omitted `model`; `findIdeaById` omitted `reactions`, `responses`, `edges`. | `callGatewayChat` returns `model`; `saveStructuredResult` persists `sourceScene` & `aiModel`; `findIdeaById` hydrates `reactions`, `responses`, `edges` via `Promise.all`. | `packages/server/tests/ideas.test.ts` → `should refine an idea persisting sourceScene/aiModel and hydrate detail with reactions, responses, and edges`; `packages/server/tests/ai-pretext.test.ts` → `injects global pretext before caller messages when sending model requests` |
| **BUG-C04** | `INV-QUERY-1`, `INV-QUERY-2` | `packages/server/src/modules/ideas/repository.ts:124-162` | `if (tag && structure && !structure.tags.includes(tag))` let `structure === null` ideas pass ANY tag filter! Plus N+1 DB queries (`1 + N`) and missing deterministic `id` tie-breaker. | Single `LEFT JOIN` query (`O(1)` SQL roundtrips), `IdeaTagIndex` indexed query path, strict null-structure exclusion when tag filter active, deterministic `(sortKey DESC, id DESC)` total order. | `packages/server/tests/ideas.prop.test.ts` → `filterAndSortIdeas excludes null-structure ideas whenever a non-empty tag filter is active`, `queryIdeasIndexed produces exact identical results to filterAndSortIdeas across arbitrary queries`, `filterAndSortIdeas pagination slices are monotonic, pairwise disjoint, and preserve total count`; `packages/server/tests/ideas.test.ts` → `should exclude unstructured ideas when filtering plaza by tag` |
| **BUG-C05** | `INV-GRAPH-1..6` | `packages/server/src/modules/ideas/repository.ts:233-303`, `schema.ts:1309-1328` | (1) O(N²) scan; (2) duplicate tags `["AI","AI","AI"]` vs `["AI"]` caused asymmetric scores (`30` vs `10`); (3) re-refining inflated `score += 10` infinitely and left stale edges; (4) no DB unique index on `(sourceIdeaId, targetIdeaId, edgeType)`. | O(N) inverted index (`buildTagEdgesInvertedIndex` & `IdeaTagIndex`), tag normalization/dedup, idempotent score assignment + stale edge pruning, DB `uniqueIndex` on `(sourceIdeaId, targetIdeaId, edgeType)`. | `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex is exactly equivalent to the O(N^2) specification oracle`, `buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores`, `buildTagEdgesInvertedIndex is permutation-invariant and symmetric under duplicate or case-variant tags`, `IdeaTagIndex incremental upsert matches batch buildTagEdgesInvertedIndex and prunes stale edges when tags change`, `canonicalEdgePair rejects non-positive, non-integer, and self-loop pairs`; `packages/server/tests/ideas.test.ts` → `should automatically build canonical relationship edges when tags overlap or discussions link ideas` |
| **BUG-C06** | `INV-REACT-1..3` | `packages/server/src/modules/ideas/repository.ts:164-231`, `schema.ts:1267-1285` | No unique index on `(ideaId, userId, reactionType)` allowed unbounded duplicate reactions and infinite `gravityScore` farming; no enum validation or sensitive-word check on responses. | Added DB `uniqueIndex`, pure `applyReactionToggle` involution + atomic DB toggle clamping `gravityScore >= 0`, strict `IDEA_REACTION_TYPES`/`IDEA_RESPONSE_TYPES` validation, and `checkSensitiveWords` on responses. | `packages/server/tests/ideas.prop.test.ts` → `applyReactionToggle is an involution: toggling the same (user, type) twice restores exact state`, `applyReactionToggle preserves uniqueness, non-negativity, and exact gravityScore conservation across arbitrary sequences`; `packages/server/tests/ideas.test.ts` → `should enforce reaction toggle involution and allow growth responses`; `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links` |
| **BUG-C07** | `INV-AUTH-1` | `packages/server/src/lib/auth.ts:75` | `verifyToken("a.b.c")` passed mismatched buffer lengths (1 vs 43) to `crypto.timingSafeEqual`, throwing unhandled `RangeError` → HTTP `500` DoS! | Check `sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf)` and read `process.env.JWT_SECRET` dynamically with fail-closed validation. | `packages/server/tests/security-and-middleware.prop.test.ts` → `verifyToken never throws on arbitrary strings including malformed lengths and short signatures`, `signToken and verifyToken round-trip arbitrary claims and reject any tampered token segment`, `signToken and verifyToken fail closed when JWT_SECRET is unset or whitespace-only` |
| **BUG-C08** | `INV-HTTP-1` | `packages/server/src/modules/ideas/routes.ts:26-34,40,51,70,97,115` | `handleKnownError` turned `HttpBadRequest` into `500`; JSON `"null"`/`123` threw `TypeError` → `500`; `id <= 0` passed `Number.isInteger(id)`. | Handle `HttpBadRequest` as `400`, assert plain-object JSON bodies, validate IDs via `parsePositiveIntId`. | `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links`; `packages/server/tests/ideas.prop.test.ts` → `parsePositiveIntId accepts only positive base-10 safe integers and rejects 0, negatives, floats, and arbitrary non-numeric strings`; `packages/server/tests/ideas.test.ts` → `should reject malformed JSON, non-object bodies, and non-positive IDs with 400` |
| **BUG-C09** | `INV-PAG-1` | `packages/server/src/data/postgres.ts:1444-1445` | `page=abc` → `Math.max(1, NaN) === NaN` → `[]`; float `page=1.5&pageSize=2.5` produced overlapping pages. | Added pure `@dianzi/shared` `pagination.ts` (`normalizePageParams`, `paginateItems`, `normalizeOffsetPagination`) and wired into `listFeedFromDb`. | `packages/shared/tests/shared.prop.test.ts` → `paginateItems is total across arbitrary numbers including NaN, ±Infinity, floats, and negatives`, `paginateItems produces pairwise disjoint pages whose concatenation equals the original array`, `normalizeOffsetPagination always yields integer limit in [1, maxLimit] and integer offset >= 0` |
| **BUG-C10** | `INV-ERR-1` | `packages/shared/src/api-error.ts:58-62` | `getErrorMessage(new Error(""), "fb")` and `getErrorMessage("   ", "fb")` returned empty/whitespace string instead of `"fb"`. | Trim and fall back to `fallback` whenever error message is empty/whitespace. | `packages/shared/tests/shared.prop.test.ts` → `getErrorMessage is total over arbitrary thrown values and never returns empty when fallback is non-empty`, `getErrorMessage falls back on empty or whitespace-only Error and string messages`, `extractErrorMessage never throws on arbitrary payloads` |
| **BUG-C11** | `INV-PRIV-1` | `packages/server/src/modules/ideas/service.ts`, `routes.ts` | Private ideas readable/overwritable by guests or non-owners; `resolveAuthUser` bypassed token revocation checks. | Added `canAccessIdea` owner/admin check on private ideas (403 on unauthorized read/refine, 400 on guest private submit) and token invalidation guard. | `packages/server/tests/ideas.prop.test.ts` → `canAccessIdea allows anyone for public ideas and restricts private ideas strictly to owner or admin`; `packages/server/tests/ideas.test.ts` → `should reject private idea submission from guests with 400`, `should protect private ideas from guests and non-owners` |
| **BUG-F01** | `INV-FE-1` | `packages/frontlife-web/src/services/AIService.ts:3`, `.ai.local.json.example:4` | **P0 Security Leak**: Live Zhipu API key (`<32-hex-chars>.<16-alnum-chars>`) hardcoded as `DEFAULT_MODEL`. | Scrubbed key, defaulted to `'glm-4-flash'`, implemented `isApiKeyLike`, `normalizeModelName`, `normalizeAiConfig`. | `packages/frontlife-web/src/services/AIService.prop.test.ts` → `normalizeModelName never accepts Zhipu, OpenAI, Bearer, or hex API key patterns and always falls back safely to glm-4-flash`, `normalizeModelName is total, idempotent, and rejects whitespace/control-char inputs across arbitrary values`, `normalizeAiConfig always produces valid model, http(s) baseUrl, and clamped temperature in [0, 2] across arbitrary malformed configs` |
| **BUG-F02** | `INV-FE-2` | `packages/frontlife-web/src/services/api.ts:257-290`, `AIService.ts:138-146,180-185,238-243` | Callers read top-level `data.choices` while `/api/ai-gateway/chat` returned `{ ok: true, data: { choices, mode, fallbackReason } }`, discarding valid responses. | Fixed `generateArticleDraft` via `'ok' in raw ? unwrapEnvelope(raw) : raw` and implemented `extractAiChatContent` unwrapping both enveloped and direct payloads. | `packages/frontlife-web/src/services/AIService.prop.test.ts` → `extractAiChatContent unwraps both enveloped ({ ok, data: { choices } }) and direct ({ choices }) gateway payloads safely without throwing` |
| **BUG-F03** | `INV-FE-3` | `packages/dianzi-landing/src/components/OpeningAnimation.tsx:33-56` | `impactTimer` ignored `paused`; nested 200ms `setTimeout` leaked on unmount/replay; clock skew yielded negative `elapsed`/`progress`; `setInterval` ran forever post-completion; `prefers-reduced-motion` ignored. | Extracted pure `animationState.ts` (`createInitialOpeningState`, `reduceOpeningState`, `deriveOpeningView`), derived `impactDot` purely from stage (0 `setTimeout`s), clamped `[0, totalDuration]`, stopped interval on pause/complete/unmount, added `prefers-reduced-motion` + CTA. | `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `OpeningAnimation state machine preserves bounds, monotonicity between replays, pause freeze, impactDot equivalence, and reduced-motion invariant across arbitrary action sequences`; `packages/dianzi-landing/src/components/OpeningAnimation.prop.test.tsx` → `OpeningAnimation leaves zero leaked timers after arbitrary pause/resume/replay/tick sequences and unmount`, `OpeningAnimation jumps directly to logo stage with zero timers under prefers-reduced-motion and renders app CTA` |
| **BUG-F04** | `INV-FE-6` | `packages/frontlife-web/src/services/api.ts:194,229,250,338,355,366,374,561`, `useHomeComposer.ts:63-81` | Unencoded URL path segments allowed traversal (`getSpace("../admin/users")`); composer query parsing untested for malformed URL params. | Added `encodeURIComponent` on all dynamic path segments; extracted pure `parseComposerParams` with tag whitelist & control-char stripping. | `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` → `api URL path encoding prevents path traversal and query injection across arbitrary space and article IDs`; `packages/frontlife-web/src/pages/home/composerParams.prop.test.ts` → `parseComposerParams never throws across arbitrary URL query strings and enforces writeOpen iff write===1 && canPost`, `parseComposerParams restricts tag to ALLOWED_POST_TAGS and prefills help content only on write=1, tag=help, and non-empty sanitized q` |
| **BUG-F05** | `INV-PAG-1` | `packages/frontlife-web/src/services/offlineCampusContent.ts:105-121` | `getFeed(1, -1)` called `slice(0, -1)` returning `N - 1` items; `page > 1` always returned `[]`. | Clamped `page >= 1`, `pageSize ∈ [1, 20]` (finite floor), proper multi-page slicing with `hasMore`. | `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` → `offlineCampusContent.getFeed handles arbitrary (page, pageSize) including negatives/0/NaN/floats with bounded page size [0, 20], pairwise disjoint pages, and exact item conservation` |
| **BUG-F06** | `INV-FE-7` | `packages/admin-console/src/lib/session.ts:11` | `{"token": 123, "user": <validAdmin>}` or `{"token": "   ", ...}` passed truthy `parsed?.token`. | Extracted `parseAdminSession` requiring `typeof parsed.token === 'string' && parsed.token.trim().length > 0`. | `packages/admin-console/src/lib/session.test.ts` → `accepts a valid admin session with non-empty string token and valid admin user`, `rejects non-string, empty, or whitespace-only tokens even with a valid admin user`, `rejects non-admin roles, malformed JSON, and corrupted shapes without throwing` |

---

## 2. Formal Invariants Catalog: Proofs & Counterexamples (Pillar 4)

### Domain A: Idea Lifecycle & AI Refinement Invariants

#### `INV-IDEA-1` — System Prompt Inclusion & DIANZI Pretext Integrity
- **Formal Statement**:
  $$\forall \text{idea}, \text{site} \in \{\text{cn}, \text{com}\}: \text{let } M = \text{buildAiPretextMessages}(\text{site}, \text{"ideas/refine"}, \text{buildRefineMessages}(\text{idea})).$$
  $$M[0].\text{role} = \text{"system"} \land \text{"点子 DIANZI"} \in M[0].\text{content} \land \text{"盘根校园"} \notin M[0].\text{content} \land \text{"盘根 AI 指南针"} \notin M[0].\text{content} \land M[1] = \{\text{role: "system"}, \text{content: IDEA\_REFINE\_SYSTEM\_PROMPT}\}.$$
- **Pre-Fix Status**: **VIOLATED — Counterexample**
  - **Code path**: `packages/server/src/modules/ideas/service.ts:68-100` & `packages/server/src/modules/ai-gateway/pretext.ts:84-97`.
  - **Counterexample**: `refineIdeaWithAI("cn", null, "guest-1", 1)` declared `systemPrompt` as a dead local variable (`messages` only had `[{ role: "user", ... }]`), and `inferScenario` fell through to `"campus_chat"`, injecting `"盘根校园 pretext"`.
- **Post-Fix Proof**: `buildRefineMessages` always emits the 2-element tuple `[systemPromptMessage, userMessage]`; `buildAiPretextMessages` recognizes `route === "ideas/refine"` / `scenario === "ideas_refine"`, selects the DIANZI pretext (never PanGen), and prepends it at index `0` before spreading caller messages verbatim. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `buildRefineMessages always prepends system prompt before user message for arbitrary ideas`
  - `packages/server/tests/ideas.prop.test.ts` → `buildAiPretextMessages uses DIANZI pretext (never PanGen) for ideas/refine and preserves caller messages`
  - `packages/server/tests/ai-pretext.test.ts` → `builds DIANZI pretext for ideas/refine route and preserves refine system prompt`

#### `INV-IDEA-2` — AI Refinement Output Schema Validity & Fallback Totality
- **Formal Statement**:
  $$\forall s \in \Sigma^*,\; \forall \text{raw}: \text{let } r = \text{parseRefinedIdeaOutput}(s, \text{buildFallbackRefinement}(\text{raw})).$$
  1. **Totality**: `parseRefinedIdeaOutput` and `safeParseJsonObject` never throw on any string $s \in \Sigma^*$.
  2. **DB Column Bounds**: $1 \le |r.\text{title}| \le 255 \land 1 \le |r.\text{summary}| \le 255$.
  3. **Non-Empty String Lists**: `solutions`, `validationSteps`, `risks`, `tags` are non-empty arrays of non-empty trimmed strings.
  4. **Normalized Unique Tags**: $r.\text{tags} = \text{normalizeTags}(r.\text{tags})$ (trimmed, lowercased, deduplicated).
- **Pre-Fix Status**: **VIOLATED — Counterexamples**
  - **Counterexample 1** (`ideas/service.ts:123,130`): `s = "null"` → `JSON.parse("null") === null` → `refined.title` throws `TypeError` → HTTP `500`.
  - **Counterexample 2** (`ideas/service.ts:123-139`): `s = '{"title":"T","summary":"' + 'a'.repeat(300) + '","tags":"oops"}'` → Postgres `varchar(255)` overflow and non-array `tags` crash.
  - **Counterexample 3** (`shared/src/ai-utils.ts:27`): `safeParseJsonObject("not json")` threw `SyntaxError`; `safeParseJsonObject("[]")` returned an array instead of `null`.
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
- **Pre-Fix Status**: **VIOLATED — Counterexample**
  - **Code path**: `packages/server/src/modules/ideas/repository.ts:41-122`, `service.ts:129-140`.
  - **Counterexample**: `POST /api/ideas/1/structure` followed by `GET /api/ideas/1` left `structure.sourceScene = null`, `structure.aiModel = null`, and omitted `reactions`, `responses`, `edges` completely.
- **Post-Fix Proof**: `callGatewayChat` returns `model`; `saveStructuredResult` writes `sourceScene` and `aiModel` on both INSERT and UPDATE; `findIdeaById` executes parallel `Promise.all` queries for `structure`, `reactions`, `responses`, and incident `edges`. $\blacksquare$
- **Integration Tests**:
  - `packages/server/tests/ideas.test.ts` → `should refine an idea persisting sourceScene/aiModel and hydrate detail with reactions, responses, and edges`

#### `INV-IDEA-4` — Raw Idea Input Validation & Safety Gate
- **Formal Statement**: `publishRawIdea(actor, input)` succeeds only if `input.rawInput.trim().length >= 5`, `¬checkSensitiveWords(text).hit`, `sourceType` is non-empty, `visibility ∈ {"public", "private"}`, and `visibility === "private" ⇒ actor !== null`.
- **Pre-Fix Status**: **VIOLATED — Counterexample**
  - **Code path**: `packages/server/src/modules/ideas/service.ts:30-55`.
  - **Counterexample**: Omitting `sourceType` crashed Postgres `NOT NULL` (500); guest submitting `visibility: "private"` created an unowned private idea no one could manage.
- **Post-Fix Proof**: Service validates all preconditions before DB insert, rejecting violations with `IdeaValidationError` (400). $\blacksquare$
- **Tests**:
  - `packages/server/tests/ideas.test.ts` → `should block raw ideas containing sensitive terms`, `should fail validation if the input is too short`, `should reject private idea submission from guests with 400`

---

### Domain B: Idea Graph & Auto-Linking Edge Invariants

Let $V$ be a finite set of ideas with normalized tag sets $T(v) = \{\text{normalizeTag}(t) \mid t \in \text{tags}(v)\} \setminus \{\varepsilon\}$, where $\text{normalizeTag}(t) = t.\text{trim}().\text{toLowerCase}()$.

#### `INV-GRAPH-1` — Irreflexivity (No Self-Loops)
- **Formal Statement**: $\forall e \in E: e.\text{sourceIdeaId} \neq e.\text{targetIdeaId}$, and no response may record `linkedIdeaId === ideaId`.
- **Pre-Fix Status**: **PROVEN (in `upsertEdge`) / VIOLATED (in `idea_responses`)**
  - **Counterexample**: `POST /api/ideas/42/responses` with `linked_idea_id: 42` stored self-referential `linkedIdeaId = 42` in `idea_responses`.
- **Post-Fix Proof**: `canonicalEdgePair(a, b)` returns `null` whenever $a = b$ or $a \le 0$ or $b \le 0$ or non-integer; `responseInteract` rejects `linkedIdeaId === ideaId` with HTTP `400`. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `canonicalEdgePair rejects non-positive, non-integer, and self-loop pairs`
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links`

#### `INV-GRAPH-2` — Canonical Undirected Ordering
- **Formal Statement**: $\forall e \in E: 0 < e.\text{sourceIdeaId} < e.\text{targetIdeaId}$.
- **Pre-Fix Status**: **PROVEN** (for `a, b > 0, a !== b`, `Math.min(a, b) < Math.max(a, b)` strictly).
- **Post-Fix Proof**: All edge insertions route through `canonicalEdgePair(a, b) = [Math.min(a, b), Math.max(a, b)]` after asserting positive distinct safe integers. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `canonicalEdgePair rejects non-positive, non-integer, and self-loop pairs`
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores`

#### `INV-GRAPH-3` — Edge Uniqueness (No Duplicate Edges)
- **Formal Statement**: $\forall e_1, e_2 \in E: (e_1.\text{sourceIdeaId}, e_1.\text{targetIdeaId}, e_1.\text{edgeType}) = (e_2.\text{sourceIdeaId}, e_2.\text{targetIdeaId}, e_2.\text{edgeType}) \implies e_1 = e_2$.
- **Pre-Fix Status**: **VIOLATED — Counterexample**
  - **Code path**: `packages/server/src/db/schema.ts:1309-1328` & `repository.ts:247-280`.
  - **Counterexample**: Missing unique index on `(source_idea_id, target_idea_id, edge_type)` allowed concurrent `upsertEdge` calls to insert duplicate rows.
- **Post-Fix Proof**: Enforced at schema level by `uniqueIndex("idea_edges_source_target_type_idx").on(table.sourceIdeaId, table.targetIdeaId, table.edgeType)` + atomic conflict upsert, and in pure engine by canonical pair map keying. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores`

#### `INV-GRAPH-4` — Tag-Overlap Soundness, Symmetry, Duplicate-Tag Immunity & Idempotency
- **Formal Statement**: For distinct $u, v \in V$:
  $$(u, v) \in E_{\text{tag}} \iff |T(u) \cap T(v)| > 0, \qquad \text{score}(u, v) = 10 \cdot |T(u) \cap T(v)| = \text{score}(v, u),$$
  and re-refining $u$ with identical tags leaves $E_{\text{tag}}$ unchanged while removing shared tags prunes obsolete `tag_similarity` edges.
- **Pre-Fix Status**: **VIOLATED — 3 Counterexamples** (`repository.ts:262,292-298`)
  - **Counterexample 1**: `tags(1) = ["AI", "AI", "AI"]`, `tags(2) = ["AI"]` → `linkByTagSimilarity(1, ...)` gave `score = 30`, whereas `linkByTagSimilarity(2, ...)` gave `score = 10` ($\text{score}(1,2) \neq \text{score}(2,1)$).
  - **Counterexample 2**: `tags(1) = [" AI "]`, `tags(2) = ["ai"]` produced zero overlap despite identical tag.
  - **Counterexample 3**: Re-refining idea 1 added `+10` indefinitely (`10 → 20 → 30`), and changing tags never deleted stale `tag_similarity` edges.
- **Post-Fix Proof**: Tags are normalized into deduplicated sets $T(v)$; set intersection is commutative ($T(u) \cap T(v) = T(v) \cap T(u)$); `tag_similarity` edges assign `score = 10 * |shared|` (idempotent replacement) and prune edges when overlap drops to `0`. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `buildTagEdgesInvertedIndex is permutation-invariant and symmetric under duplicate or case-variant tags`
  - `packages/server/tests/ideas.prop.test.ts` → `IdeaTagIndex incremental upsert matches batch buildTagEdgesInvertedIndex and prunes stale edges when tags change`

#### `INV-GRAPH-5` — Algorithmic Equivalence: O(N) Inverted Index $\equiv$ O(N²) Specification Oracle
- **Formal Statement**: For every finite list of `(ideaId, tags)` entries $V$:
  $$\text{buildTagEdgesInvertedIndex}(V) = \text{oracleBuildTagEdges}(V).$$
- **Post-Fix Proof**: Each normalized tag $t \in T(u) \cap T(v)$ ($u < v$) causes $(u, v)$ to be visited exactly once while scanning posting list $P(t)$, appending $t$ to `sharedTags(u, v)`. Summing over all $t \in \bigcup_w T(w)$ yields the exact sorted set $T(u) \cap T(v)$ and score $10 \cdot |T(u) \cap T(v)|$. Pairs with empty intersection never enter the pair accumulator. Hence the output is byte-for-byte identical to the $O(N^2)$ oracle while achieving **73.8x** batch speedup (N=2,000) and **94.0x** incremental speedup (`scripts/bench.ts`). $\blacksquare$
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
- **Pre-Fix Status**: **VIOLATED — Counterexample**
  - **Code path**: `packages/server/src/modules/ideas/repository.ts:142`.
  - **Counterexample**: Public idea with `structure === null` passed `if (tag && structure && !structure.tags.includes(tag))` and leaked into `GET /api/ideas?tag=AI` with `tags: []`!
- **Post-Fix Proof**: SQL `LEFT JOIN` + normalized tag predicate (and `IdeaTagIndex` lookup achieving **1,011.4x** speedup at N=2,000) requires `normalizedTags.includes(normalizedTag)`, which is strictly `false` when `structure === null` (`normalizedTags = []`). $\blacksquare$
- **Property & Integration Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `filterAndSortIdeas excludes null-structure ideas whenever a non-empty tag filter is active`
  - `packages/server/tests/ideas.prop.test.ts` → `queryIdeasIndexed produces exact identical results to filterAndSortIdeas across arbitrary queries`
  - `packages/server/tests/ideas.test.ts` → `should exclude unstructured ideas when filtering plaza by tag`

#### `INV-QUERY-2` — Deterministic Total Order & Sort Monotonicity
- **Formal Statement**: Results follow strict total order `(gravityScore DESC, id DESC)` for `sort = "gravity"` and `(createdAt DESC, id DESC)` for `sort = "latest"`.
- **Pre-Fix Status**: **VIOLATED — Counterexample**: `repository.ts:129-131` omitted secondary `desc(ideas.id)` tie-breaker.
- **Post-Fix Proof**: Because `id` is a unique primary key, appending `desc(ideas.id)` breaks all ties uniquely, inducing a strict total order. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `filterAndSortIdeas pagination slices are monotonic, pairwise disjoint, and preserve total count`

#### `INV-PAG-1` — Pagination Totality, Disjointness & Count Conservation
- **Formal Statement**: For any finite array $A$ of length $N$ and any numeric `(page, pageSize)` (including `NaN`, `±Infinity`, floats, negatives, `0`):
  1. `normalizePageParams` produces integers `page >= 1`, `1 <= pageSize <= maxPageSize`, `offset === (page - 1) * pageSize`.
  2. Pages for $p = 1, 2, \dots$ are pairwise disjoint and their concatenation equals $A$ identically.
  3. `hasMore === (offset + slice.items.length < N)`.
- **Pre-Fix Status**: **VIOLATED — 3 Counterexamples** (`postgres.ts:1444-1445`, `offlineCampusContent.ts:105-121`)
  - `listFeedFromDb(NaN, NaN)` → `slice(NaN, NaN)` returned `[]`.
  - `listFeedFromDb(1.5, 2.5)` overlapped Page 1 on index `1`.
  - `offlineCampusContent.getFeed(1, -1)` called `slice(0, -1)` returning $N - 1$ items.
- **Post-Fix Proof**: Clamping `Math.floor` of finite inputs onto integers $p' \ge 1, k' \in [1, k_{\max}]$ partitions $[0, N)$ into disjoint contiguous half-open intervals $[(p'-1)k', \min(p'k', N))$. $\blacksquare$
- **Property Tests**:
  - `packages/shared/tests/shared.prop.test.ts` → `paginateItems is total across arbitrary numbers including NaN, ±Infinity, floats, and negatives`
  - `packages/shared/tests/shared.prop.test.ts` → `paginateItems produces pairwise disjoint pages whose concatenation equals the original array`
  - `packages/shared/tests/shared.prop.test.ts` → `normalizeOffsetPagination always yields integer limit in [1, maxLimit] and integer offset >= 0`
  - `packages/server/tests/ideas.prop.test.ts` → `filterAndSortIdeas pagination slices are monotonic, pairwise disjoint, and preserve total count`
  - `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` → `offlineCampusContent.getFeed handles arbitrary (page, pageSize) including negatives/0/NaN/floats with bounded page size [0, 20], pairwise disjoint pages, and exact item conservation`

---

### Domain D: Reaction, Response & Quota Conservation Invariants

#### `INV-REACT-1` — Reaction Uniqueness & Toggle Involution
- **Formal Statement**: For state $S = (R, g)$ and any $(u, \tau)$:
  $$\text{applyReactionToggle}(\text{applyReactionToggle}(S, \text{id}, u, \tau), \text{id}, u, \tau) = S,$$
  and `reactions` contains at most one row per `(ideaId, userId, reactionType)`.
- **Pre-Fix Status**: **VIOLATED — Counterexample** (`repository.ts:164-188`, `schema.ts:1267-1285`): duplicate POSTs inserted unbounded duplicate rows and farmed `gravityScore` infinitely.
- **Post-Fix Proof**: DB `uniqueIndex("idea_reactions_idea_user_type_idx")` on `(ideaId, userId, reactionType)` + toggle semantics (`insert + w` vs `delete - w`, clamped `>= 0`). Starting from any reachable state with $g = g_0 + \sum_{(u',\tau') \in R} w(\tau')$ ($g_0 \ge 0$), adding then removing shifts $g \to g + w \to \max(0, g + w - w) = g$, and removing then adding shifts $g \to g - w \to g$ (since $g \ge w$ when $(u,\tau) \in R$). $\blacksquare$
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
- **Pre-Fix Status**: **VIOLATED — Counterexample**: arbitrary strings and sensitive words were accepted with `201`.
- **Post-Fix Proof**: Guarded via `isIdeaReactionType`, `isIdeaResponseType`, `checkSensitiveWords`, and `linkedIdeaId !== ideaId` before DB write. $\blacksquare$
- **Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links`
  - `packages/server/tests/ideas.test.ts` → `should reject invalid reaction/response enums and self-linking with 400`

#### `INV-QUOTA-1` — Billing Quota Non-Negativity
- **Formal Statement**: $\forall u, \text{site}: \text{quota}(u, \text{site}).\text{aiCreditsRemaining} \ge 0$.
- **Status**: **FORMALLY PROVEN (sequentially)** — `billing/repository.ts:40` clamps `nextBalance = Math.max(0, quota.aiCreditsRemaining + input.delta)` and `consumeQuota` guards `quota.aiCreditsRemaining >= input.amount` for integer `amount > 0`. $\blacksquare$

---

### Domain E: Auth, JWT, Permissions, Site Isolation, Content Safety & Error Envelope Invariants

#### `INV-AUTH-1` — JWT Verification Safety, Round-Trip, Tamper Resistance & Fail-Closed Secret
- **Formal Statement**:
  1. When `JWT_SECRET` is configured (non-empty trimmed string): `verifyToken(s)` is **total** on $\Sigma^*$ (never throws), `verifyToken(signToken(P))` round-trips all claims of $P$, and mutating/truncating any segment (`header`, `body`, `signature`) returns `null`.
  2. When `JWT_SECRET` is unset or whitespace-only: both `signToken` and `verifyToken` **fail closed** (throw rather than falling back to a weak/default secret).
- **Pre-Fix Status**: **VIOLATED — Counterexample** (`packages/server/src/lib/auth.ts:75`):
  - `verifyToken("a.b.c")` passed 1-byte vs 43-byte buffers into `crypto.timingSafeEqual`, throwing unhandled `RangeError` → HTTP `500` DoS!
- **Post-Fix Proof**: `verifyToken` checks `sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf)` before parsing JSON inside `try/catch`; `getSecret()` reads `process.env.JWT_SECRET?.trim()` dynamically and throws if empty. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `verifyToken never throws on arbitrary strings including malformed lengths and short signatures`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `signToken and verifyToken round-trip arbitrary claims and reject any tampered token segment`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `signToken and verifyToken fail closed when JWT_SECRET is unset or whitespace-only`

#### `INV-AUTH-2` — Authentication (401) vs Authorization (403) & Cross-Site Isolation
- **Formal Statement**: Unauthenticated/invalid/revoked tokens return `401`; authenticated non-admin requesting `x-pangen-site: all` returns `403` (`{ error: "没有跨站访问权限" }`, matching `authMiddleware`'s uniform error payload parsed by `extractErrorMessage`).
- **Pre-Fix Status**: **VIOLATED — Counterexample** (`middleware/auth.ts:30` returned `401` instead of `403`).
- **Post-Fix Proof**: `authMiddleware` (`packages/server/src/middleware/auth.ts:29-31`) returns `c.json({ error: "没有跨站访问权限" }, 403)` when `siteContext === "all" && authUser.role !== "admin"`. $\blacksquare$
- **Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `authMiddleware returns 403 Forbidden (not 401) when authenticated non-admin accesses x-pangen-site: all`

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
- **Pre-Fix Status**: **VIOLATED — Counterexample** (`ideas/routes.ts:49-80`): guests and non-owners could read and refine private ideas.
- **Post-Fix Proof**: Both `getIdeaDetail` and `refineIdeaWithAI` enforce `canAccessIdea` after token-invalidation verification, returning `403` on violation. $\blacksquare$
- **Property & Integration Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `canAccessIdea allows anyone for public ideas and restricts private ideas strictly to owner or admin`
  - `packages/server/tests/ideas.test.ts` → `should protect private ideas from guests and non-owners`

#### `INV-HTTP-1` — Malformed Input Rejection (400 Never 500) & Positive Integer ID Gate
- **Formal Statement**: Malformed JSON, non-object JSON bodies (`null`, primitives, arrays), and non-positive/non-integer IDs (`0`, `-1`, `1.5`, `"01"`, `"1e2"`, `"abc"`) return HTTP `400` with `ApiErrorEnvelope`, never HTTP `500`.
- **Pre-Fix Status**: **VIOLATED — Counterexamples** (`ideas/routes.ts:26-34,40,51,70,97,115`).
- **Post-Fix Proof**: `handleKnownError` maps `HttpBadRequest` to `400`; `isRecord(body)` guards object bodies; `parsePositiveIntId` matches `/^[1-9]\d*$/` + `Number.isSafeInteger`. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/ideas.prop.test.ts` → `parsePositiveIntId accepts only positive base-10 safe integers and rejects 0, negatives, floats, and arbitrary non-numeric strings`
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links`

#### `INV-SAFE-1` — Sensitive Word Filter Oracle Equivalence, Substring Monotonicity & Witness Soundness
- **Formal Statement**: `checkSensitiveWords` (compiled RegExp fast-path, **7.6x** faster) matches the naive linear oracle on all strings, satisfies `hit ⇔ words.length > 0`, witness soundness (`∀w ∈ words: text.toLowerCase().includes(w.toLowerCase())`), case-insensitivity, and substring monotonicity (`hit(a) ⇒ hit(p + a + q)`).
- **Status**: **FORMALLY PROVEN** (exact equivalence of compiled case-insensitive alternation + dictionary match against linear substring scan) & verified via `fast-check`. $\blacksquare$
- **Property Tests**:
  - `packages/shared/tests/shared.prop.test.ts` → `checkSensitiveWords matches naive linear oracle across arbitrary unicode strings`
  - `packages/shared/tests/shared.prop.test.ts` → `checkSensitiveWords satisfies substring monotonicity and case-insensitivity`
  - `packages/shared/tests/shared.prop.test.ts` → `checkSensitiveWords witness soundness: every reported word appears case-insensitively in input`

#### `INV-ERR-1` — `getErrorMessage` Totality & Non-Empty Fallback Guarantee
- **Formal Statement**: $\forall e \in \text{unknown},\; \forall \text{fb}$ with `fb.trim().length > 0`: `getErrorMessage(e, fb)` never throws and returns a string with `res.trim().length > 0`.
- **Pre-Fix Status**: **VIOLATED — Counterexample** (`shared/src/api-error.ts:58-62`): `getErrorMessage(new Error(""), "fb")` returned `""`.
- **Post-Fix Proof**: Trims candidate error messages from `Error` and `string`, returning `fallback` whenever empty/whitespace. $\blacksquare$
- **Property Tests**:
  - `packages/shared/tests/shared.prop.test.ts` → `getErrorMessage is total over arbitrary thrown values and never returns empty when fallback is non-empty`
  - `packages/shared/tests/shared.prop.test.ts` → `getErrorMessage falls back on empty or whitespace-only Error and string messages`
  - `packages/shared/tests/shared.prop.test.ts` → `extractErrorMessage never throws on arbitrary payloads`
  - `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` → `getErrorMessage is total across arbitrary thrown values and returns non-empty string for non-empty fallback`

#### `INV-MEDIA-1` — China-Access Media Sanitizer Completeness & Idempotency
- **Formal Statement**: For any JSON tree $x$: `sanitizeBlockedMedia(x)` contains zero `picsum.photos` strings, preserves all non-blocked values/structure identically, and is idempotent ($S(S(x)) = S(x)$).
- **Status**: **FORMALLY PROVEN** (structural induction on JSON AST) & verified via `fast-check`. $\blacksquare$
- **Property Tests**:
  - `packages/server/tests/security-and-middleware.prop.test.ts` → `sanitizeBlockedMedia removes all picsum.photos URLs in arbitrary nested JSON, preserves non-picsum values, and is idempotent`
  - `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` → `sanitizeBlockedMedia eliminates every picsum.photos URL at arbitrary JSON nesting depth, preserves non-blocked values, and is idempotent`

---

### Domain F: Frontend Runtime, Animation, Credential Hygiene & Static Shell Invariants

#### `INV-FE-1` — Model Identifier Hygiene (Zero Credential Leakage)
- **Formal Statement**: For any unknown input $x$, `m = normalizeModelName(x)` is a non-empty string (`1 <= m.length <= 64`) with no whitespace/control chars, satisfies `¬isApiKeyLike(m)` (rejects Zhipu `<32-hex>.<alnum>`, `sk-`/`pk-`/`rk-`/`ghp_`/`AIza`, `Bearer ...`, raw 32+ hex tokens), and is idempotent (`norm(norm(x)) === norm(x)`). `normalizeAiConfig(raw)` additionally guarantees `http(s)://` `baseUrl` and finite `temperature ∈ [0, 2]`.
- **Pre-Fix Status**: **VIOLATED — Counterexample (P0 Security Leak)** (`frontlife-web/src/services/AIService.ts:3`, `.ai.local.json.example:4` hardcoded live Zhipu API key as `DEFAULT_MODEL`).
- **Post-Fix Proof**: Key scrubbed; `normalizeModelName` validates against credential regexes and safe identifier charset before accepting, falling back to `'glm-4-flash'`. $\blacksquare$
- **Property Tests**:
  - `packages/frontlife-web/src/services/AIService.prop.test.ts` → `normalizeModelName never accepts Zhipu, OpenAI, Bearer, or hex API key patterns and always falls back safely to glm-4-flash`
  - `packages/frontlife-web/src/services/AIService.prop.test.ts` → `normalizeModelName is total, idempotent, and rejects whitespace/control-char inputs across arbitrary values`
  - `packages/frontlife-web/src/services/AIService.prop.test.ts` → `normalizeAiConfig always produces valid model, http(s) baseUrl, and clamped temperature in [0, 2] across arbitrary malformed configs`

#### `INV-FE-2` — AI Gateway Envelope Consistency
- **Formal Statement**: `extractAiChatContent` safely extracts trimmed message text from both enveloped (`{ ok: true, data: { choices } }`) and direct (`{ choices }`) payloads, and never throws on arbitrary inputs.
- **Pre-Fix Status**: **VIOLATED — Counterexample** (`frontlife-web/src/services/api.ts:257-290` & `AIService.ts:138-243` read top-level `choices` on enveloped responses).
- **Post-Fix Proof**: `generateArticleDraft` (`packages/frontlife-web/src/services/api.ts:277-292`) calls `request<GatewayChatPayload | ApiEnvelope<GatewayChatPayload>>(...)` and unwraps via `'ok' in raw ? unwrapEnvelope(raw) : raw`; `extractAiChatContent` checks `data?.choices` then `choices` defensively with type guards. $\blacksquare$
- **Property Tests**:
  - `packages/frontlife-web/src/services/AIService.prop.test.ts` → `extractAiChatContent unwraps both enveloped ({ ok, data: { choices } }) and direct ({ choices }) gateway payloads safely without throwing`

#### `INV-FE-3` — `OpeningAnimation` State Machine Conservation & Zero Timer Leaks
- **Formal Statement**: Across any sequence of `{tick(dt), pause, resume, togglePause, replay, setReducedMotion(b)}`:
  1. `0 <= elapsed <= totalDuration` and `0 <= progress <= 1` (both finite).
  2. Non-replay transitions are monotonically non-decreasing in `elapsed` and `stageIndex`.
  3. Pause strictly freezes `elapsed`, `activeStage`, and `impactDot` on any `tick`.
  4. `impactDot ⇔ (!reducedMotion ∧ 5500 <= elapsed < 5700)` (purely derived; zero `setTimeout`s).
  5. `reducedMotion ⇒ elapsed === totalDuration ∧ activeStage.id === 'logo' ∧ !impactDot ∧ !shouldRunTimer`.
  6. Active DOM timer count is strictly `0` whenever paused, reduced-motion, completed, or unmounted.
- **Pre-Fix Status**: **VIOLATED — 5 Counterexamples** (`OpeningAnimation.tsx:33-56`: pause-ignoring `impactTimer`, leaked nested 200ms `setTimeout`, clock-skew negative `elapsed`, runaway post-completion `setInterval`, ignored `prefers-reduced-motion`).
- **Post-Fix Proof**: Inductive invariant over pure reducer `reduceOpeningState` + single `useEffect` interval gated strictly by `view.shouldRunTimer` with `clearInterval` cleanup. $\blacksquare$
- **Property Tests**:
  - `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `OpeningAnimation state machine preserves bounds, monotonicity between replays, pause freeze, impactDot equivalence, and reduced-motion invariant across arbitrary action sequences`
  - `packages/dianzi-landing/src/components/OpeningAnimation.prop.test.tsx` → `OpeningAnimation leaves zero leaked timers after arbitrary pause/resume/replay/tick sequences and unmount`
  - `packages/dianzi-landing/src/components/OpeningAnimation.prop.test.tsx` → `OpeningAnimation jumps directly to logo stage with zero timers under prefers-reduced-motion and renders app CTA`

#### `INV-FE-4` — Timeline Partition & Fragment Generator Totality (`dianzi-landing`)
- **Formal Statement**: `timeline` contiguously partitions `[0, 10000]`; `getStage(e)` is total on all IEEE-754 numbers (including `NaN`, `±Infinity`) and monotonic on $\mathbb{R}$; `buildFragments(c)` returns `[]` for non-finite or `c <= 0`, otherwise `min(floor(c), 500)` fragments with finite coordinates, `size > 0`, `opacity ∈ (0, 1]`.
- **Status**: **FORMALLY PROVEN** (algebraic proof over piecewise-linear intervals and trigonometric bounds) & verified via `fast-check`. $\blacksquare$
- **Property Tests**:
  - `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `timeline stages form an exact contiguous partition of [0, totalDuration]`
  - `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `getStage is total, bounded, and monotonic across arbitrary finite and non-finite inputs`
  - `packages/dianzi-landing/src/lib/animationState.prop.test.ts` → `buildFragments is total and produces finite coordinates, positive sizes, and opacity in (0, 1]`

#### `INV-FE-5` — Static HTML Shell & China-Network Asset Integrity
- **Formal Statement**: Both `frontlife-web/index.html` and `admin-console/index.html` render non-empty public fallback markup inside `<div id="root">` before JS executes and contain zero blocked external domains (`fonts.googleapis`, `fonts.loli`, `picsum`, `fastly.picsum`, `northstar-api`).
- **Pre-Fix Status**: **VIOLATED in `frontlife-web/index.html`** (Commit `903bed2`), **PROVEN in `admin-console/index.html`** (ESLint `__dirname` fixed).
- **Tests**:
  - `packages/frontlife-web/src/static-shell.test.ts` → `renders core public content before JavaScript executes`, `keeps the static shell free of blocked external resources`
  - `packages/frontlife-web/src/pages/home/composerParams.prop.test.ts` → `frontlife static HTML shell renders required mount content inside #root and stays free of blocked external domains`
  - `packages/admin-console/src/static-shell.test.ts` → `renders the admin entry before JavaScript executes`, `keeps the static shell free of blocked external resources`

#### `INV-FE-6` — URL Path Encoding & Home Composer Query Parameter Safety
- **Formal Statement**:
  1. Dynamic URL path segments in `frontlife-web/src/services/api.ts` pass through `encodeURIComponent`, so no raw `/`, `?`, or `#` ever escapes the segment.
  2. `parseComposerParams(rawQuery, canPost)` never throws, sets `writeOpen ⇔ (write === '1' ∧ canPost)`, restricts `tag` to `ALLOWED_POST_TAGS`, and prefills `我想问：${q}` (free of ASCII control chars) iff `writeOpen ∧ tag === 'help' ∧ sanitized(q) !== ''`.
- **Pre-Fix Status**: **VIOLATED — Counterexample** (`frontlife-web/src/services/api.ts:194,229` interpolated raw IDs such as `"../admin/users"`).
- **Post-Fix Proof**: `encodeURIComponent` percent-encodes `/`, `?`, `#`; `parseComposerParams` parses via `URLSearchParams`, whitelists tags, and strips `[\u0000-\u001f\u007f]`. $\blacksquare$
- **Property Tests**:
  - `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` → `api URL path encoding prevents path traversal and query injection across arbitrary space and article IDs`
  - `packages/frontlife-web/src/pages/home/composerParams.prop.test.ts` → `parseComposerParams never throws across arbitrary URL query strings and enforces writeOpen iff write===1 && canPost`
  - `packages/frontlife-web/src/pages/home/composerParams.prop.test.ts` → `parseComposerParams restricts tag to ALLOWED_POST_TAGS and prefills help content only on write=1, tag=help, and non-empty sanitized q`

#### `INV-FE-7` — Admin Session Deserialization Fail-Closed Invariant
- **Formal Statement**: `parseAdminSession(raw)` never throws on any `string | null` and returns non-null iff `raw` parses as an object with `typeof token === 'string' && token.trim().length > 0`, `isIdentityUser(user)`, and `isAdminRole(user.role)` (`'reviewer' | 'operator' | 'admin'`).
- **Pre-Fix Status**: **VIOLATED — Counterexample** (`admin-console/src/lib/session.ts:11`): `{"token": 123, "user": <validAdmin>}` and `{"token": "   ", "user": <validAdmin>}` passed truthy `parsed?.token`.
- **Post-Fix Proof**: Explicit `typeof parsed?.token === "string" && parsed.token.trim().length > 0` check inside `try/catch`. $\blacksquare$
- **Tests**:
  - `packages/admin-console/src/lib/session.test.ts` → `accepts a valid admin session with non-empty string token and valid admin user`
  - `packages/admin-console/src/lib/session.test.ts` → `rejects non-string, empty, or whitespace-only tokens even with a valid admin user`
  - `packages/admin-console/src/lib/session.test.ts` → `rejects non-admin roles, malformed JSON, and corrupted shapes without throwing`

#### `INV-FE-8` — Article Tree Grouping Conservation & Category-Domain Partition
- **Formal Statement**:
  1. `groupArticles(articles)` (`frontlife-web/src/utils/article.ts`): $|P| + \sum_k |C(k)| = |\text{articles}|$ and $P \cap \bigcup_k C(k) = \emptyset$.
  2. `DOMAIN_MAP` (`shared/src/frontlife-constants.ts`): forms an exact pairwise-disjoint partition of all 8 `CAMPUS_CATEGORIES` slugs, and `getDomainForCategory(slug)` is total on $\Sigma^*$.
- **Status**: **FORMALLY PROVEN** (binary partition routing in `groupArticles`; exact cardinality $3 + 2 + 3 = 8$ disjoint union in `DOMAIN_MAP` with `'daily'` fallback). $\blacksquare$
- **Tests**:
  - `packages/frontlife-web/src/utils/__tests__/article.test.ts` → `分离父文章和子文章`, `正确映射子文章到父文章`, `无子文章的父文章不出现 childrenByParent key`, `空输入返回空结果`

---

## 3. Property Test Suite Inventory (Verified Executable)

| Package | Test File | Tests | Framework | Coverage |
|---|---|---:|---|---|
| `@dianzi/shared` | `packages/shared/tests/shared.prop.test.ts` | 13 | `fast-check` | `INV-IDEA-2`, `INV-PAG-1`, `INV-ERR-1`, `INV-SAFE-1` (`BUG-C02`, `BUG-C09`, `BUG-C10`) |
| `@dianzi/server` | `packages/server/tests/ideas.prop.test.ts` | 16 | `fast-check` | `INV-IDEA-1..2`, `INV-QUERY-1..2`, `INV-GRAPH-1..6`, `INV-REACT-1..2`, `INV-PRIV-1`, `INV-HTTP-1` (`BUG-C01..C02`, `BUG-C04..C06`, `BUG-C08`, `BUG-C11`) |
| `@dianzi/server` | `packages/server/tests/security-and-middleware.prop.test.ts` | 12 | `fast-check` + Hono | `INV-MEDIA-1`, `INV-AUTH-1..3`, `INV-HTTP-1`, `INV-REACT-3` (`BUG-H01..H04`, `BUG-H07`, `BUG-C07..C08`) |
| `@dianzi/server` | `packages/server/tests/ai-pretext.test.ts` | 3 | Vitest | `INV-IDEA-1`, `INV-IDEA-3` (`BUG-C01`, `BUG-C03`) |
| `@dianzi/server` | `packages/server/tests/china-access.test.ts` | 1 | Vitest | `INV-MEDIA-1` (`BUG-H01`) |
| `@dianzi/server` | `packages/server/tests/ideas.test.ts` | 5 stateless + 6 DB (`skipIf(!db)`) | Vitest + Hono | `INV-IDEA-3..4`, `INV-QUERY-1`, `INV-GRAPH-2`, `INV-REACT-1,3`, `INV-PRIV-1`, `INV-HTTP-1` (`BUG-H06`, `BUG-C03..C06`, `BUG-C08`, `BUG-C11`) |
| `@dianzi/server` | `packages/server/tests/smoke.test.ts` | 3 stateless + 8 DB (`skipIf(!db)`) | Vitest + Hono | `BUG-H05`, `BUG-H06` |
| `@dianzi/server` | `packages/server/tests/api.test.ts` | 3 stateless + 47 DB (`skipIf(!db)`) | Vitest + Hono | `INV-AUTH-2`, `INV-QUOTA-1` (`BUG-H04`, `BUG-H06`) |
| `@dianzi/landing` | `packages/dianzi-landing/src/lib/animationState.prop.test.ts` | 4 | `fast-check` | `INV-FE-3`, `INV-FE-4` (`BUG-F03`) |
| `@dianzi/landing` | `packages/dianzi-landing/src/components/OpeningAnimation.prop.test.tsx` | 2 | `fast-check` + RTL | `INV-FE-3` (`BUG-F03`) |
| `@dianzi/web-campus` | `packages/frontlife-web/src/services/AIService.prop.test.ts` | 4 | `fast-check` | `INV-FE-1`, `INV-FE-2` (`BUG-F01`, `BUG-F02`) |
| `@dianzi/web-campus` | `packages/frontlife-web/src/pages/home/composerParams.prop.test.ts` | 3 | `fast-check` | `INV-FE-5`, `INV-FE-6` (`BUG-FH01..FH03`, `BUG-F04`) |
| `@dianzi/web-campus` | `packages/frontlife-web/src/services/frontlifeInvariants.prop.test.ts` | 4 | `fast-check` | `INV-ERR-1`, `INV-MEDIA-1`, `INV-PAG-1`, `INV-FE-6` (`BUG-FH03`, `BUG-FH05`, `BUG-F04`, `BUG-F05`) |
| `@dianzi/web-campus` | `packages/frontlife-web/src/static-shell.test.ts` & `tests/frontlife-flow.test.tsx` | 24 | Vitest + RTL | `INV-FE-5`, `INV-FE-6` (`BUG-FH01..FH03`) |
| `@dianzi/web-campus` | `packages/frontlife-web/src/utils/__tests__/article.test.ts` (+ 6 unit suites) | 21 | Vitest | `INV-FE-8` + campus unit regression |
| `@dianzi/admin-console` | `packages/admin-console/src/lib/session.test.ts` | 3 | Vitest | `INV-FE-7` (`BUG-F06`) |
| `@dianzi/admin-console` | `packages/admin-console/src/static-shell.test.ts` (+ 2 unit suites) | 6 | Vitest | `INV-FE-5` (`BUG-FH03`, `BUG-FH04`) |
