import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_WORKSPACE_ID, WORKSPACE_HEADER } from '@dianzi/shared';
import { trackBehaviorEvent } from '../src/services/analyticsService';

describe('trackBehaviorEvent', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('posts framework behavior events with workspace header without blocking callers', () => {
    trackBehaviorEvent('search', { query: '配置指南' });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/analytics/events',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID,
        }),
        body: JSON.stringify({
          site: DEFAULT_WORKSPACE_ID,
          event: 'search',
          metadata: { query: '配置指南' },
        }),
      }),
    );
  });

  it('posts idea lifecycle events cleanly', () => {
    trackBehaviorEvent('idea_structured', { ideaId: 42 });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/analytics/events',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          site: DEFAULT_WORKSPACE_ID,
          event: 'idea_structured',
          metadata: { ideaId: 42 },
        }),
      }),
    );
  });

  it('ignores unknown event names not in BEHAVIOR_EVENT_NAMES', () => {
    trackBehaviorEvent('unknown_event' as never, { query: 'AI' });

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
