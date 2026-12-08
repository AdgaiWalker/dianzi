import {
  ApiError,
  buildGuardedAiPrompt,
  createReadableMessage,
  DEFAULT_FRAMEWORK_CONFIG,
  DEFAULT_WORKSPACE_ID,
  extractErrorMessage,
  getErrorMessage,
  normalizeFrameworkConfig,
  sanitizeCredentials,
  WORKSPACE_HEADER,
} from '@dianzi/shared';
import type {
  AccountDeletionRequestRecord,
  ApiEnvelope,
  CreateEntryInput,
  CreateIdeaRequest,
  CreateIdeaResponseRequest,
  CreatePostInput,
  CreateSpaceRequest,
  DataExportResponse,
  EntryDetail,
  EntryDraftResponse,
  EntrySummary,
  FeedResponse,
  FrameworkConfig,
  IdeaDetailRecord,
  IdeaReactionToggleResult,
  IdeaReactionType,
  IdeaRecord,
  IdeaResponseRecord,
  IdentityMeResponse,
  IdentitySession,
  LegalDocumentRecord,
  ListIdeasQuery,
  ListIdeasResponse,
  MemberVerificationRecord,
  ModerationTaskRecord,
  NotificationRecord,
  PasswordResetConfirmRequest,
  PasswordResetConfirmResponse,
  PasswordResetRequest,
  PasswordResetRequestResponse,
  PermissionResponse,
  PostRecord,
  PostReplyRecord,
  ProfileResponse,
  RefineIdeaResult,
  SearchResponse,
  SpaceSummary,
  SubmitVerificationRequest,
  WorkspaceCapabilityResponse,
} from '@dianzi/shared';
import { useFrameworkStore } from '@/store/useFrameworkStore';
import { trackBehaviorEvent } from './analyticsService';
import { handleExpiredSession, SESSION_EXPIRED_MESSAGE } from './authSession';

export type {
  AccountDeletionRequestRecord,
  CreateEntryInput,
  CreateIdeaRequest,
  CreateIdeaResponseRequest,
  CreatePostInput,
  CreateSpaceRequest,
  DataExportResponse,
  EntryDetail,
  EntryDraftResponse,
  EntrySummary,
  FeedResponse,
  FrameworkConfig,
  IdeaDetailRecord,
  IdeaReactionToggleResult,
  IdeaReactionType,
  IdeaRecord,
  IdeaResponseRecord,
  IdentityMeResponse,
  IdentitySession,
  LegalDocumentRecord,
  ListIdeasQuery,
  ListIdeasResponse,
  MemberVerificationRecord,
  ModerationTaskRecord,
  NotificationRecord,
  PasswordResetConfirmRequest,
  PasswordResetConfirmResponse,
  PasswordResetRequest,
  PasswordResetRequestResponse,
  PermissionResponse,
  PostRecord,
  PostReplyRecord,
  ProfileResponse,
  RefineIdeaResult,
  SearchResponse,
  SpaceSummary,
  SubmitVerificationRequest,
} from '@dianzi/shared';

type RequestOptions = RequestInit & {
  authIntent?: 'read' | 'write';
};

const baseURL = import.meta.env.VITE_API_BASE_URL ?? '';

let _tokenGetter: (() => string | null) | null = null;

export function initApi(getToken: () => string | null) {
  _tokenGetter = getToken;
}

function getToken() {
  return _tokenGetter?.() ?? null;
}

function getWorkspaceId() {
  return useFrameworkStore.getState().workspaceId || DEFAULT_WORKSPACE_ID;
}

const toReadableApiMessage = createReadableMessage({
  sessionExpired: SESSION_EXPIRED_MESSAGE,
  forbidden: '当前账号没有权限执行此操作。',
  serverError: '服务暂时不可用，请确认后端服务已启动或稍后重试。',
  networkError: '网络连接失败，请确认后端服务已启动或稍后重试。',
  defaultError: '请求失败，请稍后重试。',
  passthroughMessages: [
    '用户名、邮箱或密码不正确',
    '用户名或邮箱已被使用',
    'invalid username or password',
    'username already exists',
    'Forbidden',
  ],
});

function unwrapEnvelope<T>(payload: ApiEnvelope<T>) {
  if (!payload.ok) {
    throw new ApiError(toReadableApiMessage(payload.error?.message ?? '请求失败，请稍后重试。'), 0);
  }
  return payload.data;
}

function requestEnvelope<T>(path: string, init?: RequestOptions): Promise<T> {
  return request<ApiEnvelope<T>>(path, init).then(unwrapEnvelope);
}

