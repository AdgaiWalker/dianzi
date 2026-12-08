import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import {
  createContentExpiryNotificationInDb,
  createEntryInDb,
  createFavoriteInDb,
  createPostInDb,
  createReplyInDb,
  getEntryDetailFromDb,
  getProfileFromDb,
  getSpaceDetailFromDb,
  listExpiredEntriesFromDb,
  listFeedFromDb,
  listPostsBySpaceFromDb,
  listSearchGapsFromDb,
  listSpacesFromDb,
  markEntryChangedInDb,
  markEntryHelpfulInDb,
  markPostSolvedInDb,
  recordSearchLogInDb,
  resolveEntryChangedInDb,
  searchContentFromDb,
  updateEntryInDb,
  updatePostInDb,
} from "../../data/postgres";
import { db } from "../../db/client";
import { moderationTasks } from "../../db/schema";
import { getPermissionStateForUser } from "../../lib/permissions";
import { fail, ok, readJson, sendResult } from "../../lib/http";
import { authMiddleware, requireAuthUser, resolveAuthUser } from "../../middleware/auth";
import { requireSiteContext, resolveConcreteWorkspace } from "../../middleware/site";
import type { AuthTokenPayload } from "../../lib/auth";
import { findSiteProfileByAccount } from "../identity/repository";
import { submitModerationTask } from "../moderation/service";
import { isAtLeastReviewer } from "../platform/permissions";
import { readFrameworkConfig } from "../platform/service";
import {
  getSpacesModuleStatus,
  readAdminEntryDetail,
  scanSpaceClaims,
  submitSpace,
} from "./service";
import type {
  CreateSpaceRequest,
  MemberVerificationRecord,
  SpaceClaimScanRequest,
  SubmitVerificationRequest,
} from "./types";

export const spacesRoute = new Hono();

spacesRoute.get("/api/spaces/health", (c) => ok(c, getSpacesModuleStatus()));

spacesRoute.get("/api/admin/entries/:id", authMiddleware, async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return fail(c, 400, "VALIDATION_ERROR", "条目 ID 不正确");

  const result = await readAdminEntryDetail(requireSiteContext(c), requireAuthUser(c), id);
  return sendResult(c, result);
});

spacesRoute.get("/api/spaces", async (c) => {
  const spaces = await listSpacesFromDb();
  if (!spaces) return fail(c, 500, "SPACES_QUERY_FAILED", "空间列表查询失败");
  return c.json({ spaces });
});

spacesRoute.get("/api/spaces/:id", async (c) => {
  const detail = await getSpaceDetailFromDb(c.req.param("id"));
  if (!detail) return fail(c, 404, "SPACE_NOT_FOUND", "空间不存在");
  return c.json(detail);
});

spacesRoute.post("/api/spaces", authMiddleware, async (c) => {
  const result = await submitSpace(
    requireSiteContext(c),
    requireAuthUser(c),
    await readJson<CreateSpaceRequest>(c),
  );
  return sendResult(c, result, 201);
});

spacesRoute.get("/api/spaces/:id/posts", async (c) => {
  const posts = await listPostsBySpaceFromDb(c.req.param("id"));
  if (!posts) return fail(c, 404, "SPACE_NOT_FOUND", "空间不存在");
  return c.json({ posts });
});

spacesRoute.post("/api/spaces/claims/scan", authMiddleware, async (c) => {
  const result = await scanSpaceClaims(
    requireSiteContext(c),
    requireAuthUser(c),
    await readJson<SpaceClaimScanRequest>(c),
  );
  return sendResult(c, result, 201);
});

spacesRoute.get("/api/entries/:id", async (c) => {
  const detail = await getEntryDetailFromDb(c.req.param("id"));
  if (!detail) return fail(c, 404, "ENTRY_NOT_FOUND", "条目不存在");
  return c.json(detail);
});

