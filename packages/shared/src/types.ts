// 通用框架共享数据类型

export type DirectoryCategory = string;

export interface DirectoryResource {
  id: string;
  name: string;
  description: string;
  fullDescription: string;
  category: DirectoryCategory;
  tags: string[];
  rating: number;
  usageCount: string;
  imageUrl: string;
  url: string;
  isFavorite: boolean;
  verification?: 'official' | 'verified' | 'community';
  screenshots?: string[];
}

export interface DirectoryCollection {
  id: string;
  title: string;
  description: string;
  coverUrl: string;
  category: DirectoryCategory;
  itemCount: number;
  rating: number;
  verification?: 'official' | 'verified' | 'community';
}

export interface DirectoryGuide {
  id: string;
  collectionId?: string;
  title: string;
  summary: string;
  content: string;
  category: DirectoryCategory;
  author: string;
  authorLevel?: 'certified' | 'user';
  date: string;
  readTime: string;
  relatedResourceId?: string;
  imageUrl: string;
  isVideo: boolean;
  isFeatured: boolean;
  stats: { views: number; likes: number; comments: number };
  verification?: 'official' | 'verified' | 'community';
}

export interface FrameworkEntry {
  id: string;
  title: string;
  summary: string;
  content: string;
  coverImage: string;
  category: string;
  spaceId?: string;
  visibility?: ContentVisibility;
  workspaceId?: string;
  views: number;
  likes: number;
  publishedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface FrameworkSpace {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImage: string;
  category: string;
  entryIds: string[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar: string;
  role: 'user' | 'admin' | 'creator' | 'superadmin' | 'editor' | 'reviewer';
  isPro: boolean;
}

export interface UserPlan {
  id: string;
  title: string;
  targetGoal: string;
  itemIds: string[];
  aiAdvice: string;
  createdAt: string;
}

export type ThemeMode = 'light' | 'eye-care';
export type Language = 'zh' | 'en';
export type ExportFormat = 'md' | 'txt' | 'csv';
export type VerificationStatus = 'none' | 'pending' | 'verified' | 'rejected';
export type ContentStatus = 'draft' | 'published';
export type ContentVisibility = 'public' | 'workspace' | 'private';

export interface MemberVerification {
  status: VerificationStatus;
  fields: Record<string, string>;
  submittedAt?: string;
  reviewedAt?: string;
  rejectReason?: string;
}

export interface ContentItem {
  id: string;
  type: 'entry';
  title: string;
  summary: string;
  coverImageUrl: string;
  category: string;
  status: ContentStatus;
  visibility: ContentVisibility;
  workspaceId?: string;
  tags: string[];
  relatedResourceIds: string[];
  markdown: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  stats: { views: number; likes: number };
  folder?: string;
  sortIndex?: number;
}

export interface ContentAsset {
  id: string;
  mime: string;
  size: number;
  dataUrl: string;
  createdAt: string;
}

export interface FolderMeta {
  path: string;
  category?: string;
  sortIndex?: number;
  createdAt: string;
}

export interface AnalyticsEvent {
  id: string;
  type: 'ai_search' | 'plan_generate' | 'plan_export' | 'resource_select' | 'category_switch' | 'page_view';
  timestamp: string;
  category?: string;
  itemIds?: string[];
  metadata?: Record<string, unknown>;
}
