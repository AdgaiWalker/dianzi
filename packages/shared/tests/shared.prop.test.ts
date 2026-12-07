import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  checkSensitiveWords,
  extractErrorMessage,
  getErrorMessage,
  isRecord,
  normalizeOffsetPagination,
  normalizePageParams,
  normalizeStringArray,
  paginateItems,
  safeParseJsonObject,
} from '../src';

const KNOWN_SENSITIVE_WORDS = [
  '色情', '裸体', '裸照', ' AV ', '情色', '成人视频', '淫秽', '黄色视频', '黄色网站',
  '杀人', '砍人', '捅人', '炸弹制作', '自制武器', '虐待动物', '自残', '自杀方法',
  '赌博', '博彩', '彩票预测', '时时彩', '百家乐', '老虎机', '赌场', '下注',
  '代开发票', '买卖枪支', '迷药', '假钞', '信用卡套现', '洗钱',
  '傻逼', '操你', '妈的', '狗日的', '王八蛋', '去死', '滚蛋',
] as const;

function naiveCheckSensitiveWords(text: string) {
  const lower = text.toLowerCase();
  const words: string[] = [];
  for (const word of KNOWN_SENSITIVE_WORDS) {
    if (lower.includes(word.toLowerCase())) {
      words.push(word);
    }
  }
  return { hit: words.length > 0, words };
}