spacesRoute.post("/api/entries", authMiddleware, async (c) => {
  const body = await readJson<{ spaceId?: string; title?: string; content?: string }>(c);

  if (!body.spaceId?.trim()) return fail(c, 400, "VALIDATION_ERROR", "请选择空间");
  if (!body.title?.trim()) return fail(c, 400, "VALIDATION_ERROR", "请填写标题");
  if (!body.content?.trim()) return fail(c, 400, "VALIDATION_ERROR", "请填写正文");

  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const permissionState = await getPermissionStateForUser({ isAuthenticated: true, userId });

  if (!db) return fail(c, 500, "DATABASE_UNAVAILABLE", "数据库不可用");
  if (!permissionState.permissions.canWrite) return fail(c, 403, "ENTRY_FORBIDDEN", "当前账号还不能创建条目");

  const entry = await createEntryInDb(userId, {
    spaceId: body.spaceId.trim(),
    title: body.title.trim(),
    content: body.content.trim(),
  });

  if (!entry) return fail(c, 404, "SPACE_NOT_FOUND", "空间不存在");
  return c.json({ entry }, 201);
});

spacesRoute.post("/api/entries/:id/helpful", authMiddleware, async (c) => {
  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const result = await markEntryHelpfulInDb(c.req.param("id"), userId);
  if (!result) return fail(c, 404, "ENTRY_NOT_FOUND", "条目不存在");
  return c.json(result);
});

spacesRoute.post("/api/entries/:id/changed", authMiddleware, async (c) => {
  const body = await readJson<{ note?: string }>(c);
  const note = body.note?.trim();
  if (!note) return fail(c, 400, "VALIDATION_ERROR", "请填写变化说明");

  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const id = c.req.param("id");
  const result = await markEntryChangedInDb(id, note, userId);
  if (!result) return fail(c, 404, "ENTRY_NOT_FOUND", "条目不存在");

  await submitModerationTask(
    {
      site: workspace,
      type: "changed_feedback",
      targetType: "entry",
      targetId: id,
      title: "条目变化反馈",
      reason: note,
      payload: {
        entryId: id,
        changedCount: result.changedCount,
      },
    },
    actor,
  );

  return c.json(result);
});

spacesRoute.post("/api/entries/:id/resolve-changed", authMiddleware, async (c) => {
  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const result = await resolveEntryChangedInDb(c.req.param("id"), userId);
  if (!result) return fail(c, 404, "RESOLVE_CHANGED_FAILED", "无法解除变化标记，只有条目作者可以操作");
  return c.json(result);
});

spacesRoute.patch("/api/entries/:id", authMiddleware, async (c) => {
  const body = await readJson<{ title?: string; content?: string; summary?: string }>(c);

  if (!body.title?.trim() && !body.content?.trim()) {
    return fail(c, 400, "VALIDATION_ERROR", "请提供标题或内容");
  }

  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const updates: { title?: string; content?: string; summary?: string } = {};
  if (body.title?.trim()) updates.title = body.title.trim();
  if (body.content?.trim()) updates.content = body.content.trim();
  if (body.summary?.trim()) updates.summary = body.summary.trim();

  const entry = await updateEntryInDb(c.req.param("id"), updates, userId);
  if (!entry) return fail(c, 403, "ENTRY_UPDATE_FORBIDDEN", "无权编辑此条目");
  return c.json({ entry });
});

spacesRoute.post("/api/entries/expiry/scan", authMiddleware, async (c) => {
  const actor = requireAuthUser(c);
  if (!isAtLeastReviewer(actor.role!)) {
    return fail(c, 403, "EXPIRY_SCAN_FORBIDDEN", "没有内容过期扫描权限");
  }

  const body = await readJson<{ olderThanDays?: number }>(c);
  const olderThanDays = body.olderThanDays && Number.isInteger(body.olderThanDays) ? body.olderThanDays : 180;

  const expired = await listExpiredEntriesFromDb(olderThanDays);
  if (!expired) return fail(c, 500, "EXPIRY_SCAN_FAILED", "内容过期扫描失败");

  let notifiedCount = 0;
  for (const entry of expired) {
    await createContentExpiryNotificationInDb(entry.authorId, entry.slug);
    notifiedCount++;
  }

  return ok(c, { scannedCount: expired.length, notifiedCount });
});

spacesRoute.post("/api/posts", authMiddleware, async (c) => {
  const body = await readJson<{ spaceId?: string; content?: string; tags?: string[] }>(c);

  if (!body.content?.trim()) return fail(c, 400, "VALIDATION_ERROR", "请填写讨论内容");

  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const permissionState = await getPermissionStateForUser({
    isAuthenticated: true,
    userId,
  });

  if (!permissionState.permissions.canPost) return fail(c, 403, "POST_FORBIDDEN", "当前账号还不能发起讨论");

  const post = await createPostInDb({
    spaceId: body.spaceId,
    content: body.content.trim(),
    tags: body.tags,
    userId,
  });

  if (!post) return fail(c, 404, "SPACE_NOT_FOUND", "空间不存在");
  return c.json({ post }, 201);
});

