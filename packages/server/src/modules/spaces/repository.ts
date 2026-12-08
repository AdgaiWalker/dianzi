import { and, eq, inArray, sql } from "drizzle-orm";
import {
  DEFAULT_WORKSPACE_ID,
  getSpaceCategoryBySlug,
  normalizeWorkspaceId,
  type AdminEntryDetail,
  type ModerationTaskRecord,
  type SpaceClaimScanItem,
  type WorkspaceId,
} from "@dianzi/shared";
import { db } from "../../db/client";
import { articles, knowledgeBases, moderationTasks, notifications, posts, users } from "../../db/schema";
import type { CreateSpaceRequest, SpacesModuleStatus, SpaceSummary } from "./types";

export function getSpacesModuleStatus(): SpacesModuleStatus {
  return { module: "spaces", ready: true };
}

export async function createSpace(
  workspace: WorkspaceId,
  ownerId: number,
  input: CreateSpaceRequest,
): Promise<SpaceSummary | null | "duplicate"> {
  if (!db) return null;

  const existing = await db
    .select({ id: knowledgeBases.id })
    .from(knowledgeBases)
    .where(eq(knowledgeBases.slug, input.slug))
    .limit(1);
  if (existing[0]) return "duplicate";

  const [space] = await db
    .insert(knowledgeBases)
    .values({
      slug: input.slug,
      title: input.title,
      description: input.description,
      category: input.category,
      ownerId,
      isClaimed: true,
      claimedBy: ownerId,
      articleCount: 0,
      favoriteCount: 0,
    })
    .returning({
      id: knowledgeBases.id,
      slug: knowledgeBases.slug,
      title: knowledgeBases.title,
      description: knowledgeBases.description,
      category: knowledgeBases.category,
      entryCount: knowledgeBases.articleCount,
      favoriteCount: knowledgeBases.favoriteCount,
      recentActiveAt: knowledgeBases.updatedAt,
    });

  if (!space) return null;

  const [owner] = await db
    .select({ id: users.id, name: users.nickname })
    .from(users)
    .where(and(eq(users.id, ownerId), eq(users.site, normalizeWorkspaceId(workspace))))
    .limit(1);

  return {
    id: space.slug,
    slug: space.slug,
    title: space.title,
    description: space.description ?? "",
    iconName: getSpaceCategoryBySlug(space.category ?? "")?.iconName ?? "BookOpen",
    category: space.category ?? "",
    entryCount: space.entryCount,
    helpfulCount: 0,
    favoriteCount: space.favoriteCount,
    recentActiveAt: space.recentActiveAt.toISOString(),
    maintainer: {
      id: owner ? String(owner.id) : String(ownerId),
      name: owner?.name ?? "空间维护者",
    },
  };
}

export async function canCreateSpace(userId: number) {
  if (!db) return false;

  const rows = await db
    .select({
      role: users.role,
      trustLevel: users.trustLevel,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const user = rows[0];
  if (!user) return false;
  return user.role === "editor" || user.role === "admin" || user.trustLevel === "senior" || user.trustLevel === "admin";
}

export async function userExistsInWorkspace(userId: number, workspace: WorkspaceId) {
  if (!db) return false;

  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.site, normalizeWorkspaceId(workspace))))
    .limit(1);

  return Boolean(rows[0]);
}

