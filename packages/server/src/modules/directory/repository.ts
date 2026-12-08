import { and, count, desc, eq, or, sql } from "drizzle-orm";
import {
  ALL_WORKSPACES_ID,
  DEFAULT_WORKSPACE_ID,
  normalizeWorkspaceId,
  type ContentCommentRecord,
  type CreatePlanRequest,
  type DirectoryContentRecord,
  type DirectoryContentStatus,
  type DirectoryContentType,
  type DirectoryFavoriteRecord,
  type ExportFormat,
  type PlanFeedbackRequest,
  type PlanRecord,
  type WorkspaceId,
} from "@dianzi/shared";
import { db } from "../../db/client";
import {
  contentComments,
  contentLikes,
  contentRecords,
  contentVersions,
  directoryFavorites,
  moderationTasks,
  solutionExports,
  solutionFeedbacks,
  solutions,
  users,
} from "../../db/schema";
import type { DirectoryModuleStatus } from "./types";

export function getDirectoryModuleStatus(): DirectoryModuleStatus {
  return { module: "directory", ready: true };
}

export async function listPublishedDirectoryItems(
  site: WorkspaceId = DEFAULT_WORKSPACE_ID,
  contentType?: DirectoryContentType,
): Promise<DirectoryContentRecord[]> {
  if (!db) return [];

  const safeSite = normalizeWorkspaceId(site);
  const conditions = [eq(contentRecords.site, safeSite), eq(contentRecords.status, "published")];
  if (contentType) conditions.push(eq(contentRecords.contentType, contentType));

  const rows = await db
    .select()
    .from(contentRecords)
    .where(and(...conditions))
    .orderBy(desc(contentRecords.publishedAt), desc(contentRecords.updatedAt))
    .limit(100);

  return rows.map(toDirectoryContentRecord);
}

export async function getPublishedDirectoryItem(
  site: WorkspaceId,
  idOrSlug: string,
): Promise<DirectoryContentRecord | null> {
  const row = await getPublishedContentRecordByIdOrSlug(site, idOrSlug);
  return row ? toDirectoryContentRecord(row) : null;
}

export async function searchDirectoryContent(site: WorkspaceId, query: string) {
  if (!db) return { items: [] as DirectoryContentRecord[], total: 0 };

  const safeSite = normalizeWorkspaceId(site);
  const pattern = `%${query.trim()}%`;
  const rows = await db
    .select()
    .from(contentRecords)
    .where(
      and(
        eq(contentRecords.site, safeSite),
        eq(contentRecords.status, "published"),
        sql`(${contentRecords.title} ilike ${pattern} or ${contentRecords.summary} ilike ${pattern} or ${contentRecords.body} ilike ${pattern})`,
      ),
    )
    .orderBy(desc(contentRecords.updatedAt))
    .limit(30);

  const items = rows.map(toDirectoryContentRecord);
  return { items, total: items.length };
}

export async function createPlan(site: WorkspaceId, userId: number, input: CreatePlanRequest) {
  if (!db) return null;

  const [row] = await db
    .insert(solutions)
    .values({
      site: normalizeWorkspaceId(site),
      userId,
      title: input.title.trim(),
      targetGoal: input.targetGoal.trim(),
      toolIds: input.itemIds,
      content: input.content,
    })
    .returning();

  return row ? toPlan(row) : null;
}

export async function listPlans(site: WorkspaceId, userId: number) {
  if (!db) return [];

  const rows = await db
    .select()
    .from(solutions)
    .where(and(eq(solutions.site, normalizeWorkspaceId(site)), eq(solutions.userId, userId)))
    .orderBy(desc(solutions.createdAt))
    .limit(100);

  return rows.map(toPlan);
}

export async function getPlan(site: WorkspaceId, userId: number, id: number) {
  if (!db) return null;

  const rows = await db
    .select()
    .from(solutions)
    .where(and(eq(solutions.site, normalizeWorkspaceId(site)), eq(solutions.userId, userId), eq(solutions.id, id)))
    .limit(1);

  return rows[0] ? toPlan(rows[0]) : null;
}

