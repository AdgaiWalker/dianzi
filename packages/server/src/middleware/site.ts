import { createMiddleware } from "hono/factory";
import type { Context } from "hono";
import {
  ALL_WORKSPACES_ID,
  DEFAULT_WORKSPACE_ID,
  isSiteContext,
  normalizeWorkspaceId,
  WORKSPACE_HEADER,
  type SiteContext,
} from "@dianzi/shared";

declare module "hono" {
  interface ContextVariableMap {
    siteContext: SiteContext;
  }
}

export const siteMiddleware = createMiddleware(async (c, next) => {
  c.set("siteContext", resolveSiteContext(c));
  await next();
});

export function resolveSiteContext(c: Context): SiteContext {
  // LOCK_WORKSPACE=1 / LOCK_SITE=1 时服务端环境变量优先，防止客户端伪造
  if (process.env.LOCK_WORKSPACE === "1" || process.env.LOCK_SITE === "1") {
    const envWorkspace = process.env.WORKSPACE ?? process.env.SITE;
    if (envWorkspace && isSiteContext(envWorkspace)) return envWorkspace;
  }

  const queryWorkspace = c.req.query("workspace") ?? c.req.query("site");
  const raw =
    c.req.header(WORKSPACE_HEADER) ??
    c.req.header("x-workspace") ??
    c.req.header("x-site") ??
    (queryWorkspace && isSiteContext(queryWorkspace) ? queryWorkspace : undefined) ??
    process.env.WORKSPACE ??
    process.env.SITE ??
    DEFAULT_WORKSPACE_ID;

  const normalized = raw.trim().toLowerCase();
  return isSiteContext(normalized) ? normalized : DEFAULT_WORKSPACE_ID;
}

export function requireSiteContext(c: Context): SiteContext {
  return c.get("siteContext") ?? resolveSiteContext(c);
}

export function resolveConcreteWorkspace(site: SiteContext): string {
  return site === ALL_WORKSPACES_ID ? DEFAULT_WORKSPACE_ID : normalizeWorkspaceId(site);
}

export function toDataSite(site: SiteContext) {
  return site === ALL_WORKSPACES_ID ? null : site;
}
