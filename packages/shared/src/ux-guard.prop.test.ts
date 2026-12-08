import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  IME_ENTER_GUARD_WINDOW_MS,
  SCROLL_PIN_COOLDOWN_MS,
  SCROLL_PIN_TOLERANCE_PX,
  UX_PROMPT_NEGATIVE_GUARDRAIL,
  UX_USER_DIRTY_ATTR,
  bindDirtyInputGuard,
  buildGuardedAiPrompt,
  classifyHarnessRisk,
  clearUserDirty,
  containsRawCredentials,
  createEpisodeLogger,
  createImeEnterGuard,
  isUserDirty,
  markUserDirty,
  resolveFieldValue,
  sanitizeCredentials,
  shouldAutoScrollBottom,
  type DirtyInputElementLike,
  type EpisodeOutcome,
  type EpisodeStorageLike,
  type HarnessRiskTier,
} from './index';

const PROBE_RAW_SECRET_RE =
  /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----|\bAKID[A-Za-z0-9]{12,}\b|[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s/@'"]+:[^\s/@'"]+@|(?:password|passwd|secret_key|private_key|密码|口令)\s*[:=]\s*[A-Za-z0-9_!@#$%^&*+=./-]{4,}/i;
const PROBE_PROMPT_NEG_GUARD_RE =
  /(?:请勿|严禁|切勿|禁止|不要|never|do not)[\s\S]{0,60}(?:密码|私钥|密钥|明文|凭据|secret|password|private key)/i;
const EMOJI_RE = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u26FF]/;

const HEX_CHAR = fc.constantFrom(...'0123456789abcdef'.split(''));
const ALNUM_CHAR = fc.constantFrom(
  ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split(''),
);

const zhipuKeyArb = fc
  .tuple(
    fc.array(HEX_CHAR, { minLength: 32, maxLength: 32 }).map((a) => a.join('')),
    fc.array(ALNUM_CHAR, { minLength: 16, maxLength: 24 }).map((a) => a.join('')),
  )
  .map(([a, b]) => `${a}.${b}`);

const rawSecretArb = fc.oneof(
  zhipuKeyArb,
  fc
    .array(ALNUM_CHAR, { minLength: 20, maxLength: 32 })
    .map((a) => `Bearer ${a.join('')}`),
  fc
    .array(ALNUM_CHAR, { minLength: 24, maxLength: 36 })
    .map((a) => `ghp_${a.join('')}`),
  fc
    .array(ALNUM_CHAR, { minLength: 24, maxLength: 36 })
    .map((a) => `sk-proj-${a.join('')}`),
  fc
    .array(ALNUM_CHAR, { minLength: 16, maxLength: 24 })
    .map((a) => `AKID${a.join('')}`),
  fc
    .array(ALNUM_CHAR, { minLength: 16, maxLength: 32 })
    .map((a) => `-----BEGIN RSA PRIVATE KEY-----\n${a.join('')}\n-----END RSA PRIVATE KEY-----`),
  fc
    .array(ALNUM_CHAR, { minLength: 6, maxLength: 18 })
    .map((a) => `password=${a.join('')}`),
  fc
    .array(ALNUM_CHAR, { minLength: 6, maxLength: 18 })
    .map((a) => `密码：${a.join('')}`),
  fc
    .tuple(
      fc.array(ALNUM_CHAR, { minLength: 3, maxLength: 10 }).map((a) => a.join('')),
      fc.array(ALNUM_CHAR, { minLength: 6, maxLength: 14 }).map((a) => a.join('')),
    )
    .map(([u, p]) => `https://${u}:${p}@db.internal.local/app`),
);

function createMockDirtyInput(initialValue = ''): DirtyInputElementLike & {
  dispatchInput: (nextVal: string) => void;
  listenerCount: () => number;
} {
  const attrs = new Map<string, string>();
  const listeners = new Set<() => void>();
  const el = {
    value: initialValue,
    setAttribute(name: string, value: string) {
      attrs.set(name, value);
    },
    getAttribute(name: string) {
      return attrs.get(name) ?? null;
    },
    removeAttribute(name: string) {
      attrs.delete(name);
    },
    addEventListener(type: string, listener: () => void) {
      if (type === 'input') listeners.add(listener);
    },
    removeEventListener(type: string, listener: () => void) {
      if (type === 'input') listeners.delete(listener);
    },
    dispatchInput(nextVal: string) {
      el.value = nextVal;
      for (const fn of listeners) fn();
    },
    listenerCount() {
      return listeners.size;
    },
  };
  return el;
}

