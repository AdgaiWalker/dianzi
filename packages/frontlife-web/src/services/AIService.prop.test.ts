import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AI_MODEL,
  extractAiChatContent,
  isApiKeyLike,
  normalizeAiConfig,
  normalizeModelName,
} from './AIService';

const hexChars = '0123456789abcdef';
const alnumChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const hexString = (minLength: number, maxLength: number) =>
  fc.string({ unit: fc.constantFrom(...hexChars.split('')), minLength, maxLength });

const alnumString = (minLength: number, maxLength: number) =>
  fc.string({ unit: fc.constantFrom(...alnumChars.split('')), minLength, maxLength });

const zhipuKeyArb = fc
  .tuple(hexString(32, 32), alnumString(12, 24))
  .map(([prefix, suffix]) => `${prefix}.${suffix}`);

const providerKeyArb = fc
  .tuple(fc.constantFrom('sk-', 'pk-', 'rk-', 'ghp_', 'AIza'), alnumString(12, 32))
  .map(([prefix, body]) => `${prefix}${body}`);

const bearerKeyArb = alnumString(8, 32).map((token) => `Bearer ${token}`);

const validModelArb = fc.constantFrom(
  'glm-4-flash',
  'glm-4-plus',
  'gpt-4o-mini',
  'claude-3-5-sonnet',
  'deepseek-chat',
  'qwen2.5:7b',
  'openrouter/meta-llama-3.1',
);

describe('AIService model & config normalization property invariants (BUG-F01, BUG-F02)', () => {
  it('normalizeModelName never accepts Zhipu, OpenAI, Bearer, or hex API key patterns and always falls back safely to glm-4-flash', () => {
    fc.assert(
      fc.property(fc.oneof(zhipuKeyArb, providerKeyArb, bearerKeyArb, hexString(32, 64)), (secret) => {
        expect(isApiKeyLike(secret)).toBe(true);
        expect(normalizeModelName(secret)).toBe(DEFAULT_AI_MODEL);
      }),
      { numRuns: 200 },
    );

    // Explicit regression check for the historical leaked pattern shape (synthetic key)
    const syntheticZhipu = `${'a1b2c3d4'.repeat(4)}.AbCdEfGhIjKlMnOp`;
    expect(isApiKeyLike(syntheticZhipu)).toBe(true);
    expect(normalizeModelName(syntheticZhipu)).toBe('glm-4-flash');
  });

  it('normalizeModelName is total, idempotent, and rejects whitespace/control-char inputs across arbitrary values', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.anything(),
          fc.string(),
          validModelArb,
          zhipuKeyArb,
          fc.constant('glm-4\nflash'),
          fc.constant('  glm-4 flash  '),
          fc.constant(''),
        ),
        (candidate) => {
          const normalized = normalizeModelName(candidate);
          expect(typeof normalized).toBe('string');
          expect(normalized.length).toBeGreaterThan(0);
          expect(normalized.length).toBeLessThanOrEqual(64);
          expect(isApiKeyLike(normalized)).toBe(false);
          expect(/[\s\u0000-\u001f\u007f]/.test(normalized)).toBe(false);
          // Idempotence
          expect(normalizeModelName(normalized)).toBe(normalized);
        },
      ),
      { numRuns: 250 },
    );

    fc.assert(
      fc.property(validModelArb, (model) => {
        expect(normalizeModelName(model)).toBe(model);
      }),
      { numRuns: 50 },
    );
  });

  it('normalizeAiConfig always produces valid model, http(s) baseUrl, and clamped temperature in [0, 2] across arbitrary malformed configs', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.anything(),
          fc.record({
            model: fc.oneof(zhipuKeyArb, validModelArb, fc.string(), fc.integer(), fc.constant(null)),
            base_url: fc.oneof(fc.webUrl(), fc.string(), fc.constant('javascript:alert(1)'), fc.constant(null)),
            temperature: fc.oneof(
              fc.double({ min: -10, max: 10, noNaN: false }),
              fc.constant(Number.NaN),
              fc.constant(Number.POSITIVE_INFINITY),
              fc.string(),
            ),
          }),
        ),
        (raw) => {
          const config = normalizeAiConfig(raw);
          expect(isApiKeyLike(config.model)).toBe(false);
          expect(config.model.length).toBeGreaterThan(0);
          expect(config.baseUrl.startsWith('http://') || config.baseUrl.startsWith('https://')).toBe(true);
          expect(Number.isFinite(config.temperature)).toBe(true);
          expect(config.temperature).toBeGreaterThanOrEqual(0);
          expect(config.temperature).toBeLessThanOrEqual(2);
          // Idempotence
          expect(normalizeAiConfig(config)).toEqual(config);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('extractAiChatContent unwraps both enveloped ({ ok, data: { choices } }) and direct ({ choices }) gateway payloads safely without throwing', () => {
    fc.assert(
      fc.property(fc.string(), fc.boolean(), (text, enveloped) => {
        const payload = enveloped
          ? { ok: true, data: { choices: [{ message: { content: text } }], mode: 'ai' } }
          : { choices: [{ message: { content: text } }] };
        expect(extractAiChatContent(payload)).toBe(text.trim());
      }),
      { numRuns: 150 },
    );

    fc.assert(
      fc.property(fc.anything(), (arbitraryPayload) => {
        const result = extractAiChatContent(arbitraryPayload);
        expect(typeof result).toBe('string');
      }),
      { numRuns: 150 },
    );
  });
});
