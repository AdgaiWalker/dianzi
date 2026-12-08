import type { SiteContext } from './site';

export type AdminRole = 'reviewer' | 'operator' | 'admin';

export interface AdminActor {
  id: string;
  name: string;
  role: AdminRole;
  site: SiteContext;
}

export interface AdminSummary {
  site: SiteContext;
  reviewPendingCount: number;
  auditLogCount: number;
  userCount: number;
  contentCount: number;
}

export interface AdminListQuery {
  site: SiteContext;
  keyword?: string;
  status?: string;
  cursor?: string;
  limit?: number;
}

export interface SiteConfigRecord {
  id: string;
  site: SiteContext;
  key: string;
  value: Record<string, unknown>;
  updatedAt: string;
}

export interface UpdateSiteConfigRequest {
  value: Record<string, unknown>;
}

export interface AuditLogRecord {
  id: string;
  actorId: string | null;
  site: SiteContext;
  targetType: string;
  targetId: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminUserRecord {
  id: string;
  username: string;
  email: string;
  name: string;
  role: 'user' | 'editor' | 'reviewer' | 'operator' | 'admin';
  site: SiteContext;
  emailVerified: boolean;
  disabled: boolean;
  createdAt: string;
}

export interface UpdateAdminUserRoleRequest {
  role: 'user' | 'editor' | 'reviewer' | 'operator' | 'admin';
}

export interface UpdateAdminUserStatusRequest {
  disabled: boolean;
}

export interface AdminContentRecord {
  id: string;
  site: SiteContext;
  type: 'entry' | 'post' | 'resource' | 'collection' | 'guide' | 'update';
  title: string;
  authorId: string;
  status: string;
  createdAt: string;
}

export interface AdminEntryDetail {
  id: string;
  slug: string;
  title: string;
  content: string;
  status: string;
  authorId: string;
  spaceId: string;
  spaceSlug: string;
  spaceTitle: string;
  helpfulCount: number;
  changedCount: number;
  readCount: number;
  favoriteCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminContentQualitySummary {
  entries: {
    byStatus: Record<string, number>;
    bySpace: Record<string, number>;
    avgHelpfulCount: number;
  };
  directory: {
    byType: Record<string, number>;
    byStatus: Record<string, number>;
    avgVersionCount: number;
  };
}

export interface FeatureFlagRecord {
  id: string;
  site: string;
  key: string;
  enabled: boolean;
  description: string | null;
  updatedAt: string;
}