spacesRoute.post("/api/posts/:id/replies", authMiddleware, async (c) => {
  const body = await readJson<{ content?: string }>(c);
  if (!body.content?.trim()) return fail(c, 400, "VALIDATION_ERROR", "请填写回复内容");

  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const reply = await createReplyInDb(c.req.param("id"), body.content.trim(), userId, actor.name);

  if (!reply) return fail(c, 404, "POST_NOT_FOUND", "讨论不存在");
  return c.json({ reply }, 201);
});

spacesRoute.post("/api/posts/:id/solve", authMiddleware, async (c) => {
  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const post = await markPostSolvedInDb(c.req.param("id"), userId);
  if (!post) return fail(c, 404, "POST_NOT_FOUND", "讨论不存在");
  return c.json({ post });
});

spacesRoute.patch("/api/posts/:id", authMiddleware, async (c) => {
  const body = await readJson<{ title?: string; content?: string }>(c);

  if (!body.title?.trim() && !body.content?.trim()) {
    return fail(c, 400, "VALIDATION_ERROR", "请提供标题或内容");
  }

  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const updates: { title?: string; content?: string } = {};
  if (body.title?.trim()) updates.title = body.title.trim();
  if (body.content?.trim()) updates.content = body.content.trim();

  const post = await updatePostInDb(c.req.param("id"), updates, userId);
  if (!post) return fail(c, 403, "POST_UPDATE_FORBIDDEN", "无权编辑此讨论");
  return c.json({ post });
});

spacesRoute.get("/api/feed", async (c) => {
  const page = Number(c.req.query("page") ?? 1);
  const pageSize = Number(c.req.query("pageSize") ?? 6);
  const feed = await listFeedFromDb(page, pageSize);
  if (!feed) return fail(c, 500, "FEED_QUERY_FAILED", "动态流查询失败");
  return c.json(feed);
});

spacesRoute.get("/api/search", async (c) => {
  const query = c.req.query("q")?.trim();
  if (!query) return fail(c, 400, "VALIDATION_ERROR", "请输入搜索词");

  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const result = await searchContentFromDb(query, workspace);
  if (!result) return fail(c, 500, "SEARCH_FAILED", "搜索失败");
  return c.json(result);
});

spacesRoute.post("/api/search/logs", async (c) => {
  const body = await readJson<{ query?: string; resultCount?: number; usedAi?: boolean }>(c);
  if (!body.query?.trim()) return fail(c, 400, "VALIDATION_ERROR", "请输入搜索词");

  const authUser = resolveAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const log = await recordSearchLogInDb({
    site: workspace,
    userId: authUser ? Number(authUser.sub) : null,
    query: body.query.trim(),
    resultCount: Number(body.resultCount ?? 0),
    usedAi: Boolean(body.usedAi),
  });

  if (!log) return fail(c, 500, "SEARCH_LOG_FAILED", "搜索日志写入失败");
  return c.json({ log }, 201);
});

spacesRoute.get("/api/search/gaps", authMiddleware, async (c) => {
  const actor = requireAuthUser(c);
  if (!isAtLeastReviewer(actor.role!)) {
    return fail(c, 403, "SEARCH_GAPS_FORBIDDEN", "没有查看搜索缺口的权限");
  }

  const gaps = await listSearchGapsFromDb(requireSiteContext(c));
  if (!gaps) return fail(c, 500, "SEARCH_GAPS_FAILED", "搜索缺口报表生成失败");
  return ok(c, { items: gaps });
});

spacesRoute.get("/api/me/profile", authMiddleware, async (c) => {
  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const profile = await getProfileFromDb(userId);
  if (!profile) return fail(c, 404, "PROFILE_NOT_FOUND", "用户资料不存在");
  return c.json(profile);
});

