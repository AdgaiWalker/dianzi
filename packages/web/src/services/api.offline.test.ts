import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ENTRIES } from '@dianzi/shared';
import { api } from './api';

describe('framework public content offline fallback', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network blocked')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns neutral local spaces and feed when the API cannot be reached', async () => {
    const [spaces, feed] = await Promise.all([api.listSpaces(), api.getFeed(1, 4)]);

    expect(spaces.spaces.length).toBeGreaterThanOrEqual(4);
    expect(feed.items.length).toBe(Math.min(4, DEFAULT_ENTRIES.length));
    expect(feed.hasMore).toBe(DEFAULT_ENTRIES.length > 4);
    const tail = await api.getFeed(99, 6);
    expect(tail.items).toEqual([]);
    expect(tail.hasMore).toBe(false);
    expect(spaces.spaces.map((item) => item.slug)).toContain('getting-started');
    expect(JSON.stringify({ spaces, feed })).not.toMatch(
      /picsum|fastly\.picsum|fonts\.loli|fonts\.googleapis/,
    );
  });
});
