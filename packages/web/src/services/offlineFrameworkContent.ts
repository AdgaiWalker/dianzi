import { DEFAULT_ENTRIES, DEFAULT_SPACES } from '@dianzi/shared';
import type {
  EntryDetail,
  EntrySummary,
  FeedItem,
  FeedResponse,
  SearchResponse,
  SpaceSummary,
} from '@dianzi/shared';

const now = '2026-05-20T00:00:00.000Z';

function toSummary(entry: (typeof DEFAULT_ENTRIES)[number]): EntrySummary {
  return {
    id: entry.id,
    slug: entry.id,
    spaceId: entry.spaceId ?? entry.category,
    parentId: null,
    title: entry.title,
    summary: entry.summary,
    helpfulCount: entry.likes,
    changedCount: 0,
    readCount: entry.views,
    favoriteCount: Math.max(0, Math.round(entry.likes / 3)),
    confirmedAt: entry.publishedAt ?? null,
    updatedAt: entry.updatedAt ?? now,
  };
}

const entrySummaries = DEFAULT_ENTRIES.map(toSummary);

function buildSpaces(): SpaceSummary[] {
  return DEFAULT_SPACES.map((space) => {
    const spaceEntries = entrySummaries.filter(
      (entry) => entry.spaceId === space.id || entry.spaceId === space.slug,
    );
    const helpfulCount = spaceEntries.reduce((sum, entry) => sum + entry.helpfulCount, 0);
    return {
      id: space.id,
      slug: space.slug,
      title: space.title,
      description: space.description,
      iconName: 'BookOpen',
      category: space.category,
      entryCount: spaceEntries.length,
      helpfulCount,
      favoriteCount: Math.max(0, Math.round(helpfulCount / 4)),
      recentActiveAt: spaceEntries[0]?.updatedAt ?? now,
      maintainer: { id: 'offline-maintainer', name: '框架维护者' },
    };
  });
}

const spaces = buildSpaces();

function clone<T>(value: T): T {
  return structuredClone(value);
}

function findEntry(id: string) {
  return DEFAULT_ENTRIES.find((entry) => entry.id === id);
}

function entryDetail(entry: (typeof DEFAULT_ENTRIES)[number]): EntryDetail {
  const space = spaces.find(
    (item) => item.id === entry.spaceId || item.slug === entry.category,
  );
  return {
    ...toSummary(entry),
    content: entry.content,
    author: { id: 'offline-maintainer', name: '框架维护者', helpedCount: entry.likes },
    space: {
      id: space?.id ?? entry.spaceId ?? entry.category,
      title: space?.title ?? entry.category,
      iconName: space?.iconName ?? 'BookOpen',
    },
    changeNotes: [],
  };
}

const MAX_OFFLINE_PAGE_SIZE = 20;

function normalizeOfflinePagination(
  page: number,
  pageSize: number,
): { page: number; pageSize: number } {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const rawSize = Number.isFinite(pageSize) ? Math.floor(pageSize) : 6;
  const safePageSize = Math.min(MAX_OFFLINE_PAGE_SIZE, Math.max(1, rawSize));
  return { page: safePage, pageSize: safePageSize };
}

function feedItems(page: number, pageSize: number): FeedResponse {
  const normalized = normalizeOfflinePagination(page, pageSize);
  const start = (normalized.page - 1) * normalized.pageSize;
  const end = start + normalized.pageSize;
  const slice = entrySummaries.slice(start, end);

  const items: FeedItem[] = slice.map((entry) => ({
    id: `offline-feed-${entry.id}`,
    type: 'entry',
    createdAt: entry.updatedAt,
    entryId: entry.id,
    spaceId: entry.spaceId,
    title: entry.title,
    summary: entry.summary,
    actorName: '框架维护者',
    helpfulCount: entry.helpfulCount,
  }));

  return { items, hasMore: end < entrySummaries.length };
}

function searchLocal(query: string): SearchResponse {
  const needle = query.trim().toLowerCase();
  const match = (value: string) => !needle || value.toLowerCase().includes(needle);
  const entries = entrySummaries
    .filter((entry) => match(`${entry.title} ${entry.summary}`))
    .slice(0, 20);
  const matchedSpaces = spaces
    .filter((space) => match(`${space.title} ${space.description}`))
    .slice(0, 10);
  return {
    matchStatus: entries.length > 0 || matchedSpaces.length > 0 ? 'partial' : 'none',
    entries: clone(entries),
    posts: [],
    spaces: clone(matchedSpaces),
  };
}

export const offlineFrameworkContent = {
  listSpaces: () => ({ spaces: clone(spaces) }),
  getSpace: (id: string) => {
    const space = spaces.find((item) => item.id === id || item.slug === id);
    if (!space) return null;
    const entries = entrySummaries.filter(
      (entry) => entry.spaceId === space.id || entry.spaceId === space.slug,
    );
    return { space: clone(space), entries: clone(entries) };
  },
  getEntry: (id: string) => {
    const entry = findEntry(id);
    if (!entry) return null;
    return {
      entry: clone(entryDetail(entry)),
      previousEntryId: null,
      nextEntryId: null,
    };
  },
  getFeed: feedItems,
  search: searchLocal,
  getSpacePosts: () => ({ posts: [] }),
};
