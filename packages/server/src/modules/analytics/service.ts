import type { AuthTokenPayload } from "../../lib/auth";
import {
  BEHAVIOR_EVENT_NAMES,
  DEFAULT_WORKSPACE_ID,
  isWorkspaceId,
  normalizeWorkspaceId,
  type BehaviorEventName,
  type CreateBehaviorEventRequest,
  type SiteContext,
  type WorkspaceId,
} from "@dianzi/shared";
import { assertSiteReadable } from "../../db/site-aware";
import {
  cleanupOldEvents,
  countBehaviorEvents,
  createBehaviorEvent,
  getAnalyticsModuleStatus as repoModuleStatus,
  listBehaviorEvents,
} from "./repository";
import { isAtLeastReviewer } from "../platform/permissions";

const ALLOWED_EVENTS = new Set<string>(BEHAVIOR_EVENT_NAMES);

export function getAnalyticsModuleStatus() {
  return repoModuleStatus();
}

export async function cleanupAnalyticsData(maxAgeDays = 90) {
  const deleted = await cleanupOldEvents(maxAgeDays);
  return { deleted, maxAgeDays };
}

export async function submitBehaviorEvent(
  input: CreateBehaviorEventRequest,
  actor: AuthTokenPayload | null,
  fallbackWorkspace: WorkspaceId = DEFAULT_WORKSPACE_ID,
) {
  const site = input.site ? input.site.trim().toLowerCase() : normalizeWorkspaceId(fallbackWorkspace);
  if (!isWorkspaceId(site)) {
    return resultError("VALIDATION_ERROR", "事件工作区标识不正确", 400);
  }

  if (!ALLOWED_EVENTS.has(input.event)) {
    return resultError("VALIDATION_ERROR", `不支持的事件类型: ${input.event}`, 400);
  }

  const record = await createBehaviorEvent({
    site,
    userId: actor ? toNumberOrNull(actor.sub) : null,
    event: input.event as BehaviorEventName,
    metadata: input.metadata ?? {},
  });
  if (!record) return resultError("DATABASE_UNAVAILABLE", "行为事件记录失败", 503);
  return resultOk(record);
}

export async function readBehaviorEvents(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  assertAnalyticsReader(actor);
  return listBehaviorEvents(site);
}

export async function readAnalyticsMetrics(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  assertAnalyticsReader(actor);
  return countBehaviorEvents(site);
}

function assertAnalyticsReader(actor: AuthTokenPayload) {
  if (isAtLeastReviewer(actor.role!)) return;
  throw new AnalyticsPermissionError("没有数据中心访问权限");
}

function toNumberOrNull(value: string) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

export class AnalyticsPermissionError extends Error {
  status = 403 as const;

  constructor(message: string) {
    super(message);
    this.name = "AnalyticsPermissionError";
  }
}

interface Result<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    status: 400 | 503;
  };
}

function resultOk<T>(data: T): Result<T> {
  return { ok: true, data };
}

function resultError(code: string, message: string, status: 400 | 503): Result<never> {
  return { ok: false, error: { code, message, status } };
}
