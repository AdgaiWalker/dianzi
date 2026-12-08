import { and, desc, eq, sql } from "drizzle-orm";
import {
  ALL_WORKSPACES_ID,
  DEFAULT_FRAMEWORK_CONFIG,
  DEFAULT_WORKSPACE_ID,
  normalizeFrameworkConfig,
  normalizeWorkspaceId,
  type AdminContentQualitySummary,
  type AdminContentRecord,
  type AdminSummary,
  type AdminUserRecord,
  type AuditLogRecord,
  type FeatureFlagRecord,
  type FrameworkConfig,
  type PlatformRole,
  type SiteConfigRecord,
  type SiteContext,
} from "@dianzi/shared";
import { db } from "../../db/client";
import {
  articles,
  auditLogs,
  contentRecords,
  contentVersions,
  moderationTasks,
  posts,
  siteConfigs,
  users,
  workspaces,
} from "../../db/schema";
import type { CreateAuditLogInput } from "./types";

const FRAMEWORK_CONFIG_KEY = "framework_config";
const memoryFrameworkConfigs = new Map<string, FrameworkConfig>();

export function resetMemoryFrameworkConfigs() {
  memoryFrameworkConfigs.clear();
}

export async function getFrameworkConfig(workspace: string = DEFAULT_WORKSPACE_ID): Promise<FrameworkConfig> {
  const safeWorkspace = normalizeWorkspaceId(workspace);

  if (!db) {
    return memoryFrameworkConfigs.get(safeWorkspace) ?? memoryFrameworkConfigs.get(DEFAULT_WORKSPACE_ID) ?? DEFAULT_FRAMEWORK_CONFIG;
  }

  const rows = await db
    .select()
    .from(siteConfigs)
    .where(and(eq(siteConfigs.site, safeWorkspace), eq(siteConfigs.key, FRAMEWORK_CONFIG_KEY)))
    .limit(1);

  if (rows[0]) {
    return normalizeFrameworkConfig(rows[0].value);
  }

  if (safeWorkspace !== DEFAULT_WORKSPACE_ID) {
    const fallbackRows = await db
      .select()
      .from(siteConfigs)
      .where(and(eq(siteConfigs.site, DEFAULT_WORKSPACE_ID), eq(siteConfigs.key, FRAMEWORK_CONFIG_KEY)))
      .limit(1);
    if (fallbackRows[0]) {
      return normalizeFrameworkConfig(fallbackRows[0].value);
    }
  }

  return DEFAULT_FRAMEWORK_CONFIG;
}

export async function saveFrameworkConfig(
  workspace: string,
  config: FrameworkConfig,
  actorId: number | null,
): Promise<{ before: FrameworkConfig; after: FrameworkConfig }> {
  const safeWorkspace = normalizeWorkspaceId(workspace);
  const before = await getFrameworkConfig(safeWorkspace);
  const normalized = normalizeFrameworkConfig(config);

  if (!db) {
    memoryFrameworkConfigs.set(safeWorkspace, normalized);
    return { before, after: normalized };
  }

  const value = normalized as unknown as Record<string, unknown>;
  await db
    .insert(siteConfigs)
    .values({
      site: safeWorkspace,
      key: FRAMEWORK_CONFIG_KEY,
      value,
      updatedBy: actorId,
    })
    .onConflictDoUpdate({
      target: [siteConfigs.site, siteConfigs.key],
      set: {
        value,
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    });

  // Sync declared workspaces into workspaces table so multi-workspace lookups stay consistent.
  for (const ws of normalized.workspaces) {
    await db
      .insert(workspaces)
      .values({
        code: ws.id,
        name: ws.label,
        domain: ws.domain ?? null,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: workspaces.code,
        set: {
          name: ws.label,
          domain: ws.domain ?? null,
          isActive: true,
        },
      });
  }

  return { before, after: normalized };
}

export async function getAdminSummary(site: SiteContext): Promise<AdminSummary> {
  if (!db) {
    return {
      site,
      reviewPendingCount: 0,
      auditLogCount: 0,
      userCount: 0,
      contentCount: 0,
    };
  }

  const reviewWhere =
    site === ALL_WORKSPACES_ID
      ? eq(moderationTasks.status, "pending")
      : and(eq(moderationTasks.site, site), eq(moderationTasks.status, "pending"));
  const auditWhere = site === ALL_WORKSPACES_ID ? sql`true` : eq(auditLogs.site, site);
  const userWhere = site === ALL_WORKSPACES_ID ? sql`true` : eq(users.site, site);
  const contentRecordWhere = site === ALL_WORKSPACES_ID ? sql`true` : eq(contentRecords.site, site);

  const [reviewRows, auditRows, userRows, articleRows, postRows, recordRows] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(moderationTasks).where(reviewWhere),
    db.select({ count: sql<number>`count(*)::int` }).from(auditLogs).where(auditWhere),
    db.select({ count: sql<number>`count(*)::int` }).from(users).where(userWhere),
    db.select({ count: sql<number>`count(*)::int` }).from(articles),
    db.select({ count: sql<number>`count(*)::int` }).from(posts),
    db.select({ count: sql<number>`count(*)::int` }).from(contentRecords).where(contentRecordWhere),
  ]);

  return {
    site,
    reviewPendingCount: reviewRows[0]?.count ?? 0,
    auditLogCount: auditRows[0]?.count ?? 0,
    userCount: userRows[0]?.count ?? 0,
    contentCount: (articleRows[0]?.count ?? 0) + (postRows[0]?.count ?? 0) + (recordRows[0]?.count ?? 0),
  };
}

