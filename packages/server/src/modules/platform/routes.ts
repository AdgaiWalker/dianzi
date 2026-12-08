import { Hono } from "hono";
import type { Context } from "hono";
import { isWorkspaceId } from "@dianzi/shared";
import { SiteAccessError } from "../../db/site-aware";
import { fail, ok, readJson, sendResult } from "../../lib/http";
import { authMiddleware, requireAuthUser, resolveAuthUser } from "../../middleware/auth";
import { requireSiteContext, resolveConcreteWorkspace } from "../../middleware/site";
import {
  PlatformPermissionError,
  readAdminContent,
  readAdminSummary,
  readAdminUsers,
  readAuditLogs,
  readContentQualityReport,
  readFeatureFlags,
  readFrameworkConfig,
  readPlatformCapabilities,
  readSiteConfigs,
  updateAdminUserRole,
  updateAdminUserStatus,
  updateFrameworkConfig,
  updateSiteConfig,
} from "./service";
import type {
  UpdateAdminUserRoleRequest,
  UpdateAdminUserStatusRequest,
  UpdateSiteConfigRequest,
} from "./types";

export const platformRoute = new Hono();

platformRoute.get("/api/framework/config", async (c) => {
  const workspace = resolveConcreteWorkspace(requireSiteContext(c));
  const config = await readFrameworkConfig(workspace);
  return ok(c, config);
});

platformRoute.get("/api/platform/capabilities", async (c) => {
  const raw = c.req.query("workspace") ?? c.req.query("site");
  if (raw !== undefined && !isWorkspaceId(raw.trim().toLowerCase())) {
    return fail(c, 400, "VALIDATION_ERROR", "工作区标识格式不正确");
  }
  const workspace = raw ? raw.trim().toLowerCase() : resolveConcreteWorkspace(requireSiteContext(c));
  return ok(c, await readPlatformCapabilities(workspace, resolveAuthUser(c)));
});

platformRoute.get("/api/platform/feature-flags", async (c) => {
  const raw = c.req.query("workspace") ?? c.req.query("site");
  if (raw !== undefined && raw !== "all" && !isWorkspaceId(raw.trim().toLowerCase())) {
    return fail(c, 400, "VALIDATION_ERROR", "工作区标识格式不正确");
  }
  const workspace =
    raw && raw !== "all" ? raw.trim().toLowerCase() : resolveConcreteWorkspace(requireSiteContext(c));
  return ok(c, await readFeatureFlags(workspace));
});

platformRoute.use("/api/admin/*", authMiddleware);

platformRoute.put("/api/admin/framework-config", async (c) => {
  try {
    const result = await updateFrameworkConfig(
      requireSiteContext(c),
      requireAuthUser(c),
      await readJson<unknown>(c),
    );
    return sendResult(c, result);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.get("/api/admin/summary", async (c) => {
  try {
    const summary = await readAdminSummary(requireSiteContext(c), requireAuthUser(c));
    return ok(c, summary);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.get("/api/admin/audit-logs", async (c) => {
  try {
    const auditLogs = await readAuditLogs(requireSiteContext(c), requireAuthUser(c));
    return ok(c, { items: auditLogs });
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.get("/api/admin/site-configs", async (c) => {
  try {
    const configs = await readSiteConfigs(requireSiteContext(c), requireAuthUser(c));
    return ok(c, { items: configs });
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.patch("/api/admin/site-configs/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id)) return fail(c, 400, "VALIDATION_ERROR", "配置 ID 不正确");

  try {
    const result = await updateSiteConfig(
      requireSiteContext(c),
      requireAuthUser(c),
      id,
      await readJson<UpdateSiteConfigRequest>(c),
    );
    return sendResult(c, result);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.get("/api/admin/users", async (c) => {
  try {
    const users = await readAdminUsers(requireSiteContext(c), requireAuthUser(c));
    return ok(c, { items: users });
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.patch("/api/admin/users/:id/role", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id)) return fail(c, 400, "VALIDATION_ERROR", "用户 ID 不正确");

  try {
    const result = await updateAdminUserRole(
      requireSiteContext(c),
      requireAuthUser(c),
      id,
      await readJson<UpdateAdminUserRoleRequest>(c),
    );
    return sendResult(c, result);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.patch("/api/admin/users/:id/status", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id)) return fail(c, 400, "VALIDATION_ERROR", "用户 ID 不正确");

  try {
    const result = await updateAdminUserStatus(
      requireSiteContext(c),
      requireAuthUser(c),
      id,
      await readJson<UpdateAdminUserStatusRequest>(c),
    );
    return sendResult(c, result);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.get("/api/admin/content", async (c) => {
  try {
    const content = await readAdminContent(requireSiteContext(c), requireAuthUser(c));
    return ok(c, { items: content });
  } catch (error) {
    return handleKnownError(c, error);
  }
});

platformRoute.get("/api/admin/content-quality", async (c) => {
  try {
    const report = await readContentQualityReport(requireSiteContext(c), requireAuthUser(c));
    return ok(c, report);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

function handleKnownError(c: Context, error: unknown) {
  if (error instanceof SiteAccessError) return fail(c, error.status, "SITE_FORBIDDEN", error.message);
  if (error instanceof PlatformPermissionError) return fail(c, error.status, "ADMIN_FORBIDDEN", error.message);
  throw error;
}
