export interface SpaceSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  iconName: string;
  category: string;
  entryCount: number;
  helpfulCount: number;
  favoriteCount: number;
  recentActiveAt: string;
  maintainer: {
    id: string;
    name: string;
  };
}

export interface EntrySummary {
  id: string;
  slug: string;
  spaceId: string;
  parentId: string | null;
  title: string;
  summary: string;
  helpfulCount: number;
  changedCount: number;
  readCount: number;
  favoriteCount: number;
  confirmedAt: string | null;
  updatedAt: string;
}

export interface ChangeFeedback {
  id: string;
  entryId: string;
  note: string;
  createdAt: string;
}

export interface EntryDetail extends EntrySummary {
  content: string;
  author: {
    id: string;
    name: string;
    helpedCount?: number;
  };
  space: {
    id: string;
    title: string;
    iconName: string;
  };
  changeNotes: ChangeFeedback[];
}

export interface PostRecord {
  id: string;
  spaceId: string;
  content: string;
  tags: string[];
  author: {
    id: string;
    name: string;
  };
  helpfulCount: number;
  replyCount: number;
  createdAt: string;
  replies?: PostReplyRecord[];
  solved?: boolean;
}

export interface PostReplyRecord {
  id: string;
  postId: string;
  content: string;
  author: {
    id: string;
    name: string;
  };
  starCount: number;
  createdAt: string;
}

export interface CreatePostInput {
  spaceId?: string;
  content: string;
  tags?: string[];
  authorName?: string;
}

export interface AuthResponse {
  token: string;
  user: {
    id: string;
    name: string;
    username: string;
    email?: string;
  };
}

export interface CreateEntryInput {
  spaceId: string;
  title: string;
  content: string;
  authorName?: string;
}

export interface EntryDraftResponse {
  reply: string;
  directions: string[];
  draft: {
    title: string;
    content: string;
  };
}

export interface PermissionResponse {
  canPost: boolean;
  canWrite: boolean;
  canCreateSpace: boolean;
}

export type FeedItem =
  | {
      id: string;
      type: 'entry';
      createdAt: string;
      entryId: string;
      spaceId: string;
      title: string;
      summary: string;
      actorName: string;
      helpfulCount: number;
    }
  | {
      id: string;
      type: 'post';
      createdAt: string;
      postId: string;
      spaceId: string;
      content: string;
      actorName: string;
      helpfulCount: number;
    }
  | {
      id: string;
      type: 'changed';
      createdAt: string;
      entryId: string;
      title: string;
      note: string;
      actorName: string;
    }
  | {
      id: string;
      type: 'ai';
      createdAt: string;
      query: string;
      answer: string;
    };

export interface FeedResponse {
  items: FeedItem[];
  hasMore: boolean;
}

export interface SearchLogRecord {
  id: string;
  site: string;
  query: string;
  resultCount: number;
  usedAi: boolean;
  createdAt: string;
}

export interface SearchResponse {
  matchStatus: 'exact' | 'partial' | 'none';
  entries: EntrySummary[];
  posts: PostRecord[];
  spaces: SpaceSummary[];
}

export interface NotificationRecord {
  id: string;
  type:
    | 'auth_invite'
    | 'feedback'
    | 'changed'
    | 'expiry'
    | 'claim'
    | 'reply'
    | 'trust'
    | 'application_result'
    | 'invite_code'
    | 'solution_feedback'
    | 'content_review_result'
    | 'quota_billing_notice';
  title: string;
  content: string;
  isRead: boolean;
  createdAt: string;
}

export interface FavoriteRecord {
  id: string;
  targetType: 'entry' | 'space';
  targetId: string;
  title: string;
  createdAt: string;
}

export interface ProfileResponse {
  user: {
    id: string;
    name: string;
    organization: string;
  };
  stats: {
    helpedCount: number;
    entryCount: number;
    favoriteCount: number;
  };
  spaces: SpaceSummary[];
  contents: Array<EntrySummary | PostRecord>;
  favorites: FavoriteRecord[];
  canCreateSpace: boolean;
}
