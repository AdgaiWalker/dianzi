import {
  DEFAULT_WORKSPACE_ID,
  WORKSPACE_HEADER,
  normalizeFrameworkConfig,
  type AccountDeletionRequestRecord,
  type AdminContentQualitySummary,
  type AdminContentRecord,
  type AdminEntryDetail,
  type AdminSummary,
  type AdminUserRecord,
  type AnalyticsMetric,
  type AuditLogRecord,
  type BehaviorEventRecord,
  type CreateContentRequest,
  type CreateLegalDocumentRequest,
  type DataExportResponse,
  type DirectoryContentRecord,
  type FeatureFlagRecord,
  type FrameworkConfig,
  type IdentitySession,
  type LegalDocumentRecord,
  type LegalDocumentStatus,
  type ModerationTaskRecord,
  type PaymentOrderRecord,
  type QuotaRecord,
  type SiteConfigRecord,
  type SiteContext,
  type UpdateAdminUserRoleRequest,
  type UpdateAdminUserStatusRequest,
  type UpdateContentRequest,
  type UpdateSiteConfigRequest,
  type WorkspaceId,
} from "@dianzi/shared";

interface ApiResponse<T> {
  ok?: boolean;
  data?: T;
  error?: string | { message?: string };
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

const baseURL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export interface DirectoryContentDetail {
  record: DirectoryContentRecord;
  versions: Array<{
    id: number;
    version: number;
    snapshot: unknown;
    editorId: string | number | null;
    createdAt: string;
  }>;
}

export async function requestApi<T>(path: string, site: SiteContext, token: string, options: RequestOptions = {}) {
  const response = await fetch(`${baseURL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      [WORKSPACE_HEADER]: site,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
  const body = (await response.json().catch(() => null)) as ApiResponse<T> | null;

  if (!response.ok || body?.ok === false) {
    const message = typeof body?.error === "string" ? body.error : body?.error?.message;
    throw new Error(message || "后台接口请求失败，请稍后重试");
  }

  return (body?.data ?? body) as T;
}

export function getFrameworkConfig(site: SiteContext = DEFAULT_WORKSPACE_ID, signal?: AbortSignal) {
  return requestApi<FrameworkConfig>("/api/framework/config", site, "", { signal }).then((config) =>
    normalizeFrameworkConfig(config),
  );
}

export function updateFrameworkConfig(
  site: SiteContext,
  token: string,
  config: Partial<FrameworkConfig>,
  signal?: AbortSignal,
) {
  return requestApi<FrameworkConfig>("/api/admin/framework-config", site, token, {
    method: "PUT",
    body: config,
    signal,
  }).then((next) => normalizeFrameworkConfig(next));
}

export function loginAdmin(
  account: string,
  password: string,
  site: WorkspaceId,
  signal?: AbortSignal,
) {
  return requestApi<IdentitySession>("/api/identity/login", site, "", {
    method: "POST",
    body: { account, password, site },
    signal,
  });
}

export function getAdminSummary(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<AdminSummary>("/api/admin/summary", site, token, { signal });
}

export function getReviewTasks(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: ModerationTaskRecord[] }>("/api/moderation/tasks", site, token, { signal });
}

export function getReviewTask(site: SiteContext, token: string, id: string, signal?: AbortSignal) {
  return requestApi<ModerationTaskRecord>(`/api/moderation/tasks/${id}`, site, token, { signal });
}

export function updateReviewTaskStatus(
  site: SiteContext,
  token: string,
  id: string,
  status: ModerationTaskRecord["status"],
  signal?: AbortSignal,
) {
  return requestApi<ModerationTaskRecord>(`/api/moderation/tasks/${id}/status`, site, token, {
    method: "PATCH",
    body: { status },
    signal,
  });
}

export function getAuditLogs(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: AuditLogRecord[] }>("/api/admin/audit-logs", site, token, { signal });
}

export function getSiteConfigs(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: SiteConfigRecord[] }>("/api/admin/site-configs", site, token, { signal });
}

export function updateSiteConfig(
  site: SiteContext,
  token: string,
  id: string,
  body: UpdateSiteConfigRequest,
  signal?: AbortSignal,
) {
  return requestApi<SiteConfigRecord>(`/api/admin/site-configs/${id}`, site, token, {
    method: "PATCH",
    body,
    signal,
  });
}

export function getAdminUsers(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: AdminUserRecord[] }>("/api/admin/users", site, token, { signal });
}

export function updateAdminUserRole(
  site: SiteContext,
  token: string,
  id: string,
  body: UpdateAdminUserRoleRequest,
  signal?: AbortSignal,
) {
  return requestApi<AdminUserRecord>(`/api/admin/users/${id}/role`, site, token, {
    method: "PATCH",
    body,
    signal,
  });
}

export function updateAdminUserStatus(
  site: SiteContext,
  token: string,
  id: string,
  body: UpdateAdminUserStatusRequest,
  signal?: AbortSignal,
) {
  return requestApi<AdminUserRecord>(`/api/admin/users/${id}/status`, site, token, {
    method: "PATCH",
    body,
    signal,
  });
}

export function getAdminContent(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: AdminContentRecord[] }>("/api/admin/content", site, token, { signal });
}

export function getDirectoryContent(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: DirectoryContentRecord[] }>("/api/admin/directory/content", site, token, {
    signal,
  }).then((response) => ({
    items: (response.items ?? []).map(toAdminContentRecord),
  }));
}

export function getDirectoryContentDetail(site: SiteContext, token: string, id: string, signal?: AbortSignal) {
  return requestApi<DirectoryContentDetail>(`/api/admin/directory/content/${id}`, site, token, { signal });
}

export function updateDirectoryContentStatus(
  site: SiteContext,
  token: string,
  id: string,
  status: string,
  signal?: AbortSignal,
) {
  return requestApi<AdminContentRecord>(`/api/admin/directory/content/${id}/status`, site, token, {
    method: "PATCH",
    body: { status },
    signal,
  });
}

export function createDirectoryContent(site: SiteContext, token: string, body: CreateContentRequest) {
  return requestApi<DirectoryContentRecord>("/api/admin/directory/content", site, token, {
    method: "POST",
    body,
  });
}

export function updateDirectoryContent(
  site: SiteContext,
  token: string,
  id: string,
  body: UpdateContentRequest,
) {
  return requestApi<DirectoryContentRecord>(`/api/admin/directory/content/${id}`, site, token, {
    method: "PATCH",
    body,
  });
}

export function submitDirectoryContent(site: SiteContext, token: string, id: string) {
  return requestApi<DirectoryContentRecord>(`/api/admin/directory/content/${id}/submit`, site, token, {
    method: "POST",
  });
}

export function getAnalyticsMetrics(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: AnalyticsMetric[] }>("/api/analytics/metrics", site, token, { signal });
}

export function getAnalyticsEvents(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: BehaviorEventRecord[] }>("/api/analytics/events", site, token, { signal });
}

export function getBillingOverview(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ quotas: QuotaRecord[]; orders: PaymentOrderRecord[] }>("/api/billing/admin/overview", site, token, {
    signal,
  });
}

export function confirmPaymentOrder(site: SiteContext, token: string, id: string, signal?: AbortSignal) {
  return requestApi<{ order: PaymentOrderRecord; quota: QuotaRecord }>(`/api/billing/admin/orders/${id}/confirm`, site, token, {
    method: "POST",
    signal,
  });
}

export interface EmailDeliveryRecord {
  id: string;
  to: string;
  subject: string;
  status: string;
  createdAt: string;
}

export function getEmailDeliveries(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ deliveries: EmailDeliveryRecord[] }>("/api/notification/email-deliveries", site, token, {
    signal,
  });
}

export type DeletionRequest = AccountDeletionRequestRecord;

export function getDeletionRequests(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: DeletionRequest[] }>("/api/compliance/account-deletions", site, token, { signal });
}

export function processDeletionRequest(
  site: SiteContext,
  token: string,
  id: string,
  status: DeletionRequest["status"],
  signal?: AbortSignal,
) {
  return requestApi<DeletionRequest>(`/api/compliance/account-deletions/${id}/status`, site, token, {
    method: "PATCH",
    body: { status },
    signal,
  });
}

export function exportUserDataForAdmin(site: SiteContext, token: string, userId: string, signal?: AbortSignal) {
  return requestApi<DataExportResponse>(`/api/compliance/admin/data-export/${userId}`, site, token, { signal });
}

export function getLegalDocuments(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: LegalDocumentRecord[] }>("/api/compliance/legal-documents", site, token, { signal });
}

export function createLegalDocument(
  site: SiteContext,
  token: string,
  body: CreateLegalDocumentRequest,
  signal?: AbortSignal,
) {
  return requestApi<LegalDocumentRecord>("/api/compliance/admin/legal-documents", site, token, {
    method: "POST",
    body,
    signal,
  });
}

export function updateLegalDocumentStatus(
  site: SiteContext,
  token: string,
  id: string,
  status: LegalDocumentStatus,
  signal?: AbortSignal,
) {
  return requestApi<LegalDocumentRecord>(`/api/compliance/admin/legal-documents/${id}/status`, site, token, {
    method: "PATCH",
    body: { status },
    signal,
  });
}

export type FeatureFlag = FeatureFlagRecord;

export function getFeatureFlags(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ workspace?: string; items: FeatureFlag[] }>(
    `/api/platform/feature-flags?workspace=${encodeURIComponent(site)}`,
    site,
    token,
    { signal },
  );
}

export interface SearchGap {
  query: string;
  missedCount?: number;
  count?: number;
  lastMissedAt?: string;
  lastSearchedAt?: string;
}

export function getSearchGaps(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: SearchGap[] }>("/api/search/gaps", site, token, { signal });
}

export interface AiCallLog {
  id: string;
  site: string;
  endpoint: string;
  mode: "ai" | "demo";
  fallbackReason: string | null;
  latency: number;
  createdAt: string;
}

export function getAiCallLogs(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: AiCallLog[] }>("/api/ai-gateway/logs", site, token, { signal });
}

export function getAdminEntryDetail(site: SiteContext, token: string, id: string, signal?: AbortSignal) {
  return requestApi<AdminEntryDetail>(`/api/admin/entries/${id}`, site, token, { signal });
}

export type ContentQualityReport = AdminContentQualitySummary;

export function getContentQualityReport(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<ContentQualityReport>("/api/admin/content-quality", site, token, { signal });
}

function toAdminContentRecord(item: DirectoryContentRecord): AdminContentRecord {
  return {
    id: item.id,
    site: item.site,
    type: item.contentType,
    title: item.title,
    authorId: item.ownerId ?? "未知",
    status: item.status,
    createdAt: item.createdAt,
  };
}
