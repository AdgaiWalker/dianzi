import type { AuthTokenPayload } from "../../lib/auth";
import { assertSiteReadable } from "../../db/site-aware";
import {
  DEFAULT_WORKSPACE_ID,
  normalizeFrameworkConfig,
  normalizeWorkspaceId,
  type FrameworkConfig,
  type PlatformRole,
  type WorkspaceCapabilityResponse,
} from "@dianzi/shared";
import { getOrCreateQuota } from "../billing/repository";
import { findAccountById, findSiteProfileByAccount } from "../identity/repository";
import {
  createAuditLog,
  getAdminSummary,
  getContentQualityReport,
  getFrameworkConfig,
  listAdminContent,
  listAdminUsers,
  listAuditLogs,
  listFeatureFlags,
  listSiteConfigs,
  saveFrameworkConfig,
  updateAdminUserRole as updateAdminUserRoleInRepo,
  updateAdminUserStatus as updateAdminUserStatusInRepo,
  updateSiteConfig as updateSiteConfigInRepo,
} from "./repository";
import { isAtLeastEditor, isAtLeastReviewer } from "./permissions";
import type {
  CreateAuditLogInput,
  SiteContext,
  UpdateAdminUserRoleRequest,
  UpdateAdminUserStatusRequest,
  UpdateSiteConfigRequest,
} from "./types";

export async function readFrameworkConfig(workspace: SiteContext = DEFAULT_WORKSPACE_ID): Promise<FrameworkConfig> {
  return getFrameworkConfig(normalizeWorkspaceId(workspace));
}

export async function updateFrameworkConfig(
  site: SiteContext,
  actor: AuthTokenPayload,
  body: unknown,
) {
  assertSiteReadable(site, actor.site, actor.role);
  assertOperatorActor(actor);

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return resultError("VALIDATION_ERROR", "框架配置必须是 JSON 对象", 400);
  }

  const workspace = normalizeWorkspaceId(site);
  const normalized = normalizeFrameworkConfig(body);
  const actorId = toNumberOrNull(actor.sub);
  const { before, after } = await saveFrameworkConfig(workspace, normalized, actorId);

  await writeAuditLog({
    actorId,
    site: workspace,
    targetType: "framework_config",
    targetId: workspace,
    action: "admin.framework_config_updated",
    before: before as unknown as Record<string, unknown>,
    after: after as unknown as Record<string, unknown>,
  });

  return resultOk(after);
}

export async function readAdminSummary(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  assertAdminActor(actor);
  return getAdminSummary(site);
}

export async function readAuditLogs(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  assertAdminActor(actor);
  return listAuditLogs(site);
}

export async function readSiteConfigs(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  assertAdminActor(actor);
  return listSiteConfigs(site);
}

export async function updateSiteConfig(
  site: SiteContext,
  actor: AuthTokenPayload,
  id: number,
  body: UpdateSiteConfigRequest,
) {
  assertSiteReadable(site, actor.site, actor.role);
  assertOperatorActor(actor);

  if (!body.value || typeof body.value !== "object" || Array.isArray(body.value)) {
    return resultError("VALIDATION_ERROR", "配置内容必须是 JSON 对象", 400);
  }

  const actorId = toNumberOrNull(actor.sub);
  const result = await updateSiteConfigInRepo(site, id, body.value, actorId);
  if (!result) return resultError("CONFIG_NOT_FOUND", "系统配置不存在", 404);

  await writeAuditLog({
    actorId,
    site,
    targetType: "site_config",
    targetId: String(id),
    action: "admin.site_config_updated",
    before: { ...result.before },
    after: { ...result.after },
  });

  return resultOk(result.after);
}

export async function readAdminUsers(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  assertAdminActor(actor);
  return listAdminUsers(site);
}

export async function updateAdminUserRole(
  site: SiteContext,
  actor: AuthTokenPayload,
  id: number,
  body: UpdateAdminUserRoleRequest,
) {
  assertSiteReadable(site, actor.site, actor.role);
  assertRootAdmin(actor);

  if (!isMutableRole(body.role)) return resultError("VALIDATION_ERROR", "用户角色不正确", 400);

  const actorId = toNumberOrNull(actor.sub);
  const result = await updateAdminUserRoleInRepo(site, id, body.role);
  if (!result) return resultError("USER_NOT_FOUND", "用户不存在", 404);

  await writeAuditLog({
    actorId,
    site,
    targetType: "user",
    targetId: String(id),
    action: "admin.user_role_updated",
    before: { ...result.before },
    after: { ...result.after },
  });

  return resultOk(result.after);
}

export async function updateAdminUserStatus(
  site: SiteContext,
  actor: AuthTokenPayload,
  id: number,
  body: UpdateAdminUserStatusRequest,
) {
  assertSiteReadable(site, actor.site, actor.role);
  assertRootAdmin(actor);

  if (typeof body.disabled !== "boolean") return resultError("VALIDATION_ERROR", "用户状态不正确", 400);

  const actorId = toNumberOrNull(actor.sub);
  const result = await updateAdminUserStatusInRepo(site, id, body.disabled);
  if (!result) return resultError("USER_NOT_FOUND", "用户不存在", 404);

  await writeAuditLog({
    actorId,
    site,
    targetType: "user",
    targetId: String(id),
    action: "admin.user_status_updated",
    before: { ...result.before },
    after: { ...result.after },
  });

  return resultOk(result.after);
}

