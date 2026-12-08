import type { VerificationStatus } from './types';

export interface CreateSpaceRequest {
  slug: string;
  title: string;
  description: string;
  category: string;
}

export type SpaceSearchMode = 'exact' | 'partial' | 'empty';

export interface SpaceSearchHit {
  id: string;
  type: 'entry' | 'post' | 'space';
  title: string;
  summary: string;
  snippet: string;
  highlights: string[];
}

export interface SpaceSearchStateResponse {
  query: string;
  mode: SpaceSearchMode;
  total: number;
  hits: SpaceSearchHit[];
}

export interface EntryFeedbackResponse {
  entryId: string;
  helpfulCount?: number;
  changedCount?: number;
  confirmedAt?: string;
  feedback?: {
    id: string;
    entryId: string;
    note: string;
    createdAt: string;
  };
}

export interface PostReplyRequest {
  content: string;
}

export interface PostStatusResponse {
  postId: string;
  status: 'open' | 'solved';
  updatedAt: string;
}

export interface SpaceClaimScanRequest {
  candidateUserId?: string;
  olderThanDays?: number;
  limit?: number;
}

export interface SpaceClaimScanItem {
  taskId: string;
  spaceId: string;
  spaceSlug: string;
  spaceTitle: string;
  currentOwnerId: string;
  candidateUserId: string;
  lastActiveAt: string;
}

export interface SpaceClaimScanResponse {
  items: SpaceClaimScanItem[];
  createdCount: number;
  skippedCount: number;
}

export interface MemberVerificationRecord {
  status: VerificationStatus;
  fields: Record<string, string>;
  submittedAt?: string;
  reviewedAt?: string;
  rejectReason?: string;
}

export interface SubmitVerificationRequest {
  fields: Record<string, string>;
}
