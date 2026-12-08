import type {
  DirectoryCategory,
  DirectoryCollection,
  DirectoryGuide,
  DirectoryResource,
  ExportFormat,
} from './types';

export type DirectoryContentType = 'resource' | 'collection' | 'guide' | 'update';
export type DirectoryContentStatus = 'draft' | 'pending' | 'published' | 'rejected' | 'archived';

export interface DirectoryContentRecord {
  id: string;
  site: string;
  slug: string;
  contentType: DirectoryContentType;
  title: string;
  summary: string;
  body: string;
  category: DirectoryCategory | null;
  metadata: Record<string, unknown>;
  status: DirectoryContentStatus;
  ownerId: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DirectoryContentListResponse<T = DirectoryContentRecord> {
  items: T[];
}

export type DirectoryResourceDetail = DirectoryResource & {
  slug: string;
  markdown: string;
};

export type DirectoryCollectionDetail = DirectoryCollection & {
  slug: string;
  markdown: string;
};

export type DirectoryGuideDetail = DirectoryGuide & {
  slug: string;
};

export interface DirectoryUpdateRecord {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body?: string;
  category: DirectoryCategory;
  source: string;
  publishedAt: string;
  url?: string;
}

export interface UserDirectoryStats {
  planCount: number;
  favoriteCount: number;
  contentCount: number;
}

export interface ContentLikeResponse {
  contentId: string;
  liked: boolean;
  likeCount: number;
}

export interface ContentCommentRecord {
  id: string;
  contentId: string;
  userId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface ContentCommentListResponse {
  items: ContentCommentRecord[];
}

export interface CreateContentCommentRequest {
  content: string;
}

export type ContentVerification = 'official' | 'verified' | 'community';

export interface PlanRecord {
  id: string;
  userId: string;
  title: string;
  targetGoal: string;
  itemIds: string[];
  content: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CreatePlanRequest {
  title: string;
  targetGoal: string;
  itemIds: string[];
  content: string;
}

export interface GeneratePlanRequest {
  targetGoal: string;
  selectedItemIds?: string[];
  save?: boolean;
}

export interface GeneratedPlanResponse {
  mode: 'ai' | 'demo';
  fallbackReason: string;
  plan: PlanRecord;
  recommendedItemIds: string[];
  quotaRemaining: number | null;
}

export interface PlanExportRequest {
  planId: string;
  format: ExportFormat;
}

export interface PlanFeedbackRequest {
  helpful: boolean;
  note?: string;
}

export interface DirectoryFavoriteRecord {
  id: string;
  targetType: DirectoryContentType;
  targetId: string;
  createdAt: string;
}

export interface DirectoryFavoriteListResponse {
  items: DirectoryFavoriteRecord[];
}

export interface PlanListResponse {
  items: PlanRecord[];
}

export interface ContentVersion {
  id: number;
  contentRecordId: number;
  version: number;
  snapshot: Record<string, unknown>;
  editorId: number | null;
  createdAt: string;
}

export interface CreateContentRequest {
  contentType: DirectoryContentType;
  slug?: string;
  title: string;
  summary: string;
  body: string;
  category?: DirectoryCategory;
  metadata?: Record<string, unknown>;
}

export interface UpdateContentRequest {
  title?: string;
  summary?: string;
  body?: string;
  category?: DirectoryCategory;
  metadata?: Record<string, unknown>;
  status?: DirectoryContentStatus;
}
