import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/services/api';
import { useArticleDetail } from './useArticleDetail';

vi.mock('@/services/api', () => ({
  api: {
    getEntry: vi.fn(),
    getSpace: vi.fn(),
  },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const entry = {
  id: 'entry-1',
  title: '框架配置指南',
  summary: '',
  content: '## 标题',
  helpfulCount: 1,
  changedCount: 0,
  changeNotes: [],
  confirmedAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  author: { id: 'u1', name: '成员甲' },
  space: { id: 'space-knowledge', title: '知识库', iconName: 'BookOpen' },
};

describe('useArticleDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads entry details and same-space entries', async () => {
    vi.mocked(api.getEntry).mockResolvedValue({
      entry,
      previousEntryId: 'prev',
      nextEntryId: 'next',
    } as any);
    vi.mocked(api.getSpace).mockResolvedValue({
      entries: [{ id: 'entry-1', title: '框架配置指南' }],
    } as any);

    const { result } = renderHook(() => useArticleDetail('entry-1', 0));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.entry?.id).toBe('entry-1');
    expect(result.current.previousEntryId).toBe('prev');
    expect(result.current.nextEntryId).toBe('next');
    expect(result.current.spaceEntries).toHaveLength(1);
    expect(result.current.error).toBe('');
  });

  it('returns the fallback error when loading fails', async () => {
    vi.mocked(api.getEntry).mockRejectedValue(new Error('接口失败'));

    const { result } = renderHook(() => useArticleDetail('missing', 0));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('接口失败');
    expect(result.current.entry).toBeNull();
  });

  it('ignores entry results after unmount', async () => {
    const pending = deferred<any>();
    vi.mocked(api.getEntry).mockReturnValue(pending.promise);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const { unmount } = renderHook(() => useArticleDetail('entry-1', 0));
    unmount();

    await act(async () => {
      pending.resolve({ entry, previousEntryId: null, nextEntryId: null });
      await pending.promise;
    });

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