export async function readAdminContent(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  assertAdminActor(actor);
  return listAdminContent(site);
}

export async function readContentQualityReport(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  assertAdminActor(actor);
  return getContentQualityReport(site);
}

export async function readPlatformCapabilities(
  workspaceInput: string,
  actor: AuthTokenPayload | null,
): Promise<WorkspaceCapabilityResponse> {
  const workspace = normalizeWorkspaceId(workspaceInput);
  const tokenSite = actor?.siteContext ?? actor?.site;
  const canUseWorkspace = !actor || tokenSite === workspace || actor.role === "admin";
  const identity = actor && canUseWorkspace ? await readCapabilityIdentity(actor, workspace) : null;
  const role = identity?.role ?? actor?.role;
  const globalLevel = identity?.globalLevel ?? actor?.globalLevel;
  const config = await readFrameworkConfig(workspace);

  const canPost = canUseWorkspace && Boolean(actor) && config.features.discussionsEnabled;
  const canWriteEntry =
    canUseWorkspace &&
    Boolean(actor) &&
    (role === "editor" ||
      role === "reviewer" ||
      role === "operator" ||
      role === "admin" ||
      globalLevel === "author" ||
      globalLevel === "senior" ||
      globalLevel === "admin");
  const canCreateSpace =
    canUseWorkspace &&
    Boolean(actor) &&
    (role === "editor" || role === "admin" || globalLevel === "senior" || globalLevel === "admin");
  const canSavePlan = canUseWorkspace && Boolean(actor);
  const canSubmitContent = Boolean(canUseWorkspace && role && isAtLeastEditor(role));
  const quota = actor && canUseWorkspace ? await readCapabilityQuota(actor, workspace) : null;

  return {
    workspace,
    canPost,
    canWriteEntry,
    canCreateSpace,
    canUseAi: canUseWorkspace && config.features.aiAssistEnabled,
    canSavePlan,
    canExportPlan: canSavePlan,
    canSubmitContent,
    aiCreditsRemaining: actor ? quota?.aiCreditsRemaining ?? 0 : 3,
    lockedReason: canUseWorkspace ? null : "当前登录态不属于目标工作区，请切换工作区或重新登录",
  };
}

export async function readFeatureFlags(workspace: string) {
  return listFeatureFlags(normalizeWorkspaceId(workspace));
}

export async function writeAuditLog(input: CreateAuditLogInput) {
  return createAuditLog(input);
}

async function readCapabilityIdentity(actor: AuthTokenPayload, workspace: string) {
  const accountId = Number(actor.accountId);
  const account = Number.isInteger(accountId) ? await findAccountById(accountId) : null;
  const profile = Number.isInteger(accountId) ? await findSiteProfileByAccount(accountId, workspace) : null;

  return {
    role: profile?.role ?? actor.role,
    globalLevel: account?.globalLevel ?? actor.globalLevel,
  };
}

async function readCapabilityQuota(actor: AuthTokenPayload, workspace: string) {
  const userId = await resolveCapabilityProfileId(actor, workspace);
  if (userId === null) return null;
  return getOrCreateQuota(userId, workspace);
}

async function resolveCapabilityProfileId(actor: AuthTokenPayload, workspace: string) {
  const accountId = Number(actor.accountId);
  if (Number.isInteger(accountId)) {
    const profile = await findSiteProfileByAccount(accountId, workspace);
    return profile?.id ?? null;
  }

  return toNumberOrNull(actor.sub);
}

function assertAdminActor(actor: AuthTokenPayload) {
  if (isAtLeastReviewer(actor.role!)) return;
  throw new PlatformPermissionError("没有后台访问权限");
}

function assertOperatorActor(actor: AuthTokenPayload) {
  if (actor.role === "operator" || actor.role === "admin") return;
  throw new PlatformPermissionError("没有后台配置权限");
}

function assertRootAdmin(actor: AuthTokenPayload) {
  if (actor.role === "admin") return;
  throw new PlatformPermissionError("只有管理员可以调整用户角色");
}

function toNumberOrNull(value: string) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function isMutableRole(value: unknown): value is UpdateAdminUserRoleRequest["role"] {
  return value === "user" || isAtLeastEditor(value as PlatformRole);
}

export class PlatformPermissionError extends Error {
  status = 403 as const;

  constructor(message: string) {
    super(message);
    this.name = "PlatformPermissionError";
  }
}

interface Result<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    status: 400 | 403 | 404;
  };
}

function resultOk<T>(data: T): Result<T> {
  return { ok: true, data };
}

function resultError(code: string, message: string, status: 400 | 403 | 404): Result<never> {
  return { ok: false, error: { code, message, status } };
}
