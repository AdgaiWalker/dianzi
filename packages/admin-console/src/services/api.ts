import type {
  AccountDeletionRequestRecord,
  AdminCampusArticleDetail,
  AdminContentRecord,
  AdminSummary,
  AdminUserRecord,
  AnalyticsMetric,
  AuditLogRecord,
  IdentitySession,
  ModerationTaskRecord,
  PaymentOrderRecord,
  QuotaRecord,
  BehaviorEventRecord,
  CompassContentRecord,
  SiteConfigRecord,
  SiteContext,
  UpdateAdminUserRoleRequest,
  UpdateAdminUserStatusRequest,
  UpdateSiteConfigRequest,
  CreateContentRequest,
  UpdateContentRequest,
  DataExportResponse,
  LegalDocumentRecord,
  CreateLegalDocumentRequest,
  LegalDocumentStatus,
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

export interface CompassContentDetail {
  record: CompassContentRecord;
  versions: Array<{ id: number; version: number; snapshot: unknown; editorId: string | null; createdAt: string }>;
}

export async function requestApi<T>(path: string, site: SiteContext, token: string, options: RequestOptions = {}) {
  const response = await fetch(`${baseURL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      "x-pangen-site": site,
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

export function loginAdmin(
  account: string,
  password: string,
  site: Exclude<SiteContext, "all">,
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

export function getCompassContent(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: CompassContentRecord[] }>("/api/compass/admin/content", site, token, { signal }).then((response) => ({
    items: response.items.map(toAdminContentRecord),
  }));
}

export function getCompassContentDetail(site: SiteContext, token: string, id: string, signal?: AbortSignal) {
  return requestApi<CompassContentDetail>(`/api/compass/admin/content/${id}`, site, token, { signal });
}

export function updateCompassContentStatus(
  site: SiteContext,
  token: string,
  id: string,
  status: string,
  signal?: AbortSignal,
) {
  return requestApi<AdminContentRecord>(`/api/compass/admin/content/${id}/status`, site, token, {
    method: "PATCH",
    body: { status },
    signal,
  });
}

export function createCompassContent(site: SiteContext, token: string, body: CreateContentRequest) {
  return requestApi<CompassContentRecord>("/api/compass/admin/content", site, token, {
    method: "POST",
    body,
  });
}

export function updateCompassContent(site: SiteContext, token: string, id: string, body: UpdateContentRequest) {
  return requestApi<CompassContentRecord>(`/api/compass/admin/content/${id}`, site, token, {
    method: "PATCH",
    body,
  });
}

export function submitCompassContent(site: SiteContext, token: string, id: string) {
  return requestApi<CompassContentRecord>(`/api/compass/admin/content/${id}/submit`, site, token, {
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
  return requestApi<{ quotas: QuotaRecord[]; orders: PaymentOrderRecord[] }>("/api/billing/admin/overview", site, token, { signal });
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
  return requestApi<{ deliveries: EmailDeliveryRecord[] }>("/api/notification/email-deliveries", site, token, { signal });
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

export function createLegalDocument(site: SiteContext, token: string, body: CreateLegalDocumentRequest, signal?: AbortSignal) {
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

export interface FeatureFlag {
  id: string;
  site: string;
  key: string;
  enabled: boolean;
  description: string | null;
  updatedAt: string;
}

export function getFeatureFlags(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: FeatureFlag[] }>(`/api/platform/feature-flags?site=${site}`, site, token, { signal });
}

export interface SearchGap {
  query: string;
  missedCount: number;
  lastMissedAt: string;
}

export function getSearchGaps(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<{ items: SearchGap[] }>("/api/campus/search/gaps", site, token, { signal });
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

export function getCampusArticleDetail(site: SiteContext, token: string, id: string, signal?: AbortSignal) {
  return requestApi<AdminCampusArticleDetail>(`/api/campus/admin/articles/${id}`, site, token, { signal });
}

export interface ContentQualityReport {
  campus: {
    articleStatusDistribution: Record<string, number>;
    knowledgeBaseDistribution: Record<string, number>;
    averageHelpfulCount: number;
  };
  compass: {
    contentTypeDistribution: Record<string, number>;
    statusDistribution: Record<string, number>;
    averageVersionCount: number;
  };
}

export function getContentQualityReport(site: SiteContext, token: string, signal?: AbortSignal) {
  return requestApi<ContentQualityReport>("/api/admin/content-quality", site, token, { signal });
}

function toAdminContentRecord(item: CompassContentRecord): AdminContentRecord {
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
