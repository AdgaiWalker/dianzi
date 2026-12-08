import {
  normalizeWorkspaceId,
  type CreateContentCommentRequest,
  type CreateContentRequest,
  type CreatePlanRequest,
  type DirectoryContentType,
  type DirectoryFavoriteRecord,
  type ExportFormat,
  type PlanFeedbackRequest,
  type PlanRecord,
  type UpdateContentRequest,
  type WorkspaceId,
} from "@dianzi/shared";
import type { AuthTokenPayload } from "../../lib/auth";
import { findSiteProfileByAccount } from "../identity/repository";
import {
  createContentComment,
  createContentRecord,
  createContentVersion,
  createDirectoryFavorite,
  createDirectoryModerationTask,
  createPlan,
  deleteDirectoryFavorite,
  deletePlan,
  getContentRecordById,
  getDirectoryModuleStatus as getModuleStatusFromRepo,
  getLatestVersionNumber,
  getOwnedContentRecordById,
  getPlan,
  getPublishedContentRecordByIdOrSlug,
  getPublishedDirectoryItem,
  getUserDirectoryStats,
  likeContentRecord,
  listAllContent,
  listContentComments,
  listContentVersions,
  listDirectoryFavorites,
  listMyContentRecords,
  listPlans,
  listPublishedDirectoryItems,
  recordPlanExport,
  recordPlanFeedback,
  searchDirectoryContent,
  toDirectoryContentRecord,
  unlikeContentRecord,
  updateContentRecord,
} from "./repository";

const VALID_CONTENT_TYPES: readonly DirectoryContentType[] = ["resource", "collection", "guide", "update"];

export function getDirectoryModuleStatus() {
  return getModuleStatusFromRepo();
}

export const directoryContentService = {
  listItems: listPublishedDirectoryItems,
  getItem: getPublishedDirectoryItem,
  search: searchDirectoryContent,
};

export async function submitPlan(site: WorkspaceId, actor: AuthTokenPayload, input: CreatePlanRequest) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const validation = validatePlanInput(input);
  if (validation) return resultError("VALIDATION_ERROR", validation, 400);

  const plan = await createPlan(site, actorId, {
    title: input.title.trim(),
    targetGoal: input.targetGoal.trim(),
    itemIds: input.itemIds.map((item) => item.trim()).filter(Boolean),
    content: input.content.trim(),
  });
  if (!plan) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，方案保存失败", 503);

  return resultOk(plan);
}

export async function readPlans(site: WorkspaceId, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  return resultOk({ items: await listPlans(site, actorId) });
}

export async function readDirectoryFavorites(site: WorkspaceId, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  return resultOk({ items: await listDirectoryFavorites(actorId) });
}

export async function readUserStats(site: WorkspaceId, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const stats = await getUserDirectoryStats(site, actorId);
  if (!stats) return resultError("DATABASE_UNAVAILABLE", "统计服务暂不可用", 503);
  return resultOk(stats);
}

export async function likeContent(site: WorkspaceId, idOrSlug: string, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const record = await getPublishedContentRecordByIdOrSlug(site, idOrSlug);
  if (!record) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);

  const state = await likeContentRecord(record.id, actorId);
  if (!state) return resultError("DATABASE_UNAVAILABLE", "点赞服务暂不可用", 503);
  return resultOk({ contentId: record.slug, liked: state.liked, likeCount: state.likeCount });
}

export async function unlikeContent(site: WorkspaceId, idOrSlug: string, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const record = await getPublishedContentRecordByIdOrSlug(site, idOrSlug);
  if (!record) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);

  const state = await unlikeContentRecord(record.id, actorId);
  if (!state) return resultError("DATABASE_UNAVAILABLE", "点赞服务暂不可用", 503);
  return resultOk({ contentId: record.slug, liked: state.liked, likeCount: state.likeCount });
}

export async function readContentComments(site: WorkspaceId, idOrSlug: string) {
  const record = await getPublishedContentRecordByIdOrSlug(site, idOrSlug);
  if (!record) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);
  return resultOk({ items: await listContentComments(record.id) });
}

