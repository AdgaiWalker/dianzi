import { ALL_WORKSPACES_ID, type SiteContext } from "@dianzi/shared";

export interface SiteAwareQuery {
  site: SiteContext;
}

export function assertSiteReadable(site: SiteContext, userSite: SiteContext | undefined, role: string | undefined) {
  if (site === ALL_WORKSPACES_ID && role !== "admin") {
    throw new SiteAccessError("只有 admin 可以跨工作区查询");
  }

  if (site !== ALL_WORKSPACES_ID && userSite && userSite !== site && role !== "admin") {
    throw new SiteAccessError("当前登录态不能访问该工作区数据");
  }
}

export class SiteAccessError extends Error {
  status = 403 as const;

  constructor(message: string) {
    super(message);
    this.name = "SiteAccessError";
  }
}