export async function getAdminEntryDetail(id: number): Promise<AdminEntryDetail | null> {
  if (!db) return null;

  const rows = await db
    .select({
      id: articles.id,
      slug: articles.slug,
      title: articles.title,
      content: articles.content,
      status: articles.status,
      authorId: articles.authorId,
      helpfulCount: articles.helpfulCount,
      changedCount: articles.changedCount,
      readCount: articles.readCount,
      favoriteCount: articles.favoriteCount,
      createdAt: articles.createdAt,
      updatedAt: articles.updatedAt,
      spaceId: knowledgeBases.id,
      spaceSlug: knowledgeBases.slug,
      spaceTitle: knowledgeBases.title,
    })
    .from(articles)
    .innerJoin(knowledgeBases, eq(articles.kbId, knowledgeBases.id))
    .where(eq(articles.id, id))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    content: row.content,
    status: row.status,
    authorId: String(row.authorId),
    spaceId: String(row.spaceId),
    spaceSlug: row.spaceSlug,
    spaceTitle: row.spaceTitle,
    helpfulCount: row.helpfulCount,
    changedCount: row.changedCount,
    readCount: row.readCount,
    favoriteCount: row.favoriteCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function scanStaleSpacesForClaim(input: {
  site: WorkspaceId;
  candidateUserId: number;
  olderThanDays: number;
  limit: number;
}): Promise<{ items: SpaceClaimScanItem[]; skippedCount: number } | null> {
  if (!db) return null;

  const site = normalizeWorkspaceId(input.site, DEFAULT_WORKSPACE_ID);
  const cutoff = new Date(Date.now() - input.olderThanDays * 24 * 60 * 60 * 1000);
  const spaces = await db
    .select({
      dbId: knowledgeBases.id,
      slug: knowledgeBases.slug,
      title: knowledgeBases.title,
      ownerId: knowledgeBases.ownerId,
      updatedAt: knowledgeBases.updatedAt,
    })
    .from(knowledgeBases)
    .orderBy(knowledgeBases.updatedAt)
    .limit(Math.min(Math.max(input.limit * 4, input.limit), 200));

  const items: SpaceClaimScanItem[] = [];
  let skippedCount = 0;

  const candidateSpaces = spaces.filter((space) => {
    if (space.ownerId === input.candidateUserId) {
      skippedCount += 1;
      return false;
    }
    return true;
  });

  if (candidateSpaces.length === 0) {
    return { items, skippedCount };
  }

  const spaceIds = candidateSpaces.map((space) => space.dbId);
  const spaceSlugs = candidateSpaces.map((space) => space.slug);

  // Batch-read entry activity, post activity, and existing pending claim tasks in 3 O(1) queries.
  const [entryActivityRows, postActivityRows, existingTaskRows] = await Promise.all([
    db
      .select({
        kbId: articles.kbId,
        latestAt: sql<Date | null>`max(${articles.updatedAt})`,
      })
      .from(articles)
      .where(inArray(articles.kbId, spaceIds))
      .groupBy(articles.kbId),
    db
      .select({
        kbId: posts.kbId,
        latestAt: sql<Date | null>`max(${posts.updatedAt})`,
      })
      .from(posts)
      .where(inArray(posts.kbId, spaceIds))
      .groupBy(posts.kbId),
    db
      .select({ targetId: moderationTasks.targetId })
      .from(moderationTasks)
      .where(
        and(
          eq(moderationTasks.site, site),
          eq(moderationTasks.type, "space_claim"),
          eq(moderationTasks.status, "pending"),
          eq(moderationTasks.targetType, "space"),
          inArray(moderationTasks.targetId, spaceSlugs),
          sql`${moderationTasks.payload}->>'candidateUserId' = ${String(input.candidateUserId)}`,
        ),
      ),
  ]);

  const entryLatestByKb = new Map<number, Date>();
  for (const row of entryActivityRows) {
    if (row.latestAt instanceof Date) entryLatestByKb.set(row.kbId, row.latestAt);
  }
  const postLatestByKb = new Map<number, Date>();
  for (const row of postActivityRows) {
    if (row.kbId !== null && row.latestAt instanceof Date) postLatestByKb.set(row.kbId, row.latestAt);
  }
  const existingClaimSlugs = new Set(existingTaskRows.map((row) => row.targetId));

  const toCreate: Array<{
    space: (typeof candidateSpaces)[number];
    lastActiveAt: Date;
  }> = [];

  for (const space of candidateSpaces) {
    if (toCreate.length >= input.limit) break;

    const activityDates = [
      space.updatedAt,
      entryLatestByKb.get(space.dbId),
      postLatestByKb.get(space.dbId),
    ].filter((value): value is Date => value instanceof Date);
    const lastActiveAt = new Date(Math.max(...activityDates.map((value) => value.getTime())));

    if (lastActiveAt > cutoff || existingClaimSlugs.has(space.slug)) {
      skippedCount += 1;
      continue;
    }

    toCreate.push({ space, lastActiveAt });
  }

  if (toCreate.length === 0) {
    return { items, skippedCount };
  }

  const insertedTasks = await db
    .insert(moderationTasks)
    .values(
      toCreate.map(({ space, lastActiveAt }) => ({
        site,
        type: "space_claim",
        status: "pending",
        targetType: "space",
        targetId: space.slug,
        title: `空间认领：${space.title}`,
        reason: `${input.olderThanDays} 天未维护，建议重新确认维护者。`,
        payload: {
          spaceId: String(space.dbId),
          spaceSlug: space.slug,
          currentOwnerId: String(space.ownerId),
          candidateUserId: String(input.candidateUserId),
          lastActiveAt: lastActiveAt.toISOString(),
        },
      })),
    )
    .returning({ id: moderationTasks.id, targetId: moderationTasks.targetId });

  const taskIdBySlug = new Map(insertedTasks.map((row) => [row.targetId, row.id]));

  const notificationValues = toCreate
    .filter(({ space }) => taskIdBySlug.has(space.slug))
    .map(({ space }) => ({
      userId: input.candidateUserId,
      site,
      type: "claim" as const,
      title: "空间可以认领",
      content: `空间 ${space.title} 已较久无人维护，你可以参与认领。`,
      relatedType: "space",
      relatedId: space.dbId,
    }));

  if (notificationValues.length > 0) {
    await db.insert(notifications).values(notificationValues);
  }

  for (const { space, lastActiveAt } of toCreate) {
    const taskId = taskIdBySlug.get(space.slug);
    if (!taskId) {
      skippedCount += 1;
      continue;
    }
    items.push({
      taskId: String(taskId),
      spaceId: String(space.dbId),
      spaceSlug: space.slug,
      spaceTitle: space.title,
      currentOwnerId: String(space.ownerId),
      candidateUserId: String(input.candidateUserId),
      lastActiveAt: lastActiveAt.toISOString(),
    });
  }

  return { items, skippedCount };
}

export async function approveSpaceClaimTask(task: ModerationTaskRecord) {
  if (!db || task.type !== "space_claim") return null;

  const spaceSlug = stringPayload(task.payload, "spaceSlug") ?? task.targetId;
  const candidateUserId = numberPayload(task.payload, "candidateUserId");
  if (!spaceSlug || !candidateUserId) return null;

  const [before] = await db
    .select({
      id: knowledgeBases.id,
      slug: knowledgeBases.slug,
      ownerId: knowledgeBases.ownerId,
      claimedBy: knowledgeBases.claimedBy,
      isClaimed: knowledgeBases.isClaimed,
    })
    .from(knowledgeBases)
    .where(eq(knowledgeBases.slug, spaceSlug))
    .limit(1);

  if (!before) return null;

  const [after] = await db
    .update(knowledgeBases)
    .set({
      ownerId: candidateUserId,
      claimedBy: candidateUserId,
      isClaimed: true,
      updatedAt: new Date(),
    })
    .where(eq(knowledgeBases.slug, spaceSlug))
    .returning({
      id: knowledgeBases.id,
      slug: knowledgeBases.slug,
      ownerId: knowledgeBases.ownerId,
      claimedBy: knowledgeBases.claimedBy,
      isClaimed: knowledgeBases.isClaimed,
    });

  return after ? { before, after } : null;
}

function stringPayload(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  return typeof value === "string" ? value : null;
}

function numberPayload(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : null;
  }
  return null;
}