async function request<T>(path: string, init?: RequestOptions): Promise<T> {
  const token = getToken();
  const workspace = getWorkspaceId();
  const { authIntent, ...requestInit } = init ?? {};
  let response: Response;

  try {
    response = await fetch(`${baseURL}${path}`, {
      ...requestInit,
      headers: {
        'Content-Type': 'application/json',
        [WORKSPACE_HEADER]: workspace,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...requestInit.headers,
      },
    });
  } catch (err) {
    const message = getErrorMessage(err, '');
    throw new ApiError(toReadableApiMessage(message), 0);
  }

  const payload = (await response.json().catch(() => null)) as T | { error?: string } | null;

  if (!response.ok) {
    const message = extractErrorMessage(payload) ?? `请求失败 (${response.status})`;
    if (response.status === 401) {
      handleExpiredSession(authIntent ?? 'read');
    }
    throw new ApiError(toReadableApiMessage(message, response.status), response.status);
  }

  return sanitizeBlockedMedia(payload) as T;
}

export const frameworkApi = {
  async getConfig(): Promise<FrameworkConfig> {
    try {
      const data = await requestEnvelope<FrameworkConfig>('/api/framework/config');
      return normalizeFrameworkConfig(data);
    } catch {
      return DEFAULT_FRAMEWORK_CONFIG;
    }
  },
};

export const identityApi = {
  register(input: { username: string; email?: string; password: string; consentVersion?: string }) {
    return requestEnvelope<IdentitySession>('/api/identity/register', {
      method: 'POST',
      body: JSON.stringify({ ...input, site: getWorkspaceId() }),
    });
  },

  login(input: { account: string; password: string }) {
    return requestEnvelope<IdentitySession>('/api/identity/login', {
      method: 'POST',
      body: JSON.stringify({ ...input, site: getWorkspaceId() }),
    });
  },

  requestPasswordReset(input: Omit<PasswordResetRequest, 'site'>) {
    return requestEnvelope<PasswordResetRequestResponse>('/api/identity/password-reset/request', {
      method: 'POST',
      body: JSON.stringify({ ...input, site: getWorkspaceId() }),
    });
  },

  confirmPasswordReset(input: PasswordResetConfirmRequest) {
    return requestEnvelope<PasswordResetConfirmResponse>('/api/identity/password-reset/confirm', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  getIdentityMe() {
    return requestEnvelope<IdentityMeResponse>('/api/identity/me');
  },
};

export const spacesApi = {
  listSpaces() {
    return withOfflineFallback(
      () => request<{ spaces: SpaceSummary[] }>('/api/spaces'),
      (offline) => offline.listSpaces(),
    );
  },

  createSpace(input: CreateSpaceRequest) {
    return requestEnvelope<SpaceSummary>('/api/spaces', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify(input),
    }).then((space) => ({ space }));
  },

  getSpace(id: string) {
    return withOfflineFallback(
      () => request<{ space: SpaceSummary; entries: EntrySummary[] }>(`/api/spaces/${encodeURIComponent(id)}`),
      (offline) => {
        const result = offline.getSpace(id);
        if (!result) throw new ApiError('空间加载失败，请稍后重试。', 0);
        return result;
      },
    ).then((result) => {
      trackBehaviorEvent('space_visit', { spaceId: id, entryCount: result.entries.length });
      return result;
    });
  },

  claimSpace(spaceId: string, reason: string) {
    return requestEnvelope<ModerationTaskRecord>('/api/moderation/tasks', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify({
        site: getWorkspaceId(),
        type: 'space_claim',
        targetType: 'space',
        targetId: spaceId,
        title: '空间认领申请',
        reason,
      }),
    }).then((task) => ({ task }));
  },
};

