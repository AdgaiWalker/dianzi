export const DEFAULT_WORKSPACE_ID = 'default' as const;
export const ALL_WORKSPACES_ID = 'all' as const;
export const WORKSPACE_HEADER = 'x-dianzi-workspace' as const;

export type WorkspaceId = string;
export type SiteContext = string;

export const SITE_CONTEXTS: readonly SiteContext[] = [DEFAULT_WORKSPACE_ID, ALL_WORKSPACES_ID];

const WORKSPACE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/**
 * Check whether a value is a valid concrete workspace slug (never `'all'`).
 */
export function isWorkspaceId(value: unknown): value is WorkspaceId {
  return (
    typeof value === 'string' &&
    value !== ALL_WORKSPACES_ID &&
    WORKSPACE_ID_RE.test(value)
  );
}

/**
 * Check whether a value is a valid workspace scope (concrete workspace ID or `'all'`).
 */
export function isSiteContext(value: unknown): value is SiteContext {
  return value === ALL_WORKSPACES_ID || isWorkspaceId(value);
}

/**
 * Normalize an arbitrary value into a safe concrete workspace ID.
 */
export function normalizeWorkspaceId(value: unknown, fallback: string = DEFAULT_WORKSPACE_ID): string {
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    if (isWorkspaceId(trimmed)) return trimmed;
  }
  return isWorkspaceId(fallback) ? fallback : DEFAULT_WORKSPACE_ID;
}