describe('@dianzi/shared property tests', () => {
  describe('BUG-C02 / INV-IDEA-2: safeParseJsonObject & normalizeStringArray', () => {
    it('safeParseJsonObject never throws on arbitrary strings and only returns plain objects or null', () => {
      fc.assert(
        fc.property(fc.string(), (raw) => {
          const result = safeParseJsonObject(raw);
          expect(result === null || isRecord(result)).toBe(true);
        }),
        { numRuns: 300 },
      );
    });

    it('safeParseJsonObject unwraps fenced JSON objects and round-trips arbitrary plain JSON records', () => {
      const jsonRecordArb = fc.dictionary(
        fc.string({ minLength: 1, maxLength: 16 }),
        fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
      );
      fc.assert(
        fc.property(jsonRecordArb, fc.boolean(), (obj, wrapFence) => {
          const serialized = JSON.stringify(obj);
          const input = wrapFence ? `prefix text\n\`\`\`json\n${serialized}\n\`\`\`\nsuffix` : serialized;
          const parsed = safeParseJsonObject(input);
          expect(parsed).toEqual(obj);
        }),
        { numRuns: 200 },
      );
    });

    it('safeParseJsonObject rejects non-object JSON values (null, arrays, numbers, booleans, strings)', () => {
      const nonObjectJsonArb = fc.oneof(
        fc.constant('null'),
        fc.constant('true'),
        fc.constant('false'),
        fc.integer().map((n) => JSON.stringify(n)),
        fc.string().map((s) => JSON.stringify(s)),
        fc.array(fc.integer()).map((a) => JSON.stringify(a)),
      );
      fc.assert(
        fc.property(nonObjectJsonArb, (raw) => {
          expect(safeParseJsonObject(raw)).toBeNull();
        }),
        { numRuns: 200 },
      );
    });

    it('normalizeStringArray flattens nested values and excludes empty or whitespace-only entries', () => {
      fc.assert(
        fc.property(
          fc.array(fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.constant(undefined))),
          (input) => {
            const out = normalizeStringArray(input);
            for (const item of out) {
              expect(typeof item).toBe('string');
              expect(item.length).toBeGreaterThan(0);
              expect(item).toBe(item.trim());
            }
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('BUG-C09 / INV-PAG-1: paginateItems & normalizePageParams', () => {
    const weirdNumberArb = fc.oneof(
      fc.integer({ min: -100, max: 100 }),
      fc.double({ min: -50, max: 50 }),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY),
      fc.constant(-0),
    );

    it('paginateItems is total across arbitrary numbers including NaN, ±Infinity, floats, and negatives', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer(), { maxLength: 60 }),
          weirdNumberArb,
          weirdNumberArb,
          fc.integer({ min: 1, max: 50 }),
          (items, page, pageSize, maxPageSize) => {
            const normalized = normalizePageParams(page, pageSize, { maxPageSize });
            expect(Number.isInteger(normalized.page)).toBe(true);
            expect(normalized.page).toBeGreaterThanOrEqual(1);
            expect(Number.isInteger(normalized.pageSize)).toBe(true);
            expect(normalized.pageSize).toBeGreaterThanOrEqual(1);
            expect(normalized.pageSize).toBeLessThanOrEqual(maxPageSize);
            expect(normalized.offset).toBe((normalized.page - 1) * normalized.pageSize);

            const slice = paginateItems(items, page, pageSize, { maxPageSize });
            expect(slice.items.length).toBeGreaterThanOrEqual(0);
            expect(slice.items.length).toBeLessThanOrEqual(normalized.pageSize);
            expect(slice.total).toBe(items.length);
            expect(slice.hasMore).toBe(normalized.offset + slice.items.length < items.length);
          },
        ),
        { numRuns: 300 },
      );
    });

    it('paginateItems produces pairwise disjoint pages whose concatenation equals the original array', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer(), { maxLength: 80 }),
          fc.integer({ min: 1, max: 20 }),
          (items, pageSize) => {
            const collected: number[] = [];
            let page = 1;
            let guard = 0;
            while (guard < 200) {
              const slice = paginateItems(items, page, pageSize, { maxPageSize: 20 });
              collected.push(...slice.items);
              if (!slice.hasMore) break;
              page += 1;
              guard += 1;
            }
            expect(collected).toEqual(items);
          },
        ),
        { numRuns: 200 },
      );
    });

    it('normalizeOffsetPagination always yields integer limit in [1, maxLimit] and integer offset >= 0', () => {
      fc.assert(
        fc.property(
          fc.option(weirdNumberArb, { nil: undefined }),
          fc.option(weirdNumberArb, { nil: undefined }),
          fc.integer({ min: 1, max: 200 }),
          (limit, offset, maxLimit) => {
            const result = normalizeOffsetPagination(limit, offset, { maxLimit });
            expect(Number.isInteger(result.limit)).toBe(true);
            expect(result.limit).toBeGreaterThanOrEqual(1);
            expect(result.limit).toBeLessThanOrEqual(maxLimit);
            expect(Number.isInteger(result.offset)).toBe(true);
            expect(result.offset).toBeGreaterThanOrEqual(0);
          },
        ),
        { numRuns: 250 },
      );
    });
  });

  describe('BUG-C10 / INV-ERR-1: getErrorMessage & extractErrorMessage', () => {
    it('getErrorMessage is total over arbitrary thrown values and never returns empty when fallback is non-empty', () => {
      const nonEmptyFallbackArb = fc.string({ minLength: 1 }).filter((s) => s.trim().length > 0);
      const arbitraryThrown = fc.oneof(
        fc.string().map((m) => new Error(m)),
        fc.string(),
        fc.integer(),
        fc.boolean(),
        fc.constant(null),
        fc.constant(undefined),
        fc.dictionary(fc.string(), fc.anything()),
        fc.array(fc.anything()),
      );

      fc.assert(
        fc.property(arbitraryThrown, nonEmptyFallbackArb, (thrown, fallback) => {
          const msg = getErrorMessage(thrown, fallback);
          expect(typeof msg).toBe('string');
          expect(msg.trim().length).toBeGreaterThan(0);
        }),
        { numRuns: 300 },
      );
    });

    it('getErrorMessage falls back on empty or whitespace-only Error and string messages', () => {
      const whitespaceArb = fc.array(fc.constantFrom(' ', '\t', '\n', '\r')).map((a) => a.join(''));
      fc.assert(
        fc.property(whitespaceArb, (ws) => {
          expect(getErrorMessage(new Error(ws), 'fallback-msg')).toBe('fallback-msg');
          expect(getErrorMessage(ws, 'fallback-msg')).toBe('fallback-msg');
        }),
        { numRuns: 100 },
      );
    });

    it('extractErrorMessage never throws on arbitrary payloads', () => {
      fc.assert(
        fc.property(fc.anything(), (payload) => {
          const out = extractErrorMessage(payload);
          expect(out === null || typeof out === 'string').toBe(true);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('BUG-C12: checkSensitiveWords oracle equivalence, monotonicity, and witness soundness', () => {
    it('checkSensitiveWords matches naive linear oracle across arbitrary unicode strings', () => {
      const wordOrRandomArb = fc.oneof(
        fc.string(),
        fc.tuple(fc.string(), fc.constantFrom(...KNOWN_SENSITIVE_WORDS), fc.string()).map(
          ([a, w, b]) => `${a}${w}${b}`,
        ),
      );
      fc.assert(
        fc.property(wordOrRandomArb, (text) => {
          expect(checkSensitiveWords(text)).toEqual(naiveCheckSensitiveWords(text));
        }),
        { numRuns: 300 },
      );
    });

    it('checkSensitiveWords satisfies substring monotonicity and case-insensitivity', () => {
      fc.assert(
        fc.property(
          fc.string({ maxLength: 30 }),
          fc.constantFrom(...KNOWN_SENSITIVE_WORDS),
          fc.string({ maxLength: 30 }),
          (prefix, sensitiveWord, suffix) => {
            const combined = `${prefix}${sensitiveWord}${suffix}`;
            const res = checkSensitiveWords(combined);
            expect(res.hit).toBe(true);
            expect(res.words).toContain(sensitiveWord);

            const upperRes = checkSensitiveWords(combined.toUpperCase());
            const lowerRes = checkSensitiveWords(combined.toLowerCase());
            expect(upperRes.hit).toBe(true);
            expect(lowerRes.hit).toBe(true);
            expect(upperRes.words).toEqual(lowerRes.words);
          },
        ),
        { numRuns: 200 },
      );
    });

    it('checkSensitiveWords witness soundness: every reported word appears case-insensitively in input', () => {
      fc.assert(
        fc.property(
          fc.tuple(
            fc.string({ maxLength: 20 }),
            fc.array(fc.constantFrom(...KNOWN_SENSITIVE_WORDS), { maxLength: 4 }),
            fc.string({ maxLength: 20 }),
          ).map(([a, ws, b]) => `${a}${ws.join(' ')}${b}`),
          (text) => {
            const res = checkSensitiveWords(text);
            expect(res.hit).toBe(res.words.length > 0);
            const lower = text.toLowerCase();
            for (const word of res.words) {
              expect(lower.includes(word.toLowerCase())).toBe(true);
            }
          },
        ),
        { numRuns: 200 },
      );
    });
  });
});