export async function deletePlan(site: WorkspaceId, userId: number, id: number) {
  if (!db) return null;

  const existing = await getPlan(site, userId, id);
  if (!existing) return false;

  await db.delete(solutionFeedbacks).where(eq(solutionFeedbacks.solutionId, id));
  await db.delete(solutionExports).where(eq(solutionExports.solutionId, id));
  await db.delete(solutions).where(and(eq(solutions.userId, userId), eq(solutions.id, id)));
  return true;
}

export async function recordPlanExport(site: WorkspaceId, userId: number, id: number, format: ExportFormat) {
  if (!db) return null;

  const plan = await getPlan(site, userId, id);
  if (!plan) return null;

  await db.insert(solutionExports).values({
    solutionId: id,
    userId,
    format,
  });

  return plan;
}

export async function recordPlanFeedback(
  site: WorkspaceId,
  userId: number,
  id: number,
  input: PlanFeedbackRequest,
) {
  if (!db) return null;

  const plan = await getPlan(site, userId, id);
  if (!plan) return null;

  const [row] = await db
    .insert(solutionFeedbacks)
    .values({
      solutionId: id,
      userId,
      helpful: input.helpful,
      note: input.note?.trim() || null,
    })
    .returning({
      id: solutionFeedbacks.id,
      helpful: solutionFeedbacks.helpful,
      note: solutionFeedbacks.note,
      createdAt: solutionFeedbacks.createdAt,
    });

  return row
    ? {
        id: String(row.id),
        planId: String(id),
        helpful: row.helpful,
        note: row.note,
        createdAt: row.createdAt.toISOString(),
      }
    : null;
}

export async function listDirectoryFavorites(userId: number) {
  if (!db) return [];

  const rows = await db
    .select()
    .from(directoryFavorites)
    .where(eq(directoryFavorites.userId, userId))
    .orderBy(desc(directoryFavorites.createdAt))
    .limit(200);

  return rows.map(toFavorite);
}

export async function createDirectoryFavorite(userId: number, targetType: string, targetId: string) {
  if (!db) return null;

  const existing = await db
    .select()
    .from(directoryFavorites)
    .where(
      and(
        eq(directoryFavorites.userId, userId),
        eq(directoryFavorites.targetType, targetType),
        eq(directoryFavorites.targetId, targetId),
      ),
    )
    .limit(1);
  if (existing[0]) return toFavorite(existing[0]);

  const [row] = await db
    .insert(directoryFavorites)
    .values({
      userId,
      targetType,
      targetId,
    })
    .returning();

  return row ? toFavorite(row) : null;
}

export async function deleteDirectoryFavorite(userId: number, targetType: string, targetId: string) {
  if (!db) return null;

  await db
    .delete(directoryFavorites)
    .where(
      and(
        eq(directoryFavorites.userId, userId),
        eq(directoryFavorites.targetType, targetType),
        eq(directoryFavorites.targetId, targetId),
      ),
    );

  return true;
}

export async function getUserDirectoryStats(site: WorkspaceId, userId: number) {
  if (!db) return null;

  const safeSite = normalizeWorkspaceId(site);
  const [planRows, favoriteRows, contentRows] = await Promise.all([
    db
      .select({ value: count() })
      .from(solutions)
      .where(and(eq(solutions.site, safeSite), eq(solutions.userId, userId))),
    db.select({ value: count() }).from(directoryFavorites).where(eq(directoryFavorites.userId, userId)),
    db
      .select({ value: count() })
      .from(contentRecords)
      .where(and(eq(contentRecords.site, safeSite), eq(contentRecords.ownerId, userId))),
  ]);

  return {
    planCount: Number(planRows[0]?.value ?? 0),
    favoriteCount: Number(favoriteRows[0]?.value ?? 0),
    contentCount: Number(contentRows[0]?.value ?? 0),
  };
}

export async function getPublishedContentRecordByIdOrSlug(site: WorkspaceId, idOrSlug: string) {
  if (!db) return null;

  const safeSite = normalizeWorkspaceId(site);
  const numericId = Number(idOrSlug);
  const whereTarget = Number.isInteger(numericId)
    ? or(eq(contentRecords.slug, idOrSlug), eq(contentRecords.id, numericId))
    : eq(contentRecords.slug, idOrSlug);

  const rows = await db
    .select()
    .from(contentRecords)
    .where(and(eq(contentRecords.site, safeSite), eq(contentRecords.status, "published"), whereTarget))
    .limit(1);

  return rows[0] ?? null;
}