export async function submitContentComment(
  site: WorkspaceId,
  idOrSlug: string,
  actor: AuthTokenPayload,
  input: CreateContentCommentRequest,
) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);
  const content = input.content?.trim();
  if (!content) return resultError("VALIDATION_ERROR", "请填写评论内容", 400);
  if (content.length > 1000) return resultError("VALIDATION_ERROR", "评论不能超过 1000 字", 400);

  const record = await getPublishedContentRecordByIdOrSlug(site, idOrSlug);
  if (!record) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);

  const comment = await createContentComment(record.id, actorId, content);
  if (!comment) return resultError("DATABASE_UNAVAILABLE", "评论发布失败", 503);
  return resultOk({ comment });
}

export async function addDirectoryFavorite(
  site: WorkspaceId,
  actor: AuthTokenPayload,
  input: Pick<DirectoryFavoriteRecord, "targetType" | "targetId">,
) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const validation = validateFavoriteInput(input);
  if (validation) return resultError("VALIDATION_ERROR", validation, 400);

  const favorite = await createDirectoryFavorite(actorId, input.targetType, input.targetId.trim());
  if (!favorite) return resultError("DATABASE_UNAVAILABLE", "收藏服务暂不可用", 503);
  return resultOk(favorite);
}

export async function removeDirectoryFavorite(
  site: WorkspaceId,
  actor: AuthTokenPayload,
  input: Pick<DirectoryFavoriteRecord, "targetType" | "targetId">,
) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const validation = validateFavoriteInput(input);
  if (validation) return resultError("VALIDATION_ERROR", validation, 400);

  const deleted = await deleteDirectoryFavorite(actorId, input.targetType, input.targetId.trim());
  if (deleted === null) return resultError("DATABASE_UNAVAILABLE", "收藏服务暂不可用", 503);
  return resultOk({ deleted: true });
}

export async function readPlan(site: WorkspaceId, actor: AuthTokenPayload, id: number) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const plan = await getPlan(site, actorId, id);
  if (!plan) return resultError("PLAN_NOT_FOUND", "方案不存在或无权访问", 404);
  return resultOk(plan);
}

export async function removePlan(site: WorkspaceId, actor: AuthTokenPayload, id: number) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const deleted = await deletePlan(site, actorId, id);
  if (deleted === null) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，方案删除失败", 503);
  if (!deleted) return resultError("PLAN_NOT_FOUND", "方案不存在或无权访问", 404);
  return resultOk({ deleted: true });
}

export async function exportPlan(site: WorkspaceId, actor: AuthTokenPayload, id: number, format: ExportFormat) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const plan = await recordPlanExport(site, actorId, id, format);
  if (!plan) return resultError("PLAN_NOT_FOUND", "方案不存在或无权访问", 404);

  return resultOk({
    filename: `${sanitizeFilename(plan.title)}.${format}`,
    content: formatPlan(plan, format),
    contentType: format === "csv" ? "text/csv; charset=utf-8" : "text/plain; charset=utf-8",
  });
}

export async function submitPlanFeedback(
  site: WorkspaceId,
  actor: AuthTokenPayload,
  id: number,
  input: PlanFeedbackRequest,
) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);
  if (typeof input.helpful !== "boolean") return resultError("VALIDATION_ERROR", "请选择反馈结果", 400);

  const feedback = await recordPlanFeedback(site, actorId, id, input);
  if (!feedback) return resultError("PLAN_NOT_FOUND", "方案不存在或无权访问", 404);
  return resultOk({ feedback });
}

export async function readMyContent(site: WorkspaceId, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  return resultOk({ items: await listMyContentRecords(site, actorId) });
}

export async function readMyContentDetail(site: WorkspaceId, id: number, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const record = await getOwnedContentRecordById(actorId, id);
  if (!record) return resultError("CONTENT_NOT_FOUND", "内容不存在或无权访问", 404);
  return resultOk(record);
}

export async function createContent(site: WorkspaceId, input: CreateContentRequest, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const validation = validateContentInput(input);
  if (validation) return resultError("VALIDATION_ERROR", validation, 400);

  const record = await createContentRecord({
    site,
    contentType: input.contentType,
    slug: resolveContentSlug(input),
    title: input.title.trim(),
    summary: input.summary.trim(),
    body: input.body,
    category: input.category?.trim() || "general",
    metadata: input.metadata ?? {},
    status: "draft",
    ownerId: actorId,
  });
  if (!record) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，内容创建失败", 503);

  await createContentVersion({
    contentRecordId: record.id,
    version: 1,
    snapshot: {
      title: record.title,
      summary: record.summary,
      body: record.body,
      category: record.category,
      metadata: record.metadata,
    },
    editorId: actorId,
  });

  return resultOk(toDirectoryContentRecord(record));
}

