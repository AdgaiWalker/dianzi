import { ALL_WORKSPACES_ID, DEFAULT_WORKSPACE_ID, normalizeWorkspaceId } from "@dianzi/shared";
import type { AuthTokenPayload } from "../../lib/auth";
import { writeAuditLog } from "../platform/service";
import { isAtLeastReviewer } from "../platform/permissions";
import {
  canCreateSpace,
  createSpace,
  getAdminEntryDetail,
  getSpacesModuleStatus as getModuleStatusFromRepo,
  scanStaleSpacesForClaim,
  userExistsInWorkspace,
} from "./repository";
import type {
  CreateSpaceRequest,
  SiteContext,
  SpaceClaimScanRequest,
  SpaceClaimScanResponse,
} from "./types";

export function getSpacesModuleStatus() {
  return getModuleStatusFromRepo();
}

export async function readAdminEntryDetail(site: SiteContext, actor: AuthTokenPayload, id: number) {
  if (site !== ALL_WORKSPACES_ID && actor.site && actor.site !== site && actor.role !== "admin") {
    return resultError("SITE_FORBIDDEN", "无权查看该工作区的条目详情", 403);
  }
  if (!canReadAdminEntry(actor)) {
    return resultError("ADMIN_ENTRY_FORBIDDEN", "没有查看后台条目详情的权限", 403);
  }

  const detail = await getAdminEntryDetail(id);
  if (!detail) return resultError("ENTRY_NOT_FOUND", "条目不存在", 404);
  return resultOk(detail);
}

export async function submitSpace(site: SiteContext, actor: AuthTokenPayload, input: CreateSpaceRequest) {
  if (site === ALL_WORKSPACES_ID) {
    return resultError("SITE_FORBIDDEN", "创建空间需要指定具体工作区", 403);
  }
  const workspace = normalizeWorkspaceId(site);
  if (actor.site && actor.site !== workspace && actor.role !== "admin") {
    return resultError("SITE_FORBIDDEN", "无权在该工作区创建空间", 403);
  }

  const actorId = Number(actor.sub);
  if (!Number.isInteger(actorId)) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const validation = validateSpaceInput(input);
  if (validation) return resultError("VALIDATION_ERROR", validation, 400);

  if (!(await canCreateSpace(actorId))) {
    return resultError("CREATE_SPACE_FORBIDDEN", "当前账号还不能创建空间", 403);
  }

  const normalizedInput = {
    ...input,
    slug: normalizeSlug(input.slug),
    title: input.title.trim(),
    description: input.description.trim(),
    category: input.category.trim(),
  };
  const space = await createSpace(workspace, actorId, normalizedInput);
  if (space === "duplicate") return resultError("SPACE_DUPLICATE", "空间标识已存在，请换一个", 409);
  if (!space) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，空间创建失败", 503);

  await writeAuditLog({
    actorId,
    site: workspace,
    targetType: "space",
    targetId: space.id,
    action: "spaces.space_created",
    before: null,
    after: { ...space },
  });

  return resultOk(space);
}

export async function scanSpaceClaims(
  site: SiteContext,
  actor: AuthTokenPayload,
  input: SpaceClaimScanRequest,
) {
  const workspace = site === ALL_WORKSPACES_ID ? DEFAULT_WORKSPACE_ID : normalizeWorkspaceId(site);
  if (actor.site && actor.site !== workspace && actor.role !== "admin") {
    return resultError("SITE_FORBIDDEN", "无权在该工作区执行空间认领扫描", 403);
  }
  if (!canManageClaims(actor)) {
    return resultError("SPACE_CLAIM_FORBIDDEN", "当前账号没有空间认领管理权限", 403);
  }

  const actorId = Number(actor.sub);
  if (!Number.isInteger(actorId)) return resultError("INVALID_TOKEN", "登录状态已失效，请重新登录", 401);

  const candidateUserId = input.candidateUserId ? Number(input.candidateUserId) : actorId;
  if (!Number.isInteger(candidateUserId)) return resultError("VALIDATION_ERROR", "候选人 ID 不正确", 400);
  if (!(await userExistsInWorkspace(candidateUserId, workspace))) {
    return resultError("VALIDATION_ERROR", "候选人不存在或不属于当前工作区", 400);
  }

  const olderThanDays = normalizeInteger(input.olderThanDays, 90, 1, 3650);
  const limit = normalizeInteger(input.limit, 20, 1, 100);
  const result = await scanStaleSpacesForClaim({ site: workspace, candidateUserId, olderThanDays, limit });
  if (!result) return resultError("DATABASE_UNAVAILABLE", "数据库不可用，空间认领扫描失败", 503);

  await writeAuditLog({
    actorId,
    site: workspace,
    targetType: "space_claim",
    targetId: "scan",
    action: "spaces.space_claim_scan",
    before: null,
    after: {
      candidateUserId,
      olderThanDays,
      createdCount: result.items.length,
      skippedCount: result.skippedCount,
    },
  });

  return resultOk({
    items: result.items,
    createdCount: result.items.length,
    skippedCount: result.skippedCount,
  } satisfies SpaceClaimScanResponse);
}

export async function runAutomaticSpaceClaimScan(
  actor: AuthTokenPayload,
  candidateUserId: number,
  workspace: string = DEFAULT_WORKSPACE_ID,
) {
  return scanSpaceClaims(workspace, actor, {
    candidateUserId: String(candidateUserId),
    olderThanDays: 90,
    limit: 20,
  });
}

function validateSpaceInput(input: CreateSpaceRequest) {
  if (!input.title?.trim()) return "请填写空间名称";
  if (!input.slug?.trim()) return "请填写空间标识";
  if (!/^[a-z0-9-]{2,40}$/.test(normalizeSlug(input.slug))) {
    return "空间标识只能包含小写字母、数字和短横线，长度 2-40";
  }
  if (!input.description?.trim()) return "请填写空间说明";
  if (!input.category?.trim()) return "请选择空间分类";
  return null;
}

function normalizeSlug(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

function normalizeInteger(value: number | undefined, fallback: number, min: number, max: number) {
  const parsed = typeof value === "number" && Number.isInteger(value) ? value : fallback;
  return Math.min(Math.max(parsed, min), max);
}

function canManageClaims(actor: AuthTokenPayload) {
  return isAtLeastReviewer(actor.role!);
}

function canReadAdminEntry(actor: AuthTokenPayload) {
  return isAtLeastReviewer(actor.role!);
}

interface Result<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    status: 400 | 401 | 403 | 404 | 409 | 503;
  };
}

function resultOk<T>(data: T): Result<T> {
  return { ok: true, data };
}

function resultError(
  code: string,
  message: string,
  status: 400 | 401 | 403 | 404 | 409 | 503,
): Result<never> {
  return { ok: false, error: { code, message, status } };
}
