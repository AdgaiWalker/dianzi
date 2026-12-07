import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getErrorMessage, SEED_ARTICLES } from '@dianzi/shared';
import { api, sanitizeBlockedMedia } from './api';
import { offlineCampusContent } from './offlineCampusContent';

describe('frontlife error handling, media sanitization, offline pagination & URL encoding property invariants (BUG-FH03, BUG-F04, BUG-F05, BUG-F07)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getErrorMessage is total across arbitrary thrown values and returns non-empty string for non-empty fallback', () => {
    const thrownArb = fc.oneof(
      fc.string(),
      fc.integer(),
      fc.boolean(),
      fc.constant(null),
      fc.constant(undefined),
      fc.constant(Symbol('err')),
      fc.string().map((msg) => new Error(msg)),
      fc.dictionary(fc.string(), fc.anything()),
      fc.array(fc.anything()),
    );

    fc.assert(
      fc.property(
        thrownArb,
        fc.string({ minLength: 1 }).filter((s) => s.trim().length > 0),
        (err, fallback) => {
          const msg = getErrorMessage(err, fallback);
          expect(typeof msg).toBe('string');
          expect(msg.trim().length).toBeGreaterThan(0);

          if (err instanceof Error && err.message.trim().length > 0) {
            expect(msg).toBe(err.message.trim());
          } else if (typeof err === 'string' && err.trim().length > 0) {
            expect(msg).toBe(err.trim());
          } else {
            expect(msg).toBe(fallback);
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it('sanitizeBlockedMedia eliminates every picsum.photos URL at arbitrary JSON nesting depth, preserves non-blocked values, and is idempotent', () => {
    const blockedUrlArb = fc
      .tuple(fc.constantFrom('https://picsum.photos/', 'https://fastly.picsum.photos/id/'), fc.string({ maxLength: 30 }))
      .map(([prefix, tail]) => `${prefix}${tail}`);

    const safeStringArb = fc.string().filter((s) => !s.includes('picsum.photos'));

    const jsonTreeArb = fc.letrec((tie) => ({
      node: fc.oneof(
        { depthSize: 'small', withCrossShrink: true },
        blockedUrlArb,
        safeStringArb,
        fc.integer(),
        fc.boolean(),
        fc.constant(null),
        fc.array(tie('node'), { maxLength: 4 }),
        fc.dictionary(safeStringArb, tie('node'), { maxKeys: 4 }),
      ),
    })).node;

    fc.assert(
      fc.property(jsonTreeArb, (tree) => {
        const sanitized = sanitizeBlockedMedia(tree);
        expect(JSON.stringify(sanitized)).not.toContain('picsum.photos');
        // Idempotence: sanitizing twice yields identical output
        expect(sanitizeBlockedMedia(sanitized)).toEqual(sanitized);
      }),
      { numRuns: 200 },
    );

    // Safe values without picsum.photos are preserved verbatim
    fc.assert(
      fc.property(
        fc.record({
          title: safeStringArb,
          count: fc.integer(),
          nested: fc.array(safeStringArb, { maxLength: 5 }),
        }),
        (cleanObj) => {
          expect(sanitizeBlockedMedia(cleanObj)).toEqual(cleanObj);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('offlineCampusContent.getFeed handles arbitrary (page, pageSize) including negatives/0/NaN/floats with bounded page size [0, 20], pairwise disjoint pages, and exact item conservation', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -100, max: 100 }),
          fc.double({ min: -50, max: 50, noNaN: false }),
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
          fc.constant(Number.NEGATIVE_INFINITY),
        ),
        fc.oneof(
          fc.integer({ min: -50, max: 100 }),
          fc.double({ min: -50, max: 100, noNaN: false }),
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
        ),
        (page, pageSize) => {
          const result = offlineCampusContent.getFeed(page, pageSize);
          expect(Array.isArray(result.items)).toBe(true);
          expect(result.items.length).toBeGreaterThanOrEqual(0);
          expect(result.items.length).toBeLessThanOrEqual(20);
          expect(typeof result.hasMore).toBe('boolean');
        },
      ),
      { numRuns: 250 },
    );

    // Pairwise disjointness & full count conservation across pages for any pageSize in [1, 20]
    const totalArticles = SEED_ARTICLES.length;
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), (pageSize) => {
        const seenIds = new Set<string>();
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          const res = offlineCampusContent.getFeed(page, pageSize);
          expect(res.items.length).toBeLessThanOrEqual(pageSize);
          for (const item of res.items) {
            expect(seenIds.has(item.id)).toBe(false);
            seenIds.add(item.id);
          }
          hasMore = res.hasMore;
          page += 1;
          expect(page).toBeLessThanOrEqual(totalArticles + 2);
        }
        expect(seenIds.size).toBe(totalArticles);
      }),
      { numRuns: 40 },
    );
  });

  it('api URL path encoding prevents path traversal and query injection across arbitrary space and article IDs', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.constant('../admin/users'),
          fc.constant('a?x=1#y'),
          fc.constant('foo/bar/baz'),
          fc.string({ minLength: 1, maxLength: 32 }),
        ),
        async (rawId) => {
          const requestedUrls: string[] = [];
          vi.stubGlobal(
            'fetch',
            vi.fn().mockImplementation(async (url: string) => {
              requestedUrls.push(String(url));
              return new Response(JSON.stringify({ article: { id: rawId, space: { id: 'food' } }, previousArticleId: null, nextArticleId: null }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              });
            }),
          );

          await api.getArticle(rawId);
          expect(requestedUrls.length).toBeGreaterThanOrEqual(1);
          const firstUrl = requestedUrls[0];
          expect(firstUrl).toBe(`/api/campus/articles/${encodeURIComponent(rawId)}`);
          // Path segment after /api/campus/articles/ never introduces raw '/', '?', or '#'
          const segment = firstUrl.slice('/api/campus/articles/'.length);
          expect(segment).not.toMatch(/[/?#]/);
        },
      ),
      { numRuns: 60 },
    );
  });
});