export async function updateContent(
  site: WorkspaceId,
  id: number,
  input: UpdateContentRequest,
  actor: AuthTokenPayload,
) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const existing = await getContentRecordById(id);
  if (!existing) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);
  if (existing.ownerId !== actorId && actor.role !== "operator" && actor.role !== "admin") {
    return resultError("FORBIDDEN", "无权编辑该内容", 403);
  }
  if (existing.status === "published") {
    return resultError("VALIDATION_ERROR", "已发布的内容不能直接编辑，请先撤回", 400);
  }

  const result = await updateContentRecord(id, input);
  if (!result) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，内容更新失败", 503);

  const currentVersion = await getLatestVersionNumber(id);
  await createContentVersion({
    contentRecordId: id,
    version: currentVersion + 1,
    snapshot: {
      title: result.after.title,
      summary: result.after.summary,
      body: result.after.body,
      category: result.after.category,
      metadata: result.after.metadata,
    },
    editorId: actorId,
  });

  return resultOk(toDirectoryContentRecord(result.after));
}

export async function submitContentForReview(site: WorkspaceId, id: number, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const existing = await getContentRecordById(id);
  if (!existing) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);
  if (existing.ownerId !== actorId && actor.role !== "operator" && actor.role !== "admin") {
    return resultError("FORBIDDEN", "无权提交该内容", 403);
  }
  if (existing.status !== "draft" && existing.status !== "rejected") {
    return resultError("VALIDATION_ERROR", "当前状态不能提交审核", 400);
  }

  const result = await updateContentRecord(id, { status: "pending" });
  if (!result) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，状态更新失败", 503);

  await createDirectoryModerationTask({
    site: existing.site,
    type: "content_review",
    targetType: "content_record",
    targetId: String(id),
    title: existing.title,
    reason: "作者提交审核",
  });

  return resultOk(toDirectoryContentRecord(result.after));
}

export async function adminListContent(site: string | null, contentType?: string, status?: string) {
  const rows = await listAllContent(site, contentType, status);
  return resultOk({ items: rows.map(toDirectoryContentRecord) });
}

export async function adminGetContent(id: number) {
  const record = await getContentRecordById(id);
  if (!record) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);

  const versions = await listContentVersions(id);
  return resultOk({
    record: toDirectoryContentRecord(record),
    versions: versions.map((v) => ({
      id: v.id,
      version: v.version,
      snapshot: v.snapshot,
      editorId: v.editorId === null ? null : String(v.editorId),
      createdAt: v.createdAt.toISOString(),
    })),
  });
}

export async function adminCreateContent(site: WorkspaceId, input: CreateContentRequest, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const validation = validateContentInput(input);
  if (validation) return resultError("VALIDATION_ERROR", validation, 400);

  const record = await createContentRecord({
    site,
    contentType: input.contentType,
    slug: resolveContentSlug(input),
    title: input.title.trim(),
    summary: input.summary.trim(),
    body: input.body,
    category: input.category?.trim() || "general",
    metadata: input.metadata ?? {},
    status: "draft",
    ownerId: actorId,
  });
  if (!record) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，内容创建失败", 503);

  await createContentVersion({
    contentRecordId: record.id,
    version: 1,
    snapshot: {
      title: record.title,
      summary: record.summary,
      body: record.body,
      category: record.category,
      metadata: record.metadata,
    },
    editorId: actorId,
  });

  return resultOk(toDirectoryContentRecord(record));
}

export async function adminUpdateContent(
  site: WorkspaceId,
  id: number,
  input: UpdateContentRequest,
  actor: AuthTokenPayload,
) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const existing = await getContentRecordById(id);
  if (!existing) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);

  const result = await updateContentRecord(id, input);
  if (!result) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，内容更新失败", 503);

  const currentVersion = await getLatestVersionNumber(id);
  await createContentVersion({
    contentRecordId: id,
    version: currentVersion + 1,
    snapshot: {
      title: result.after.title,
      summary: result.after.summary,
      body: result.after.body,
      category: result.after.category,
      metadata: result.after.metadata,
    },
    editorId: actorId,
  });

  return resultOk(toDirectoryContentRecord(result.after));
}