function createMemoryStorage(): EpisodeStorageLike {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

describe('@dianzi/shared ux-guard property tests', () => {
  describe('WebKit 500ms IME Enter guard invariants', () => {
    it('always blocks when composing, isComposing=true, or keyCode=229', () => {
      fc.assert(
        fc.property(
          fc.constantFrom('Enter', 'a', 'Process', ' '),
          fc.integer({ min: 0, max: 100_000 }),
          (key, now) => {
            const g1 = createImeEnterGuard();
            expect(g1.shouldBlockEnter({ key, isComposing: true }, now)).toBe(true);
            expect(g1.shouldBlockEnter({ key, keyCode: 229 }, now)).toBe(true);
            expect(g1.shouldBlockEnter({ key, nativeEvent: { isComposing: true } }, now)).toBe(true);
            expect(g1.shouldBlockEnter({ key, nativeEvent: { keyCode: 229 } }, now)).toBe(true);

            g1.onCompositionStart();
            expect(g1.shouldBlockEnter({ key }, now)).toBe(true);
          },
        ),
        { numRuns: 200 },
      );
    });

    it('blocks unmodified Enter strictly within < 500ms of compositionend once, then resets lastCompositionEnd to -1', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 1_000_000 }),
          fc.integer({ min: 0, max: IME_ENTER_GUARD_WINDOW_MS - 1 }),
          fc.integer({ min: 0, max: 100 }),
          (tEnd, deltaWithin, secondDelta) => {
            const guard = createImeEnterGuard();
            guard.onCompositionStart();
            guard.onCompositionEnd(tEnd);

            const blockedFirst = guard.shouldBlockEnter({ key: 'Enter' }, tEnd + deltaWithin);
            expect(blockedFirst).toBe(true);
            expect(guard.getState().lastCompositionEnd).toBe(-1);

            const blockedSecond = guard.shouldBlockEnter(
              { key: 'Enter' },
              tEnd + deltaWithin + secondDelta,
            );
            expect(blockedSecond).toBe(false);
          },
        ),
        { numRuns: 300 },
      );
    });

    it('allows unmodified Enter at >= 500ms after compositionend and never blocks modified Enter', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 1_000_000 }),
          fc.integer({ min: IME_ENTER_GUARD_WINDOW_MS, max: 50_000 }),
          fc.integer({ min: 0, max: IME_ENTER_GUARD_WINDOW_MS - 1 }),
          (tEnd, deltaAfter, deltaInside) => {
            const gAfter = createImeEnterGuard();
            gAfter.onCompositionEnd(tEnd);
            expect(gAfter.shouldBlockEnter({ key: 'Enter' }, tEnd + deltaAfter)).toBe(false);

            const gMod = createImeEnterGuard();
            gMod.onCompositionEnd(tEnd);
            expect(gMod.shouldBlockEnter({ key: 'Enter', shiftKey: true }, tEnd + deltaInside)).toBe(false);
            expect(gMod.shouldBlockEnter({ key: 'Enter', ctrlKey: true }, tEnd + deltaInside)).toBe(false);
            expect(gMod.shouldBlockEnter({ key: 'Enter', metaKey: true }, tEnd + deltaInside)).toBe(false);
            expect(gMod.shouldBlockEnter({ key: 'Enter', altKey: true }, tEnd + deltaInside)).toBe(false);
            expect(gMod.getState().lastCompositionEnd).toBe(tEnd);
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('Anti-Clobber Dirty Value Priority (human > ai > default)', () => {
    it('dirty human value strictly dominates arbitrary incoming and fallback values', () => {
      fc.assert(
        fc.property(
          fc.string(),
          fc.option(fc.string(), { nil: undefined }),
          fc.string(),
          (userValue, incomingValue, fallback) => {
            expect(resolveFieldValue({ userValue, dirty: true, incomingValue, fallback })).toBe(userValue);

            const cleanResult = resolveFieldValue({
              userValue,
              dirty: false,
              incomingValue,
              fallback,
            });
            expect(cleanResult).toBe(incomingValue !== undefined ? incomingValue : fallback);
          },
        ),
        { numRuns: 300 },
      );
    });

    it('DOM dirty markers and bindDirtyInputGuard preserve user edits across background syncs', () => {
      fc.assert(
        fc.property(fc.string(), fc.string(), (humanText, bgText) => {
          const el = createMockDirtyInput('');
          let stateVal = '';
          const unbind = bindDirtyInputGuard(el, (nextVal) => {
            stateVal = nextVal;
          });

          expect(isUserDirty(el)).toBe(false);
          el.dispatchInput(humanText);
          expect(isUserDirty(el)).toBe(true);
          expect(el.getAttribute(UX_USER_DIRTY_ATTR)).toBe('true');
          expect(stateVal).toBe(humanText);

          const synced = resolveFieldValue({
            userValue: stateVal,
            dirty: isUserDirty(el),
            incomingValue: bgText,
            fallback: 'default',
          });
          expect(synced).toBe(humanText);

          clearUserDirty(el);
          expect(isUserDirty(el)).toBe(false);
          markUserDirty(el);
          expect(isUserDirty(el)).toBe(true);

          unbind();
          expect(el.listenerCount()).toBe(0);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('40px + 150ms Scroll Pin invariants', () => {
    it('matches exact <= 40px bottom tolerance AND >= 150ms user scroll cooldown formula', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 20_000 }),
          fc.integer({ min: 100, max: 2_000 }),
          fc.integer({ min: -50, max: 500 }),
          fc.integer({ min: 0, max: 100_000 }),
          fc.integer({ min: -1, max: 100_000 }),
          (scrollTop, clientHeight, extraBelow, now, lastUserScrollTime) => {
            const scrollHeight = scrollTop + clientHeight + extraBelow;
            const actual = shouldAutoScrollBottom({
              scrollHeight,
              scrollTop,
              clientHeight,
              now,
              lastUserScrollTime,
            });
            const expectedCooldown =
              lastUserScrollTime < 0 ? true : now - lastUserScrollTime >= SCROLL_PIN_COOLDOWN_MS;
            const expectedNearBottom = extraBelow <= SCROLL_PIN_TOLERANCE_PX;
            expect(actual).toBe(expectedCooldown && expectedNearBottom);
          },
        ),
        { numRuns: 400 },
      );
    });

    it('enforces exact boundary values (40px vs 41px, 150ms vs 149ms) and handles non-finite numbers safely', () => {
      expect(
        shouldAutoScrollBottom({
          scrollHeight: 1040,
          scrollTop: 500,
          clientHeight: 500,
          now: 1150,
          lastUserScrollTime: 1000,
        }),
      ).toBe(true);
      expect(
        shouldAutoScrollBottom({
          scrollHeight: 1041,
          scrollTop: 500,
          clientHeight: 500,
          now: 1150,
          lastUserScrollTime: 1000,
        }),
      ).toBe(false);
      expect(
        shouldAutoScrollBottom({
          scrollHeight: 1040,
          scrollTop: 500,
          clientHeight: 500,
          now: 1149,
          lastUserScrollTime: 1000,
        }),
      ).toBe(false);
      expect(
        shouldAutoScrollBottom({
          scrollHeight: Number.NaN,
          scrollTop: 0,
          clientHeight: 500,
          now: 1000,
          lastUserScrollTime: 0,
        }),
      ).toBe(false);
      expect(
        shouldAutoScrollBottom({
          scrollHeight: 500,
          scrollTop: 0,
          clientHeight: 500,
          now: 1000,
          lastUserScrollTime: Number.POSITIVE_INFINITY,
        }),
      ).toBe(false);
    });
  });

  describe('L0-L4 Risk Classifier, L4 Secret Sanitizer & 0-Token Prompt Guard', () => {
    it('classifies L4 physical floor strictly above L3/L2/L1/L0 and enforces fail-closed on L3/L4', () => {
      fc.assert(
        fc.property(
          fc.boolean(),
          fc.boolean(),
          fc.boolean(),
          fc.boolean(),
          fc.boolean(),
          fc.boolean(),
          fc.boolean(),
          (money, sec, cross, ro, irrev, rawSecret, lockPort) => {
            const res = classifyHarnessRisk({
              touchesMoneyOrToken: money,
              touchesSecurityOrCredentials: sec,
              crossesHarnessBoundary: cross,
              readOnly: ro,
              irreversible: irrev,
              containsRawSecret: rawSecret,
              locksMandatoryPort: lockPort,
            });
            if (rawSecret || lockPort) {
              expect(res.tier).toBe('L4');
              expect(res.blocked).toBe(true);
              expect(res.failClosed).toBe(true);
            } else if (irrev) {
              expect(res.tier).toBe('L3');
              expect(res.blocked).toBe(false);
              expect(res.failClosed).toBe(true);
              expect(res.requiresConfirmation).toBe(true);
            } else if (money || sec || (cross && !ro)) {
              expect(res.tier).toBe('L2');
              expect(res.blocked).toBe(false);
              expect(res.requiresConfirmation).toBe(true);
            } else if (cross && ro) {
              expect(res.tier).toBe('L1');
              expect(res.requiresConfirmation).toBe(false);
            } else {
              expect(res.tier).toBe('L0');
              expect(res.requiresConfirmation).toBe(false);
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('sanitizeCredentials is strictly idempotent over arbitrary strings and injected credentials', () => {
      const mixedArb = fc.oneof(
        fc.string(),
        fc
          .tuple(fc.string({ maxLength: 30 }), rawSecretArb, fc.string({ maxLength: 30 }))
          .map(([a, s, b]) => `${a} ${s} ${b}`),
      );
      fc.assert(
        fc.property(mixedArb, (input) => {
          const once = sanitizeCredentials(input);
          const twice = sanitizeCredentials(once);
          expect(twice).toBe(once);
          expect(containsRawCredentials(once)).toBe(false);
        }),
        { numRuns: 300 },
      );
    });

    it('buildGuardedAiPrompt always includes negative guardrail and never leaks raw secrets', () => {
      fc.assert(
        fc.property(
          rawSecretArb,
          rawSecretArb,
          fc.string({ maxLength: 40 }),
          (secretInCtx, secretInInst, extra) => {
            const prompt = buildGuardedAiPrompt({
              platform: 'dianzi-web',
              stage: 'compose',
              context: {
                detail: `err ${secretInCtx} ${extra}`,
                password: secretInCtx,
                api_key: secretInInst,
              },
              instruction: `帮助排查问题 ${secretInInst}`,
            });
            expect(prompt).toContain(UX_PROMPT_NEGATIVE_GUARDRAIL);
            expect(PROBE_PROMPT_NEG_GUARD_RE.test(prompt)).toBe(true);
            expect(PROBE_RAW_SECRET_RE.test(prompt)).toBe(false);
            expect(containsRawCredentials(prompt)).toBe(false);
            expect(prompt).not.toContain(secretInCtx);
            expect(prompt).not.toContain(secretInInst);
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('Sanitized Interaction Episode Logger (Fallback Trio)', () => {
    const tierArb = fc.constantFrom<HarnessRiskTier>('L0', 'L1', 'L2', 'L3', 'L4');
    const outcomeArb = fc.constantFrom<EpisodeOutcome>(
      'direct_hit',
      'completed',
      'recovered',
      'fallback_used',
      'abandoned',
      'cancelled',
      'blocked',
    );

    it('enforces maxEntries cap, produces ux_e2e-compatible JSONL, strips all raw secrets, and renders emoji-free Chinese checkup', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 25 }),
          fc.array(
            fc.record({
              action: fc.string({ minLength: 1, maxLength: 20 }),
              tier: tierArb,
              outcome: outcomeArb,
              durationMs: fc.integer({ min: -10, max: 10_000 }),
              secret: rawSecretArb,
            }),
            { minLength: 1, maxLength: 40 },
          ),
          (maxEntries, batch) => {
            const storage = createMemoryStorage();
            const logger = createEpisodeLogger({
              storageKey: 'prop_test_episodes',
              maxEntries,
              storage,
            });

            for (const item of batch) {
              logger.record({
                action: `${item.action} ${item.secret}`,
                tier: item.tier,
                outcome: item.outcome,
                durationMs: item.durationMs,
                meta: {
                  password: item.secret,
                  note: `ctx ${item.secret}`,
                },
              });
            }

            const entries = logger.getEntries();
            expect(entries.length).toBeLessThanOrEqual(maxEntries);
            expect(entries.length).toBe(Math.min(batch.length, maxEntries));

            const jsonl = logger.exportJsonl();
            expect(PROBE_RAW_SECRET_RE.test(jsonl)).toBe(false);
            expect(containsRawCredentials(jsonl)).toBe(false);
            for (const item of batch) {
              expect(jsonl).not.toContain(item.secret);
            }

            const lines = jsonl.split('\n').filter(Boolean);
            expect(lines.length).toBe(entries.length);
            for (const line of lines) {
              const parsed = JSON.parse(line) as Record<string, unknown>;
              expect(typeof parsed.episode).toBe('string');
              expect(typeof parsed.outcome).toBe('string');
              expect(typeof parsed.ts).toBe('string');
              expect(typeof parsed.durationMs).toBe('number');
              expect(parsed.durationMs as number).toBeGreaterThanOrEqual(0);
            }

            const checkup = logger.buildChineseCheckup();
            expect(checkup.totalEpisodes).toBe(entries.length);
            expect(checkup.headline.length).toBeGreaterThan(0);
            expect(checkup.text.length).toBeGreaterThan(0);
            expect(EMOJI_RE.test(checkup.text)).toBe(false);
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});