export async function likeContentRecord(contentRecordId: number, userId: number) {
  if (!db) return null;

  await db.insert(contentLikes).values({ contentRecordId, userId }).onConflictDoNothing();
  const [{ value }] = await db
    .select({ value: count() })
    .from(contentLikes)
    .where(eq(contentLikes.contentRecordId, contentRecordId));

  return { liked: true, likeCount: Number(value ?? 0) };
}

export async function unlikeContentRecord(contentRecordId: number, userId: number) {
  if (!db) return null;

  await db
    .delete(contentLikes)
    .where(and(eq(contentLikes.contentRecordId, contentRecordId), eq(contentLikes.userId, userId)));
  const [{ value }] = await db
    .select({ value: count() })
    .from(contentLikes)
    .where(eq(contentLikes.contentRecordId, contentRecordId));

  return { liked: false, likeCount: Number(value ?? 0) };
}

export async function listContentComments(contentRecordId: number): Promise<ContentCommentRecord[]> {
  if (!db) return [];

  const rows = await db
    .select({
      id: contentComments.id,
      contentRecordId: contentComments.contentRecordId,
      userId: contentComments.userId,
      authorName: users.nickname,
      content: contentComments.content,
      createdAt: contentComments.createdAt,
    })
    .from(contentComments)
    .innerJoin(users, eq(contentComments.userId, users.id))
    .where(and(eq(contentComments.contentRecordId, contentRecordId), eq(contentComments.status, "published")))
    .orderBy(desc(contentComments.createdAt))
    .limit(100);

  return rows.map((row) => ({
    id: String(row.id),
    contentId: String(row.contentRecordId),
    userId: String(row.userId),
    authorName: row.authorName,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function createContentComment(
  contentRecordId: number,
  userId: number,
  content: string,
): Promise<ContentCommentRecord | null> {
  if (!db) return null;

  const [row] = await db
    .insert(contentComments)
    .values({ contentRecordId, userId, content, status: "published" })
    .returning();
  if (!row) return null;

  const [author] = await db.select({ nickname: users.nickname }).from(users).where(eq(users.id, userId)).limit(1);

  return {
    id: String(row.id),
    contentId: String(row.contentRecordId),
    userId: String(row.userId),
    authorName: author?.nickname ?? "成员",
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createContentRecord(input: {
  site: WorkspaceId;
  contentType: DirectoryContentType;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category?: string;
  metadata?: Record<string, unknown>;
  status?: DirectoryContentStatus;
  ownerId: number;
}) {
  if (!db) return null;

  const [row] = await db
    .insert(contentRecords)
    .values({
      site: normalizeWorkspaceId(input.site),
      contentType: input.contentType,
      slug: input.slug,
      title: input.title,
      summary: input.summary,
      body: input.body,
      category: input.category ?? "general",
      metadata: input.metadata ?? {},
      status: input.status ?? "draft",
      ownerId: input.ownerId,
      publishedAt: input.status === "published" ? new Date() : null,
    })
    .returning();

  return row ?? null;
}

export async function updateContentRecord(
  id: number,
  updates: {
    title?: string;
    summary?: string;
    body?: string;
    category?: string;
    metadata?: Record<string, unknown>;
    status?: string;
  },
) {
  if (!db) return null;

  const before = await getContentRecordById(id);
  if (!before) return null;

  const [after] = await db
    .update(contentRecords)
    .set({
      ...(updates.title !== undefined && { title: updates.title.trim() }),
      ...(updates.summary !== undefined && { summary: updates.summary.trim() }),
      ...(updates.body !== undefined && { body: updates.body }),
      ...(updates.category !== undefined && { category: updates.category }),
      ...(updates.metadata !== undefined && { metadata: updates.metadata }),
      ...(updates.status !== undefined && {
        status: updates.status,
        publishedAt: updates.status === "published" ? new Date() : before.publishedAt,
      }),
      updatedAt: new Date(),
    })
    .where(eq(contentRecords.id, id))
    .returning();

  return after ? { before, after } : null;
}

export async function createContentVersion(input: {
  contentRecordId: number;
  version: number;
  snapshot: Record<string, unknown>;
  editorId: number | null;
}) {
  if (!db) return null;

  const [row] = await db.insert(contentVersions).values(input).returning();
  return row ?? null;
}

export async function getLatestVersionNumber(contentRecordId: number) {
  if (!db) return 0;

  const rows = await db
    .select({ maxVersion: sql<number>`coalesce(max(${contentVersions.version}), 0)::int` })
    .from(contentVersions)
    .where(eq(contentVersions.contentRecordId, contentRecordId));

  return Number(rows[0]?.maxVersion ?? 0);
}

export async function listContentVersions(contentRecordId: number) {
  if (!db) return [];

  return db
    .select()
    .from(contentVersions)
    .where(eq(contentVersions.contentRecordId, contentRecordId))
    .orderBy(desc(contentVersions.version));
}

export async function listAllContent(site: string | null, contentType?: string, status?: string) {
  if (!db) return [];

  const conditions = [];
  if (site && site !== ALL_WORKSPACES_ID) conditions.push(eq(contentRecords.site, site));
  if (contentType) conditions.push(eq(contentRecords.contentType, contentType));
  if (status) conditions.push(eq(contentRecords.status, status));

  return db
    .select()
    .from(contentRecords)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(contentRecords.updatedAt))
    .limit(100);
}

export async function listMyContentRecords(site: WorkspaceId, ownerId: number) {
  if (!db) return [];

  const rows = await db
    .select()
    .from(contentRecords)
    .where(and(eq(contentRecords.site, normalizeWorkspaceId(site)), eq(contentRecords.ownerId, ownerId)))
    .orderBy(desc(contentRecords.updatedAt))
    .limit(100);

  return rows.map(toDirectoryContentRecord);
}

export async function getContentRecordById(id: number) {
  if (!db) return null;

  const rows = await db.select().from(contentRecords).where(eq(contentRecords.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getOwnedContentRecordById(ownerId: number, id: number) {
  if (!db) return null;

  const rows = await db
    .select()
    .from(contentRecords)
    .where(and(eq(contentRecords.id, id), eq(contentRecords.ownerId, ownerId)))
    .limit(1);

  return rows[0] ? toDirectoryContentRecord(rows[0]) : null;
}

export async function createDirectoryModerationTask(input: {
  site: WorkspaceId;
  type: string;
  targetType: string;
  targetId: string;
  title: string;
  reason?: string;
}) {
  if (!db) return null;

  const [row] = await db
    .insert(moderationTasks)
    .values({
      site: normalizeWorkspaceId(input.site),
      type: input.type,
      status: "pending",
      targetType: input.targetType,
      targetId: input.targetId,
      title: input.title,
      reason: input.reason ?? null,
    })
    .returning();

  return row ?? null;
}

export function toDirectoryContentRecord(row: typeof contentRecords.$inferSelect): DirectoryContentRecord {
  return {
    id: String(row.id),
    site: row.site,
    slug: row.slug,
    contentType: toContentType(row.contentType),
    title: row.title,
    summary: row.summary,
    body: row.body,
    category: row.category,
    metadata: row.metadata ?? {},
    status: toContentStatus(row.status),
    ownerId: row.ownerId ? String(row.ownerId) : null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toPlan(row: typeof solutions.$inferSelect): PlanRecord {
  return {
    id: String(row.id),
    userId: String(row.userId),
    title: row.title,
    targetGoal: row.targetGoal,
    itemIds: Array.isArray(row.toolIds) ? row.toolIds.map(String) : [],
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toFavorite(row: typeof directoryFavorites.$inferSelect): DirectoryFavoriteRecord {
  return {
    id: String(row.id),
    targetType: toContentType(row.targetType),
    targetId: row.targetId,
    createdAt: row.createdAt.toISOString(),
  };
}

function toContentType(value: string): DirectoryContentType {
  if (value === "collection" || value === "guide" || value === "update") return value;
  return "resource";
}

function toContentStatus(value: string): DirectoryContentStatus {
  if (value === "pending" || value === "published" || value === "rejected" || value === "archived") return value;
  return "draft";
}
