import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ALLOWED_POST_TAGS, parseComposerParams } from './composerParams';

const currentDir = dirname(fileURLToPath(import.meta.url));

describe('home composer URL query-param & static shell property invariants (BUG-FH01, BUG-FH02, BUG-F04)', () => {
  it('parseComposerParams never throws across arbitrary URL query strings and enforces writeOpen iff write===1 && canPost', () => {
    fc.assert(
      fc.property(fc.string(), fc.boolean(), (rawQuery, canPost) => {
        const result = parseComposerParams(rawQuery, canPost);
        const params = new URLSearchParams(rawQuery);
        const expectedOpen = canPost && params.get('write') === '1';

        expect(result.writeOpen).toBe(expectedOpen);
        if (!expectedOpen) {
          expect(result.tag).toBeNull();
          expect(result.helpQuery).toBeNull();
          expect(result.prefillContent).toBeNull();
          expect(result.prefillKey).toBeNull();
        }
      }),
      { numRuns: 250 },
    );
  });

  it('parseComposerParams restricts tag to ALLOWED_POST_TAGS and prefills help content only on write=1, tag=help, and non-empty sanitized q', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant('1'), fc.constant('0'), fc.string({ maxLength: 8 })),
        fc.oneof(fc.constantFrom(...ALLOWED_POST_TAGS), fc.string({ maxLength: 16 })),
        fc.string({ maxLength: 80 }),
        fc.boolean(),
        (write, tag, q, canPost) => {
          const params = new URLSearchParams();
          params.set('write', write);
          params.set('tag', tag);
          params.set('q', q);

          const parsed = parseComposerParams(params, canPost);

          if (parsed.tag !== null) {
            expect(ALLOWED_POST_TAGS).toContain(parsed.tag);
          }

          if (parsed.prefillContent !== null) {
            expect(canPost).toBe(true);
            expect(write).toBe('1');
            expect(tag).toBe('help');
            expect(parsed.helpQuery).not.toBeNull();
            expect(parsed.helpQuery!.length).toBeGreaterThan(0);
            expect(parsed.prefillContent).toBe(`我想问：${parsed.helpQuery}`);
            expect(parsed.prefillKey).toBe(`help:${parsed.helpQuery}`);
            // No ASCII control characters survive sanitization
            expect(/[\u0000-\u001f\u007f]/.test(parsed.prefillContent)).toBe(false);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('frontlife static HTML shell renders required mount content inside #root and stays free of blocked external domains', () => {
    const html = readFileSync(resolve(currentDir, '../../../index.html'), 'utf8');
    const rootContent = html.match(/<div id="root">([\s\S]*?)<\/div>/)?.[1] ?? '';

    expect(rootContent.trim().length).toBeGreaterThan(0);
    expect(rootContent).toContain('DIANZI');
    expect(rootContent).toContain('盘根校园');
    expect(html).toContain('<script type="module" src="/src/main.tsx"></script>');
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.loli|picsum\.photos|fastly\.picsum|northstar-api/);
  });
});