export async function adminSubmitContentForReview(site: WorkspaceId, id: number, actor: AuthTokenPayload) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const existing = await getContentRecordById(id);
  if (!existing) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);
  if (existing.status !== "draft" && existing.status !== "rejected") {
    return resultError("VALIDATION_ERROR", "当前状态不能提交审核", 400);
  }

  const result = await updateContentRecord(id, { status: "pending" });
  if (!result) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，状态更新失败", 503);

  await createDirectoryModerationTask({
    site: existing.site,
    type: "content_review",
    targetType: "content_record",
    targetId: String(id),
    title: existing.title,
    reason: "管理员提交审核",
  });

  return resultOk(toDirectoryContentRecord(result.after));
}

export async function adminUpdateContentStatus(
  site: WorkspaceId,
  id: number,
  status: string,
  actor: AuthTokenPayload,
) {
  const actorId = await resolveActor(site, actor);
  if (!actorId) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const validStatuses = ["draft", "pending", "published", "archived", "rejected"];
  if (!validStatuses.includes(status)) {
    return resultError("VALIDATION_ERROR", "状态值不正确", 400);
  }

  const existing = await getContentRecordById(id);
  if (!existing) return resultError("CONTENT_NOT_FOUND", "内容不存在", 404);

  const result = await updateContentRecord(id, { status });
  if (!result) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，状态更新失败", 503);

  return resultOk(toDirectoryContentRecord(result.after));
}

async function resolveActor(site: WorkspaceId, actor: AuthTokenPayload) {
  const safeSite = normalizeWorkspaceId(site);
  const accountId = Number(actor.accountId);
  if (Number.isInteger(accountId)) {
    const profile = await findSiteProfileByAccount(accountId, safeSite);
    if (profile) return profile.id;
  }

  const actorId = Number(actor.sub);
  return Number.isInteger(actorId) ? actorId : null;
}

function validateContentInput(input: CreateContentRequest) {
  if (!input.contentType?.trim()) return "请填写内容类型";
  if (!VALID_CONTENT_TYPES.includes(input.contentType)) return "内容类型不正确";
  if (!input.title?.trim()) return "请填写标题";
  if (!input.summary?.trim()) return "请填写摘要";
  if (!input.body?.trim()) return "请填写正文";
  return null;
}

function resolveContentSlug(input: CreateContentRequest) {
  if (input.slug?.trim()) return input.slug.trim();
  const titlePart = input.title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${input.contentType}-${titlePart || "content"}-${Date.now()}`;
}

function validatePlanInput(input: CreatePlanRequest) {
  if (!input.title?.trim()) return "请填写方案标题";
  if (!input.targetGoal?.trim()) return "请填写目标";
  if (!input.content?.trim()) return "请填写方案内容";
  if (!Array.isArray(input.itemIds)) return "关联项列表格式不正确";
  return null;
}

function validateFavoriteInput(input: Pick<DirectoryFavoriteRecord, "targetType" | "targetId">) {
  if (!VALID_CONTENT_TYPES.includes(input.targetType)) {
    return "收藏类型不正确";
  }
  if (!input.targetId?.trim()) return "收藏对象不能为空";
  return null;
}

function formatPlan(plan: PlanRecord, format: ExportFormat) {
  if (format === "csv") {
    const rows = [
      ["字段", "内容"],
      ["标题", plan.title],
      ["目标", plan.targetGoal],
      ["关联项", plan.itemIds.join(" / ")],
      ["方案", plan.content],
      ["创建时间", plan.createdAt],
    ];
    return rows.map((row) => row.map(csvCell).join(",")).join("\n");
  }

  if (format === "txt") {
    return [
      plan.title,
      "",
      `目标：${plan.targetGoal}`,
      `关联项：${plan.itemIds.length ? plan.itemIds.join(" / ") : "未指定"}`,
      "",
      plan.content,
    ].join("\n");
  }

  return [
    `# ${plan.title}`,
    "",
    `> 目标：${plan.targetGoal}`,
    "",
    plan.itemIds.length ? `关联项：${plan.itemIds.join(" / ")}` : "关联项：未指定",
    "",
    plan.content,
  ].join("\n");
}

function csvCell(value: string) {
  return `"${value.replace(/"/g, '""')}"`;
}

function sanitizeFilename(value: string) {
  return value.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) || "dianzi-plan";
}

interface Result<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    status: 400 | 401 | 403 | 404 | 503;
  };
}

function resultOk<T>(data: T): Result<T> {
  return { ok: true, data };
}

function resultError(
  code: string,
  message: string,
  status: 400 | 401 | 403 | 404 | 503,
): Result<never> {
  return { ok: false, error: { code, message, status } };
}
