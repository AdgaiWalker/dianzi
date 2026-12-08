import { Hono } from "hono";
import type {
  CreateContentCommentRequest,
  CreateContentRequest,
  CreatePlanRequest,
  DirectoryContentType,
  DirectoryFavoriteRecord,
  PlanFeedbackRequest,
  UpdateContentRequest,
} from "@dianzi/shared";
import { fail, ok, readJson, sendResult } from "../../lib/http";
import { isAtLeastOperator } from "../platform/permissions";
import { authMiddleware, requireAuthUser } from "../../middleware/auth";
import { requireSiteContext, resolveConcreteWorkspace } from "../../middleware/site";
import {
  addDirectoryFavorite,
  adminCreateContent,
  adminGetContent,
  adminListContent,
  adminSubmitContentForReview,
  adminUpdateContent,
  adminUpdateContentStatus,
  createContent,
  directoryContentService,
  exportPlan,
  getDirectoryModuleStatus,
  likeContent,
  readContentComments,
  readDirectoryFavorites,
  readMyContent,
  readMyContentDetail,
  readPlan,
  readPlans,
  readUserStats,
  removeDirectoryFavorite,
  removePlan,
  submitContentComment,
  submitContentForReview,
  submitPlan,
  submitPlanFeedback,
  unlikeContent,
  updateContent,
} from "./service";

export const directoryRoute = new Hono();

directoryRoute.get("/api/directory/health", (c) => ok(c, getDirectoryModuleStatus()));

directoryRoute.get("/api/directory/items", async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const rawType = c.req.query("type");
  const type =
    rawType === "resource" || rawType === "collection" || rawType === "guide" || rawType === "update"
      ? (rawType as DirectoryContentType)
      : undefined;
  return ok(c, { items: await directoryContentService.listItems(workspace, type) });
});

directoryRoute.get("/api/directory/items/:id", async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const item = await directoryContentService.getItem(workspace, c.req.param("id"));
  if (!item) return fail(c, 404, "ITEM_NOT_FOUND", "目录条目不存在");
  return ok(c, item);
});

directoryRoute.get("/api/directory/search", async (c) => {
  const query = c.req.query("q")?.trim();
  if (!query) return fail(c, 400, "VALIDATION_ERROR", "请输入搜索词");
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  return ok(c, await directoryContentService.search(workspace, query));
});

directoryRoute.post("/api/directory/items/:id/like", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await likeContent(workspace, c.req.param("id"), requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.delete("/api/directory/items/:id/like", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await unlikeContent(workspace, c.req.param("id"), requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.get("/api/directory/items/:id/comments", async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await readContentComments(workspace, c.req.param("id"));
  return sendResult(c, result);
});

directoryRoute.post("/api/directory/items/:id/comments", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await submitContentComment(
    workspace,
    c.req.param("id"),
    requireAuthUser(c),
    await readJson<CreateContentCommentRequest>(c),
  );
  return sendResult(c, result, 201);
});

directoryRoute.get("/api/directory/favorites", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await readDirectoryFavorites(workspace, requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.post("/api/directory/favorites", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await addDirectoryFavorite(
    workspace,
    requireAuthUser(c),
    await readJson<Pick<DirectoryFavoriteRecord, "targetType" | "targetId">>(c),
  );
  return sendResult(c, result, 201);
});

directoryRoute.delete("/api/directory/favorites", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await removeDirectoryFavorite(
    workspace,
    requireAuthUser(c),
    await readJson<Pick<DirectoryFavoriteRecord, "targetType" | "targetId">>(c),
  );
  return sendResult(c, result);
});

directoryRoute.get("/api/directory/my-stats", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await readUserStats(workspace, requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.get("/api/directory/plans", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await readPlans(workspace, requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.post("/api/directory/plans", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await submitPlan(workspace, requireAuthUser(c), await readJson<CreatePlanRequest>(c));
  return sendResult(c, result, 201);
});

directoryRoute.get("/api/directory/plans/:id/export", authMiddleware, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "方案 ID 不正确");

  const format = c.req.query("format");
  if (format !== "md" && format !== "txt" && format !== "csv") {
    return fail(c, 400, "VALIDATION_ERROR", "导出格式不正确");
  }

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await exportPlan(workspace, requireAuthUser(c), id, format);
  if (!result.ok || result.error || !result.data) {
    return fail(
      c,
      result.error?.status ?? 400,
      result.error?.code ?? "REQUEST_FAILED",
      result.error?.message ?? "请求失败",
    );
  }

  return new Response(result.data.content, {
    headers: {
      "Content-Type": result.data.contentType,
      "Content-Disposition": `attachment; filename="${encodeURIComponent(result.data.filename)}"`,
    },
  });
});

directoryRoute.get("/api/directory/plans/:id", authMiddleware, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "方案 ID 不正确");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await readPlan(workspace, requireAuthUser(c), id);
  return sendResult(c, result);
});

directoryRoute.delete("/api/directory/plans/:id", authMiddleware, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "方案 ID 不正确");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await removePlan(workspace, requireAuthUser(c), id);
  return sendResult(c, result);
});

