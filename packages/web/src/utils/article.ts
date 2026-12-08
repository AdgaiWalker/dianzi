import type { EntrySummary } from '@/services/api';

export function groupEntries(entries: EntrySummary[]) {
  const parents = entries.filter((entry) => !entry.parentId);
  const childrenByParent = new Map<string, EntrySummary[]>();
  for (const entry of entries) {
    if (entry.parentId) {
      const list = childrenByParent.get(entry.parentId) ?? [];
      list.push(entry);
      childrenByParent.set(entry.parentId, list);
    }
  }
  return { parents, childrenByParent };
}

export const groupArticles = groupEntries;