export const entriesApi = {
  getEntry(id: string) {
    return withOfflineFallback(
      () =>
        request<{
          entry: EntryDetail;
          previousEntryId: string | null;
          nextEntryId: string | null;
        }>(`/api/entries/${encodeURIComponent(id)}`),
      (offline) => {
        const result = offline.getEntry(id);
        if (!result) throw new ApiError('条目加载失败，请稍后重试。', 0);
        return result;
      },
    ).then((result) => {
      trackBehaviorEvent('entry_read', { entryId: result.entry.id, spaceId: result.entry.space.id });
      return result;
    });
  },

  createEntry(input: CreateEntryInput) {
    return request<{ entry: EntryDetail }>('/api/entries', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify(input),
    });
  },

  updateEntry(entryId: string, input: { title?: string; content?: string; summary?: string }) {
    return request<{ entry: EntryDetail }>(`/api/entries/${encodeURIComponent(entryId)}`, {
      method: 'PATCH',
      authIntent: 'write',
      body: JSON.stringify(input),
    });
  },

  generateEntryDraft(input: { topic: string; spaceTitle?: string; signal?: AbortSignal }) {
    type GatewayChatPayload = {
      mode?: 'ai' | 'demo';
      fallbackReason?: string;
      choices?: Array<{
        message?: {
          content?: string;
        };
      }>;
    };

    const guardedPrompt = buildGuardedAiPrompt({
      platform: 'dianzi-web',
      stage: 'write',
      context: { space: input.spaceTitle ?? '未指定' },
      instruction: `请为知识空间撰写一篇结构清晰的条目草稿。主题：${input.topic}。`,
    });

    return request<GatewayChatPayload | ApiEnvelope<GatewayChatPayload>>('/api/ai-gateway/chat', {
      method: 'POST',
      authIntent: 'write',
      signal: input.signal,
      body: JSON.stringify({
        messages: [
          {
            role: 'user',
            content: guardedPrompt,
          },
        ],
        goal: sanitizeCredentials(input.topic),
        scenario: 'write',
        max_tokens: 1000,
      }),
    }).then((raw) => {
      const result = 'ok' in raw ? unwrapEnvelope(raw) : raw;
      const content =
        result.choices?.[0]?.message?.content?.trim() || `# ${input.topic}\n\n请补充正文内容。`;
      return {
        reply:
          result.mode === 'demo'
            ? 'AI 写作当前处于演示模式，已生成基础草稿。'
            : '已生成条目草稿。',
        directions: ['核对事实与来源', '补充关键步骤与上下文', '发布前请人工审核'],
        draft: {
          title: input.topic,
          content,
        },
      } satisfies EntryDraftResponse;
    });
  },

  markEntryHelpful(entryId: string) {
    return request<{
      entryId: string;
      helpfulCount: number;
      confirmedAt: string;
    }>(`/api/entries/${encodeURIComponent(entryId)}/helpful`, {
      method: 'POST',
      authIntent: 'write',
    }).then((result) => {
      trackBehaviorEvent('feedback_helpful', { entryId, helpfulCount: result.helpfulCount });
      return result;
    });
  },

  markEntryChanged(entryId: string, note: string) {
    return request<{
      entryId: string;
      changedCount: number;
      feedback: {
        id: string;
        entryId: string;
        note: string;
        createdAt: string;
      };
    }>(`/api/entries/${encodeURIComponent(entryId)}/changed`, {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify({ note }),
    }).then((result) => {
      trackBehaviorEvent('feedback_changed', { entryId, changedCount: result.changedCount });
      return result;
    });
  },

  resolveEntryChanged(entryId: string) {
    return request<{ entryId: string; resolved: boolean }>(
      `/api/entries/${encodeURIComponent(entryId)}/resolve-changed`,
      { method: 'POST', authIntent: 'write' },
    );
  },
};