spacesRoute.get("/api/me/verification", authMiddleware, async (c) => {
  if (!db) return fail(c, 500, "DATABASE_UNAVAILABLE", "数据库不可用");
  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");

  const rows = await db
    .select()
    .from(moderationTasks)
    .where(
      and(
        eq(moderationTasks.site, workspace),
        eq(moderationTasks.type, "member_verification"),
        eq(moderationTasks.targetType, "user"),
        eq(moderationTasks.targetId, String(userId)),
      ),
    )
    .orderBy(desc(moderationTasks.createdAt))
    .limit(1);

  const task = rows[0];
  if (!task) return c.json({ verification: null });

  const payload = task.payload ?? {};
  const rawFields =
    payload.fields && typeof payload.fields === "object" && !Array.isArray(payload.fields)
      ? (payload.fields as Record<string, unknown>)
      : {};
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawFields)) {
    if (typeof value === "string") fields[key] = value;
  }

  const verification: MemberVerificationRecord = {
    status: toVerificationStatus(task.status),
    fields,
    submittedAt: task.createdAt.toISOString(),
    reviewedAt: task.status === "resolved" || task.status === "dismissed" ? task.updatedAt.toISOString() : undefined,
    rejectReason: task.status === "dismissed" ? task.reason ?? undefined : undefined,
  };

  return c.json({ verification });
});

spacesRoute.post("/api/me/verification", authMiddleware, async (c) => {
  if (!db) return fail(c, 500, "DATABASE_UNAVAILABLE", "数据库不可用");
  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");

  const config = await readFrameworkConfig(workspace);
  if (!config.features.verificationEnabled) {
    return fail(c, 403, "VERIFICATION_DISABLED", "当前工作区未启用成员核验功能");
  }

  const body = await readJson<SubmitVerificationRequest>(c);
  const rawFields = body.fields && typeof body.fields === "object" && !Array.isArray(body.fields) ? body.fields : {};
  const sanitizedFields: Record<string, string> = {};

  for (const fieldDef of config.verificationFields) {
    const val = typeof rawFields[fieldDef.key] === "string" ? rawFields[fieldDef.key].trim() : "";
    if (fieldDef.required && !val) {
      return fail(c, 400, "VALIDATION_ERROR", `请填写${fieldDef.label}`);
    }
    if (val) sanitizedFields[fieldDef.key] = val.slice(0, 160);
  }

  const summaryReason = Object.entries(sanitizedFields)
    .map(([k, v]) => `${k}: ${v}`)
    .join(" / ");

  const [task] = await db
    .insert(moderationTasks)
    .values({
      site: workspace,
      type: "member_verification",
      status: "pending",
      targetType: "user",
      targetId: String(userId),
      title: "成员核验申请",
      reason: summaryReason || "成员核验",
      payload: { fields: sanitizedFields },
      reporterId: userId,
    })
    .returning();

  const verification: MemberVerificationRecord = {
    status: "pending",
    fields: sanitizedFields,
    submittedAt: task.createdAt.toISOString(),
  };

  return c.json({ verification }, 201);
});

spacesRoute.post("/api/favorites", authMiddleware, async (c) => {
  const body = await readJson<{ targetType?: "entry" | "space"; targetId?: string }>(c);

  if (body.targetType !== "entry" && body.targetType !== "space") {
    return fail(c, 400, "VALIDATION_ERROR", "收藏类型不正确");
  }
  if (!body.targetId?.trim()) return fail(c, 400, "VALIDATION_ERROR", "收藏对象不能为空");

  const actor = requireAuthUser(c);
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const userId = await resolveWorkspaceActorId(actor, workspace);
  if (!userId) return fail(c, 401, "INVALID_TOKEN", "登录状态已失效，请重新登录");
  const favorite = await createFavoriteInDb(userId, {
    targetType: body.targetType,
    targetId: body.targetId.trim(),
  });

  if (!favorite) return fail(c, 404, "FAVORITE_TARGET_NOT_FOUND", "收藏对象不存在");
  return c.json({ favorite }, 201);
});

function parseId(value: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function toVerificationStatus(status: string): MemberVerificationRecord["status"] {
  if (status === "resolved") return "verified";
  if (status === "dismissed") return "rejected";
  return "pending";
}

async function resolveWorkspaceActorId(actor: AuthTokenPayload, workspace: string) {
  const accountId = Number(actor.accountId);
  if (Number.isInteger(accountId)) {
    const profile = await findSiteProfileByAccount(accountId, workspace);
    if (profile) return profile.id;
  }

  const actorId = Number(actor.sub);
  return Number.isInteger(actorId) ? actorId : null;
}