directoryRoute.post("/api/directory/plans/:id/feedback", authMiddleware, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "方案 ID 不正确");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await submitPlanFeedback(
    workspace,
    requireAuthUser(c),
    id,
    await readJson<PlanFeedbackRequest>(c),
  );
  return sendResult(c, result, 201);
});

// ─── Member Content Write Routes ───

directoryRoute.get("/api/directory/content", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await readMyContent(workspace, requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.get("/api/directory/content/:id", authMiddleware, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "内容 ID 不正确");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await readMyContentDetail(workspace, id, requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.post("/api/directory/content", authMiddleware, async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await createContent(workspace, await readJson<CreateContentRequest>(c), requireAuthUser(c));
  return sendResult(c, result, 201);
});

directoryRoute.patch("/api/directory/content/:id", authMiddleware, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "内容 ID 不正确");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await updateContent(workspace, id, await readJson<UpdateContentRequest>(c), requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.post("/api/directory/content/:id/submit", authMiddleware, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "内容 ID 不正确");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await submitContentForReview(workspace, id, requireAuthUser(c));
  return sendResult(c, result);
});

// ─── Admin Directory Content Routes ───

directoryRoute.get("/api/admin/directory/content", authMiddleware, async (c) => {
  if (!isAtLeastOperator(requireAuthUser(c).role!)) return fail(c, 403, "FORBIDDEN", "需要管理员权限");

  const site = requireSiteContext(c);
  const contentType = c.req.query("contentType") ?? undefined;
  const status = c.req.query("status") ?? undefined;

  const result = await adminListContent(site, contentType, status);
  return sendResult(c, result);
});

directoryRoute.get("/api/admin/directory/content/:id", authMiddleware, async (c) => {
  if (!isAtLeastOperator(requireAuthUser(c).role!)) return fail(c, 403, "FORBIDDEN", "需要管理员权限");

  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "内容 ID 不正确");

  const result = await adminGetContent(id);
  return sendResult(c, result);
});

directoryRoute.post("/api/admin/directory/content", authMiddleware, async (c) => {
  if (!isAtLeastOperator(requireAuthUser(c).role!)) return fail(c, 403, "FORBIDDEN", "需要管理员权限");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await adminCreateContent(workspace, await readJson<CreateContentRequest>(c), requireAuthUser(c));
  return sendResult(c, result, 201);
});

directoryRoute.patch("/api/admin/directory/content/:id", authMiddleware, async (c) => {
  if (!isAtLeastOperator(requireAuthUser(c).role!)) return fail(c, 403, "FORBIDDEN", "需要管理员权限");

  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "内容 ID 不正确");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await adminUpdateContent(workspace, id, await readJson<UpdateContentRequest>(c), requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.post("/api/admin/directory/content/:id/submit", authMiddleware, async (c) => {
  if (!isAtLeastOperator(requireAuthUser(c).role!)) return fail(c, 403, "FORBIDDEN", "需要管理员权限");

  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "内容 ID 不正确");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await adminSubmitContentForReview(workspace, id, requireAuthUser(c));
  return sendResult(c, result);
});

directoryRoute.patch("/api/admin/directory/content/:id/status", authMiddleware, async (c) => {
  if (!isAtLeastOperator(requireAuthUser(c).role!)) return fail(c, 403, "FORBIDDEN", "需要管理员权限");

  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "内容 ID 不正确");

  const body = await readJson<{ status: string }>(c);
  if (!body.status?.trim()) return fail(c, 400, "VALIDATION_ERROR", "请填写目标状态");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await adminUpdateContentStatus(workspace, id, body.status, requireAuthUser(c));
  return sendResult(c, result);
});

function parseId(value: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}