export async function listAuditLogs(site: SiteContext): Promise<AuditLogRecord[]> {
  if (!db) return [];

  const rows = await db
    .select()
    .from(auditLogs)
    .where(site === ALL_WORKSPACES_ID ? sql`true` : eq(auditLogs.site, site))
    .orderBy(desc(auditLogs.createdAt))
    .limit(50);

  return rows.map((row) => ({
    id: String(row.id),
    actorId: row.actorId ? String(row.actorId) : null,
    site: row.site,
    targetType: row.targetType,
    targetId: row.targetId,
    action: row.action,
    before: row.before ?? null,
    after: row.after ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listSiteConfigs(site: SiteContext): Promise<SiteConfigRecord[]> {
  if (!db) return [];

  const rows = await db
    .select()
    .from(siteConfigs)
    .where(site === ALL_WORKSPACES_ID ? sql`true` : eq(siteConfigs.site, site))
    .orderBy(desc(siteConfigs.updatedAt));

  return rows.map(toSiteConfigRecord);
}

export async function updateSiteConfig(
  site: SiteContext,
  id: number,
  value: Record<string, unknown>,
  actorId: number | null,
): Promise<{ before: SiteConfigRecord; after: SiteConfigRecord } | null> {
  if (!db) return null;

  const rows = await db
    .select()
    .from(siteConfigs)
    .where(and(eq(siteConfigs.id, id), site === ALL_WORKSPACES_ID ? sql`true` : eq(siteConfigs.site, site)))
    .limit(1);
  const before = rows[0];
  if (!before) return null;

  const nextValue =
    before.key === FRAMEWORK_CONFIG_KEY
      ? (normalizeFrameworkConfig(value) as unknown as Record<string, unknown>)
      : value;

  const [after] = await db
    .update(siteConfigs)
    .set({ value: nextValue, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(siteConfigs.id, id))
    .returning();

  return {
    before: toSiteConfigRecord(before),
    after: toSiteConfigRecord(after),
  };
}

export async function listAdminUsers(site: SiteContext): Promise<AdminUserRecord[]> {
  if (!db) return [];

  const rows = await db
    .select()
    .from(users)
    .where(site === ALL_WORKSPACES_ID ? sql`true` : eq(users.site, site))
    .orderBy(desc(users.createdAt))
    .limit(100);

  return rows.map(toAdminUserRecord);
}

export async function updateAdminUserRole(
  site: SiteContext,
  id: number,
  role: Exclude<PlatformRole, "visitor">,
): Promise<{ before: AdminUserRecord; after: AdminUserRecord } | null> {
  if (!db) return null;

  const rows = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), site === ALL_WORKSPACES_ID ? sql`true` : eq(users.site, site)))
    .limit(1);
  const before = rows[0];
  if (!before) return null;

  const [after] = await db
    .update(users)
    .set({ role, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning();

  return {
    before: toAdminUserRecord(before),
    after: toAdminUserRecord(after),
  };
}

export async function updateAdminUserStatus(
  site: SiteContext,
  id: number,
  disabled: boolean,
): Promise<{ before: AdminUserRecord; after: AdminUserRecord } | null> {
  if (!db) return null;

  const rows = await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), site === ALL_WORKSPACES_ID ? sql`true` : eq(users.site, site)))
    .limit(1);
  const before = rows[0];
  if (!before) return null;

  const [after] = await db
    .update(users)
    .set({ disabledAt: disabled ? new Date() : null, tokenInvalidBefore: new Date(), updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning();

  return {
    before: toAdminUserRecord(before),
    after: toAdminUserRecord(after),
  };
}

export async function listAdminContent(site: SiteContext): Promise<AdminContentRecord[]> {
  if (!db) return [];

  const concreteSite = site === ALL_WORKSPACES_ID ? DEFAULT_WORKSPACE_ID : site;
  const [articleRows, postRows] = await Promise.all([
    db.select().from(articles).orderBy(desc(articles.createdAt)).limit(50),
    db.select().from(posts).orderBy(desc(posts.createdAt)).limit(50),
  ]);

  return [
    ...articleRows.map((row): AdminContentRecord => ({
      id: String(row.id),
      site: concreteSite,
      type: "entry",
      title: row.title,
      authorId: String(row.authorId),
      status: row.status,
      createdAt: row.createdAt.toISOString(),
    })),
    ...postRows.map((row): AdminContentRecord => ({
      id: String(row.id),
      site: concreteSite,
      type: "post",
      title: row.title ?? row.content.slice(0, 40),
      authorId: String(row.authorId),
      status: row.solved ? "solved" : "open",
      createdAt: row.createdAt.toISOString(),
    })),
  ]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 100);
}

export async function createAuditLog(input: CreateAuditLogInput) {
  if (!db) return null;

  const [row] = await db
    .insert(auditLogs)
    .values({
      actorId: input.actorId,
      site: input.site,
      targetType: input.targetType,
      targetId: input.targetId,
      action: input.action,
      before: input.before ?? null,
      after: input.after ?? null,
    })
    .returning();

  return row;
}

export async function listFeatureFlags(workspace: string): Promise<{
  workspace: string;
  flags: Record<string, unknown>;
  items: FeatureFlagRecord[];
}> {
  const safeWorkspace = normalizeWorkspaceId(workspace);
  const config = await getFrameworkConfig(safeWorkspace);

  const items: FeatureFlagRecord[] = Object.entries(config.features).map(([key, enabled]) => ({
    id: `feature:${key}`,
    site: safeWorkspace,
    key,
    enabled: Boolean(enabled),
    description: null,
    updatedAt: new Date().toISOString(),
  }));

  const flags: Record<string, unknown> = { ...config.features };

  if (db) {
    const rows = await db
      .select()
      .from(siteConfigs)
      .where(sql`${siteConfigs.site} = ${safeWorkspace} and ${siteConfigs.key} like 'feature_flag_%'`);

    for (const row of rows) {
      const flagName = row.key.replace(/^feature_flag_/, "");
      flags[flagName] = row.value;
      const enabled =
        typeof row.value?.enabled === "boolean"
          ? row.value.enabled
          : Boolean(row.value);
      const description = typeof row.value?.description === "string" ? row.value.description : null;
      items.push({
        id: String(row.id),
        site: row.site,
        key: flagName,
        enabled,
        description,
        updatedAt: row.updatedAt.toISOString(),
      });
    }
  }

  return { workspace: safeWorkspace, flags, items };
}

export async function getContentQualityReport(site: SiteContext): Promise<AdminContentQualitySummary> {
  if (!db) {
    return {
      entries: { byStatus: {}, bySpace: {}, avgHelpfulCount: 0 },
      directory: { byType: {}, byStatus: {}, avgVersionCount: 0 },
    };
  }

  const directoryWhere = site === ALL_WORKSPACES_ID ? sql`true` : eq(contentRecords.site, site);

  const [
    entriesByStatus,
    entriesBySpace,
    entriesAvgHelpful,
    directoryByType,
    directoryByStatus,
    directoryAvgVersions,
  ] = await Promise.all([
    db.select({ status: articles.status, count: sql<number>`count(*)::int` }).from(articles).groupBy(articles.status),
    db.select({ kbId: articles.kbId, count: sql<number>`count(*)::int` }).from(articles).groupBy(articles.kbId),
    db.select({ avg: sql<number>`coalesce(avg(${articles.helpfulCount}), 0)` }).from(articles),
    db
      .select({ contentType: contentRecords.contentType, count: sql<number>`count(*)::int` })
      .from(contentRecords)
      .where(directoryWhere)
      .groupBy(contentRecords.contentType),
    db
      .select({ status: contentRecords.status, count: sql<number>`count(*)::int` })
      .from(contentRecords)
      .where(directoryWhere)
      .groupBy(contentRecords.status),
    db
      .select({ avg: sql<number>`coalesce(avg(version_count), 0)` })
      .from(
        db
          .select({
            contentRecordId: contentVersions.contentRecordId,
            version_count: sql<number>`count(*)::int`.as("version_count"),
          })
          .from(contentVersions)
          .groupBy(contentVersions.contentRecordId)
          .as("sub"),
      ),
  ]);

  return {
    entries: {
      byStatus: Object.fromEntries(entriesByStatus.map((r) => [r.status, r.count])),
      bySpace: Object.fromEntries(entriesBySpace.map((r) => [String(r.kbId), r.count])),
      avgHelpfulCount: Math.round(Number(entriesAvgHelpful[0]?.avg ?? 0) * 100) / 100,
    },
    directory: {
      byType: Object.fromEntries(directoryByType.map((r) => [r.contentType, r.count])),
      byStatus: Object.fromEntries(directoryByStatus.map((r) => [r.status, r.count])),
      avgVersionCount: Math.round(Number(directoryAvgVersions[0]?.avg ?? 0) * 100) / 100,
    },
  };
}

function toSiteConfigRecord(row: typeof siteConfigs.$inferSelect): SiteConfigRecord {
  return {
    id: String(row.id),
    site: row.site,
    key: row.key,
    value: row.value,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminUserRecord(row: typeof users.$inferSelect): AdminUserRecord {
  return {
    id: String(row.id),
    username: row.username,
    email: row.email ?? "",
    name: row.nickname,
    role: toAdminUserRole(row.role),
    site: row.site,
    emailVerified: row.emailVerified,
    disabled: Boolean(row.disabledAt),
    createdAt: row.createdAt.toISOString(),
  };
}

function toAdminUserRole(value: string): AdminUserRecord["role"] {
  const VALID_ROLES = new Set(["user", "editor", "reviewer", "operator", "admin"]);
  if (VALID_ROLES.has(value)) return value as AdminUserRecord["role"];
  return "user";
}
