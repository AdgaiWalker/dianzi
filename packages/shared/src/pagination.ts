export interface PageParams {
  page: number;
  pageSize: number;
  offset: number;
}

export interface PaginatedSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

/**
 * Normalize 1-based page/pageSize parameters safely against NaN, ±Infinity, floats, and negatives.
 * Guarantees: page >= 1 (integer), 1 <= pageSize <= maxPageSize (integer), offset === (page - 1) * pageSize >= 0.
 */
export function normalizePageParams(
  page: number,
  pageSize: number,
  options?: { defaultPageSize?: number; maxPageSize?: number },
): PageParams {
  const maxPageSize = Math.max(1, Math.floor(options?.maxPageSize ?? 20));
  const defaultPageSize = Math.min(Math.max(1, Math.floor(options?.defaultPageSize ?? maxPageSize)), maxPageSize);

  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const safePageSize = Number.isFinite(pageSize)
    ? Math.min(Math.max(1, Math.floor(pageSize)), maxPageSize)
    : defaultPageSize;

  return {
    page: safePage,
    pageSize: safePageSize,
    offset: (safePage - 1) * safePageSize,
  };
}

/**
 * Pure deterministic pagination over an ordered array.
 * Guarantees: disjoint slices across consecutive pages, bounded length <= pageSize,
 * union over all pages equals items, and totality across any numeric input (including NaN/floats/negatives).
 */
export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
  options?: { defaultPageSize?: number; maxPageSize?: number },
): PaginatedSlice<T> {
  const normalized = normalizePageParams(page, pageSize, options);
  const start = normalized.offset;
  const slice = start >= items.length ? [] : items.slice(start, start + normalized.pageSize);
  return {
    items: slice,
    page: normalized.page,
    pageSize: normalized.pageSize,
    total: items.length,
    hasMore: start + slice.length < items.length,
  };
}

export interface OffsetPaginationParams {
  limit: number;
  offset: number;
}

/**
 * Normalize 0-based limit/offset pagination parameters safely against NaN, ±Infinity, floats, and negatives.
 */
export function normalizeOffsetPagination(
  limit?: number,
  offset?: number,
  options?: { defaultLimit?: number; maxLimit?: number },
): OffsetPaginationParams {
  const maxLimit = Math.max(1, Math.floor(options?.maxLimit ?? 100));
  const defaultLimit = Math.min(Math.max(1, Math.floor(options?.defaultLimit ?? 50)), maxLimit);

  const safeLimit =
    limit !== undefined && Number.isFinite(limit)
      ? Math.min(Math.max(1, Math.floor(limit)), maxLimit)
      : defaultLimit;
  const safeOffset =
    offset !== undefined && Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0;

  return { limit: safeLimit, offset: safeOffset };
}