export const postsApi = {
  getSpacePosts(spaceId: string) {
    return withOfflineFallback(
      () => request<{ posts: PostRecord[] }>(`/api/spaces/${encodeURIComponent(spaceId)}/posts`),
      (offline) => offline.getSpacePosts(),
    );
  },

  createPost(input: CreatePostInput) {
    return request<{ post: PostRecord }>('/api/posts', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify(input),
    }).then((result) => {
      trackBehaviorEvent('post_created', { postId: result.post.id, spaceId: input.spaceId });
      return result;
    });
  },

  replyToPost(postId: string, content: string) {
    return request<{ reply: PostReplyRecord }>(`/api/posts/${encodeURIComponent(postId)}/replies`, {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify({ content }),
    }).then((result) => {
      trackBehaviorEvent('reply_created', { postId, replyId: result.reply.id });
      return result;
    });
  },

  updatePost(postId: string, input: { title?: string; content?: string }) {
    return request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      authIntent: 'write',
      body: JSON.stringify(input),
    });
  },

  markPostSolved(postId: string) {
    return request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(postId)}/solve`, {
      method: 'POST',
      authIntent: 'write',
    });
  },
};

export const feedApi = {
  getFeed(page: number, pageSize: number) {
    return withOfflineFallback(
      () =>
        request<FeedResponse>(
          `/api/feed?page=${encodeURIComponent(String(page))}&pageSize=${encodeURIComponent(String(pageSize))}`,
        ),
      (offline) => offline.getFeed(page, pageSize),
    );
  },
};

export const searchApi = {
  recordSearchLog(input: { query: string; resultCount: number; usedAi: boolean }) {
    return request('/api/search/logs', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  search(query: string) {
    return withOfflineFallback(
      () => request<SearchResponse>(`/api/search?q=${encodeURIComponent(query)}`),
      (offline) => offline.search(query),
    ).then((result) => {
      const resultCount = result.entries.length + result.posts.length + result.spaces.length;
      trackBehaviorEvent('search', { query, resultCount, matchStatus: result.matchStatus });
      if (result.matchStatus === 'none') {
        trackBehaviorEvent('search_no_result', { query });
      }
      return result;
    });
  },

  async searchAiStream(query: string, onDelta: (delta: string) => void, signal?: AbortSignal) {
    let response: Response;
    const workspace = getWorkspaceId();
    const guardedPrompt = buildGuardedAiPrompt({
      platform: 'dianzi-web',
      stage: 'search',
      context: { workspace },
      instruction: `请结合当前工作区知识语境回答以下问题，并在不确定时提醒人工核对本地条目：${query}`,
    });

    try {
      response = await fetch(`${baseURL}/api/ai-gateway/chat`, {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          [WORKSPACE_HEADER]: workspace,
          ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
        },
        body: JSON.stringify({
          messages: [
            {
              role: 'user',
              content: guardedPrompt,
            },
          ],
          goal: sanitizeCredentials(query),
          scenario: 'search',
          max_tokens: 800,
        }),
      });
    } catch (err) {
      if (signal?.aborted) return;
      const message = getErrorMessage(err, '');
      throw new ApiError(toReadableApiMessage(message), 0);
    }

    if (signal?.aborted) return;

    if (!response.ok || !response.body) {
      const payload = (await response.json().catch(() => null)) as unknown;
      if (response.status === 401) {
        handleExpiredSession('read');
      }
      throw new ApiError(
        toReadableApiMessage(extractErrorMessage(payload) ?? 'AI 回答生成失败', response.status),
        response.status,
      );
    }

    const payload = (await response.json()) as {
      data?: {
        choices?: Array<{ message?: { content?: string } }>;
        mode?: 'ai' | 'demo';
        fallbackReason?: string;
      };
    };
    if (signal?.aborted) return;
    if (payload.data?.mode === 'demo') {
      trackBehaviorEvent('ai_fallback', {
        query,
        fallbackReason: payload.data.fallbackReason ?? 'unknown',
      });
    }
    const text =
      payload.data?.choices?.[0]?.message?.content?.trim() ||
      'AI 回答暂不可用，请先查看本地检索结果。';
    const step = 24;
    for (let index = 0; index < text.length; index += step) {
      if (signal?.aborted) return;
      onDelta(text.slice(index, index + step));
    }
  },
};

export const profileApi = {
  getProfile() {
    return request<ProfileResponse>('/api/me/profile');
  },

  submitVerification(input: SubmitVerificationRequest) {
    return request<{ verification: MemberVerificationRecord }>('/api/me/verification', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify(input),
    });
  },

  getVerificationStatus() {
    return request<{ verification: MemberVerificationRecord | null }>('/api/me/verification');
  },
};

export const favoritesApi = {
  favorite(input: { targetType: 'entry' | 'space'; targetId: string }) {
    return request<{
      favorite: {
        id: string;
        targetType: 'entry' | 'space';
        targetId: string;
        title: string;
        createdAt: string;
      };
    }>('/api/favorites', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify(input),
    }).then((result) => {
      trackBehaviorEvent('favorite', { targetType: input.targetType, targetId: input.targetId });
      return result;
    });
  },
};

export const moderationApi = {
  reportContent(input: { targetType: 'entry' | 'post'; targetId: string; reason: string }) {
    return requestEnvelope<ModerationTaskRecord>('/api/moderation/tasks', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify({
        site: getWorkspaceId(),
        type: 'report',
        targetType: input.targetType,
        targetId: input.targetId,
        title: input.targetType === 'entry' ? '条目举报' : '讨论举报',
        reason: input.reason,
      }),
    }).then((task) => ({ task }));
  },
};

export const complianceApi = {
  listLegalDocuments(type?: 'terms' | 'privacy') {
    const query = type ? `?type=${type}` : '';
    return requestEnvelope<{ items: LegalDocumentRecord[] }>(`/api/compliance/legal-documents${query}`);
  },

  exportUserData() {
    return requestEnvelope<DataExportResponse>('/api/compliance/data-export');
  },

  requestAccountDeletion(input: { reason?: string }) {
    return requestEnvelope<AccountDeletionRequestRecord>('/api/compliance/account-deletions', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify(input),
    });
  },
};

export const platformApi = {
  getPermissions(): Promise<PermissionResponse> {
    const workspace = getWorkspaceId();
    return requestEnvelope<WorkspaceCapabilityResponse>(
      `/api/platform/capabilities?workspace=${encodeURIComponent(workspace)}`,
    ).then((capabilities) => ({
      canPost: capabilities.canPost,
      canWrite: capabilities.canWriteEntry,
      canCreateSpace: capabilities.canCreateSpace,
    }));
  },
};

export const notificationApi = {
  getNotifications() {
    return requestEnvelope<{ notifications: NotificationRecord[] }>('/api/notification/inbox');
  },

  markNotificationRead(id: string) {
    return requestEnvelope<{ notification: NotificationRecord }>(
      `/api/notification/${encodeURIComponent(id)}/read`,
      {
        method: 'POST',
        authIntent: 'write',
      },
    );
  },
};

export const ideasApi = {
  submitRawIdea(input: CreateIdeaRequest) {
    return requestEnvelope<IdeaRecord>('/api/ideas', {
      method: 'POST',
      authIntent: 'write',
      body: JSON.stringify(input),
    }).then((idea) => {
      trackBehaviorEvent('idea_created', { ideaId: idea.id, sourceType: input.sourceType });
      return idea;
    });
  },

  refineIdea(id: number, signal?: AbortSignal) {
    return requestEnvelope<RefineIdeaResult>(`/api/ideas/${encodeURIComponent(String(id))}/structure`, {
      method: 'POST',
      authIntent: 'write',
      signal,
    }).then((result) => {
      trackBehaviorEvent('idea_structured', { ideaId: id, tagCount: result.tags.length });
      return result;
    });
  },

  getIdea(id: number) {
    return requestEnvelope<IdeaDetailRecord>(`/api/ideas/${encodeURIComponent(String(id))}`);
  },

  listIdeas(params?: ListIdeasQuery) {
    const q = new URLSearchParams();
    if (params?.sort) q.set('sort', params.sort);
    if (params?.tag) q.set('tag', params.tag);
    if (params?.limit !== undefined) q.set('limit', String(params.limit));
    if (params?.offset !== undefined) q.set('offset', String(params.offset));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return requestEnvelope<ListIdeasResponse>(`/api/ideas${qs}`);
  },

  reactToIdea(id: number, type: IdeaReactionType) {
    return requestEnvelope<IdeaReactionToggleResult>(
      `/api/ideas/${encodeURIComponent(String(id))}/reactions`,
      {
        method: 'POST',
        authIntent: 'write',
        body: JSON.stringify({ reaction_type: type }),
      },
    );
  },

  respondToIdea(id: number, input: CreateIdeaResponseRequest) {
    return requestEnvelope<IdeaResponseRecord>(
      `/api/ideas/${encodeURIComponent(String(id))}/responses`,
      {
        method: 'POST',
        authIntent: 'write',
        body: JSON.stringify(input),
      },
    );
  },
};

export const api = {
  ...frameworkApi,
  ...identityApi,
  ...spacesApi,
  ...entriesApi,
  ...postsApi,
  ...feedApi,
  ...searchApi,
  ...profileApi,
  ...favoritesApi,
  ...moderationApi,
  ...complianceApi,
  ...platformApi,
  ...notificationApi,
  ...ideasApi,
};

type OfflineContent = typeof import('./offlineFrameworkContent').offlineFrameworkContent;

async function withOfflineFallback<T>(
  requester: () => Promise<T>,
  fallback: (offline: OfflineContent) => T,
): Promise<T> {
  try {
    return await requester();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      throw error;
    }
    const { offlineFrameworkContent } = await import('./offlineFrameworkContent');
    return fallback(offlineFrameworkContent);
  }
}

export function sanitizeBlockedMedia(value: unknown): unknown {
  if (typeof value === 'string') {
    return isBlockedPlaceholderImage(value) ? '/media-placeholder.svg' : value;
  }

  if (Array.isArray(value)) {
    return value.map(sanitizeBlockedMedia);
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, sanitizeBlockedMedia(entry)]),
    );
  }

  return value;
}

function isBlockedPlaceholderImage(value: string) {
  return value.includes('picsum.photos') || value.includes('fastly.picsum.photos');
}
