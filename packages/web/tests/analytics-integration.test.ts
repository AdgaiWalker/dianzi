import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, initApi } from '../src/services/api';

const fetchMock = vi.fn();

function jsonResponse(payload: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(payload), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function analyticsEvents() {
  return fetchMock.mock.calls
    .filter(([url]) => String(url).includes('/api/analytics/events'))
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)).event);
}

describe('framework analytics integration', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    initApi(() => 'token');
  });

  it('tracks the neutral framework behavior event whitelist from API workflows', async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url.includes('/api/analytics/events')) return Promise.resolve(jsonResponse({ ok: true, data: {} }));
      if (url.includes('/api/search?q=empty')) {
        return Promise.resolve(jsonResponse({ entries: [], posts: [], spaces: [], matchStatus: 'none' }));
      }
      if (url.includes('/api/search')) {
        return Promise.resolve(jsonResponse({ entries: [{ id: 'e1' }], posts: [], spaces: [], matchStatus: 'partial' }));
      }
      if (url.includes('/api/ai-gateway/chat')) {
        return Promise.resolve(
          jsonResponse({
            data: {
              mode: 'demo',
              fallbackReason: 'missing_key',
              choices: [{ message: { content: 'fallback' } }],
            },
          }),
        );
      }
      if (url.includes('/api/spaces/space-knowledge/posts')) {
        return Promise.resolve(jsonResponse({ posts: [] }));
      }
      if (url.includes('/api/spaces/space-knowledge')) {
        return Promise.resolve(jsonResponse({ space: { id: 'space-knowledge' }, entries: [] }));
      }
      if (url.includes('/api/entries/entry-1/helpful')) {
        return Promise.resolve(
          jsonResponse({ entryId: 'entry-1', helpfulCount: 2, confirmedAt: '2026-05-16T00:00:00.000Z' }),
        );
      }
      if (url.includes('/api/entries/entry-1/changed')) {
        return Promise.resolve(
          jsonResponse({
            entryId: 'entry-1',
            changedCount: 1,
            feedback: {
              id: 'f1',
              entryId: 'entry-1',
              note: 'changed',
              createdAt: '2026-05-16T00:00:00.000Z',
            },
          }),
        );
      }
      if (url.includes('/api/entries/entry-1')) {
        return Promise.resolve(
          jsonResponse({
            entry: { id: 'entry-1', space: { id: 'space-knowledge' } },
            previousEntryId: null,
            nextEntryId: null,
          }),
        );
      }
      if (url.includes('/api/posts/post-1/replies')) {
        return Promise.resolve(jsonResponse({ reply: { id: 'reply-1' } }));
      }
      if (url.includes('/api/posts')) {
        return Promise.resolve(jsonResponse({ post: { id: 'post-1' } }));
      }
      if (url.includes('/api/favorites')) {
        return Promise.resolve(jsonResponse({ favorite: { id: 'favorite-1' } }));
      }
      if (url.includes('/api/ideas/1/structure')) {
        return Promise.resolve(jsonResponse({ ok: true, data: { ideaId: 1, title: 'T', summary: 'S', sourceScene: 'O', aiModel: 'demo', tags: ['tag1'], aiStructure: { problem: 'P', targetUsers: 'U', possibleSolutions: [], validationSteps: [], risks: [] } } }));
      }
      if (url.includes('/api/ideas')) {
        return Promise.resolve(jsonResponse({ ok: true, data: { id: 1, rawInput: 'idea' } }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    await api.search('配置');
    await api.search('empty');
    await api.searchAiStream('如何扩展空间', () => undefined);
    await api.getSpace('space-knowledge');
    await api.getEntry('entry-1');
    await api.markEntryHelpful('entry-1');
    await api.markEntryChanged('entry-1', 'changed');
    await api.createPost({ spaceId: 'space-knowledge', content: '补充讨论' });
    await api.replyToPost('post-1', '回复');
    await api.favorite({ targetType: 'entry', targetId: 'entry-1' });
    await api.submitRawIdea({ rawInput: '支持插件化视图', sourceType: 'observation' });
    await api.refineIdea(1);

    expect(new Set(analyticsEvents())).toEqual(
      new Set([
        'search',
        'search_no_result',
        'ai_fallback',
        'space_visit',
        'entry_read',
        'feedback_helpful',
        'feedback_changed',
        'post_created',
        'reply_created',
        'favorite',
        'idea_created',
        'idea_structured',
      ]),
    );
  });
});
