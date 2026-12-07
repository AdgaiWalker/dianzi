import { and, asc, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import {
  isIdeaReactionType,
  normalizeOffsetPagination,
  type IdeaDetailRecord,
  type IdeaEdgeRecord,
  type IdeaListItem,
  type IdeaReactionRecord,
  type IdeaReactionToggleResult,
  type IdeaResponseRecord,
  type ListIdeasResponse,
} from "@dianzi/shared";
import { db } from "../../db/client";
import {
  ideas,
  ideaStructures,
  ideaReactions,
  ideaResponses,
  ideaEdges,
} from "../../db/schema";
import {
  canonicalEdgePair,
  computeTagEdgesForSingleIdea,
  normalizeTag,
  normalizeTags,
  reactionWeight,
  summarizeReactions,
  toIdeaAiStructure,
} from "./engine";
import type { SaveStructuredIdeaInput } from "./types";

export async function createRawIdea(
  userId: number | null,
  rawInput: string,
  sourceType: string,
  visibility: string = "public",
  allowCollaboration: boolean = true,
) {
  if (!db) {
    throw new Error("Database is not connected");
  }

  const [row] = await db
    .insert(ideas)
    .values({
      userId,
      rawInput,
      sourceType,
      visibility,
      status: "thinking",
      allowCollaboration,
      gravityScore: 0,
      safetyStatus: "passed",
    })
    .returning();

  return row;
}

export async function findIdeaById(id: number): Promise<IdeaDetailRecord | null> {
  if (!db) return null;

  const [ideaRows, structureRows, reactionRows, responseRows, edgeRows] = await Promise.all([
    db.select().from(ideas).where(eq(ideas.id, id)).limit(1),
    db.select().from(ideaStructures).where(eq(ideaStructures.ideaId, id)).limit(1),
    db
      .select()
      .from(ideaReactions)
      .where(eq(ideaReactions.ideaId, id))
      .orderBy(asc(ideaReactions.id)),
    db
      .select()
      .from(ideaResponses)
      .where(eq(ideaResponses.ideaId, id))
      .orderBy(asc(ideaResponses.createdAt), asc(ideaResponses.id)),
    db
      .select()
      .from(ideaEdges)
      .where(or(eq(ideaEdges.sourceIdeaId, id), eq(ideaEdges.targetIdeaId, id)))
      .orderBy(desc(ideaEdges.score), asc(ideaEdges.id)),
  ]);

  const ideaRow = ideaRows[0];
  if (!ideaRow) return null;

  const structureRow = structureRows[0] ?? null;
  const tags = structureRow ? normalizeTags(structureRow.tags) : [];
  const reactions: IdeaReactionRecord[] = reactionRows;
  const responses: IdeaResponseRecord[] = responseRows;
  const edges: IdeaEdgeRecord[] = edgeRows;

  return {
    ...ideaRow,
    structure: structureRow,
    tags,
    aiStructure: toIdeaAiStructure(structureRow),
    reactions,
    reactionSummary: summarizeReactions(reactions),
    responses,
    edges,
  };
}

export async function saveStructuredResult(ideaId: number, input: SaveStructuredIdeaInput) {
  if (!db) {
    throw new Error("Database is not connected");
  }

  const normalizedTags = normalizeTags(input.tags);
  const now = new Date();

  await db
    .update(ideas)
    .set({
      title: input.title,
      summary: input.summary,
      status: "waiting_response",
      updatedAt: now,
    })
    .where(eq(ideas.id, ideaId));

  const [existing] = await db
    .select()
    .from(ideaStructures)
    .where(eq(ideaStructures.ideaId, ideaId))
    .limit(1);

  const row = existing
    ? (
        await db
          .update(ideaStructures)
          .set({
            structuredTitle: input.title,
            oneSentence: input.summary,
            sourceScene: input.sourceScene,
            problem: input.aiStructure.problem,
            targetUsers: input.aiStructure.targetUsers,
            possibleSolutions: input.aiStructure.possibleSolutions,
            validationSteps: input.aiStructure.validationSteps,
            risks: input.aiStructure.risks,
            tags: normalizedTags,
            aiModel: input.aiModel,
            updatedAt: now,
          })
          .where(eq(ideaStructures.ideaId, ideaId))
          .returning()
      )[0]
    : (
        await db
          .insert(ideaStructures)
          .values({
            ideaId,
            structuredTitle: input.title,
            oneSentence: input.summary,
            sourceScene: input.sourceScene,
            problem: input.aiStructure.problem,
            targetUsers: input.aiStructure.targetUsers,
            possibleSolutions: input.aiStructure.possibleSolutions,
            validationSteps: input.aiStructure.validationSteps,
            risks: input.aiStructure.risks,
            tags: normalizedTags,
            aiModel: input.aiModel,
          })
          .returning()
      )[0];

  await linkByTagSimilarity(ideaId, normalizedTags);
  return row;
}

export async function queryIdeas(
  sort?: string,
  tag?: string,
  limit?: number,
  offset?: number,
): Promise<ListIdeasResponse> {
  const pagination = normalizeOffsetPagination(limit, offset, { defaultLimit: 50, maxLimit: 100 });
  if (!db) {
    return {
      items: [],
      total: 0,
      limit: pagination.limit,
      offset: pagination.offset,
      hasMore: false,
    };
  }

  const normalizedTag = tag ? normalizeTag(tag) : "";

  // Single LEFT JOIN query eliminates the N+1 query loop on idea_structures.
  const orderByClauses =
    sort === "gravity"
      ? [desc(ideas.gravityScore), desc(ideas.createdAt), desc(ideas.id)]
      : [desc(ideas.createdAt), desc(ideas.id)];

  const rows = await db
    .select({
      idea: ideas,
      structure: ideaStructures,
    })
    .from(ideas)
    .leftJoin(ideaStructures, eq(ideas.id, ideaStructures.ideaId))
    .where(eq(ideas.visibility, "public"))
    .orderBy(...orderByClauses);

  const matched: IdeaListItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const { idea, structure } = rows[i];
    const tags = structure ? normalizeTags(structure.tags) : [];

    // Exclude null-structure ideas as well as non-matching ideas when filtering by tag.
    if (normalizedTag && !tags.includes(normalizedTag)) {
      continue;
    }

    matched.push({
      ...idea,
      tags,
      aiStructure: toIdeaAiStructure(structure),
    });
  }

  const paged =
    pagination.offset >= matched.length
      ? []
      : matched.slice(pagination.offset, pagination.offset + pagination.limit);

  return {
    items: paged,
    total: matched.length,
    limit: pagination.limit,
    offset: pagination.offset,
    hasMore: pagination.offset + paged.length < matched.length,
  };
}

export async function toggleReaction(
  ideaId: number,
  userId: number,
  reactionType: string,
): Promise<IdeaReactionToggleResult> {
  if (!db) {
    throw new Error("Database is not connected");
  }
  if (!isIdeaReactionType(reactionType)) {
    throw new Error(`Invalid reaction type: ${reactionType}`);
  }

  const weight = reactionWeight(reactionType);

  const [existing] = await db
    .select()
    .from(ideaReactions)
    .where(
      and(
        eq(ideaReactions.ideaId, ideaId),
        eq(ideaReactions.userId, userId),
        eq(ideaReactions.reactionType, reactionType),
      ),
    )
    .limit(1);

  let action: "added" | "removed";
  let reaction: IdeaReactionRecord | null = null;
  let updatedIdea: { gravityScore: number } | undefined;

  if (existing) {
    await db.delete(ideaReactions).where(eq(ideaReactions.id, existing.id));
    [updatedIdea] = await db
      .update(ideas)
      .set({
        gravityScore: sql`GREATEST(0, ${ideas.gravityScore} - ${weight})`,
        updatedAt: new Date(),
      })
      .where(eq(ideas.id, ideaId))
      .returning({ gravityScore: ideas.gravityScore });
    action = "removed";
  } else {
    const [inserted] = await db
      .insert(ideaReactions)
      .values({
        ideaId,
        userId,
        reactionType,
      })
      .returning();
    reaction = inserted;
    [updatedIdea] = await db
      .update(ideas)
      .set({
        gravityScore: sql`${ideas.gravityScore} + ${weight}`,
        updatedAt: new Date(),
      })
      .where(eq(ideas.id, ideaId))
      .returning({ gravityScore: ideas.gravityScore });
    action = "added";
  }

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(ideaReactions)
    .where(eq(ideaReactions.ideaId, ideaId));

  return {
    action,
    ideaId,
    userId,
    reactionType,
    reaction,
    gravityScore: updatedIdea?.gravityScore ?? 0,
    reactionCount: countRow?.count ?? 0,
  };
}

export async function createResponse(
  ideaId: number,
  userId: number,
  responseType: string,
  content: string,
  linkedIdeaId?: number,
) {
  if (!db) {
    throw new Error("Database is not connected");
  }

  const [row] = await db
    .insert(ideaResponses)
    .values({
      ideaId,
      userId,
      responseType,
      content,
      linkedIdeaId,
    })
    .returning();

  await db
    .update(ideas)
    .set({
      gravityScore: sql`${ideas.gravityScore} + 5`,
      updatedAt: new Date(),
    })
    .where(eq(ideas.id, ideaId));

  if (linkedIdeaId && linkedIdeaId !== ideaId) {
    await upsertEdge(
      ideaId,
      linkedIdeaId,
      "discussion_link",
      15,
      `回应讨论提及关联: "${content.slice(0, 50)}..."`,
    );
  }

  return row;
}

export async function upsertEdge(
  sourceId: number,
  targetId: number,
  edgeType: string,
  scoreValue: number,
  reason: string,
) {
  if (!db) return null;
  const pair = canonicalEdgePair(sourceId, targetId);
  if (!pair) return null;

  const [uSourceId, uTargetId] = pair;

  const [existing] = await db
    .select()
    .from(ideaEdges)
    .where(
      and(
        eq(ideaEdges.sourceIdeaId, uSourceId),
        eq(ideaEdges.targetIdeaId, uTargetId),
        eq(ideaEdges.edgeType, edgeType),
      ),
    )
    .limit(1);

  if (existing) {
    const nextScore =
      edgeType === "tag_similarity" ? scoreValue : existing.score + scoreValue;
    const [row] = await db
      .update(ideaEdges)
      .set({
        score: nextScore,
        reason,
      })
      .where(eq(ideaEdges.id, existing.id))
      .returning();
    return row;
  }

  const [row] = await db
    .insert(ideaEdges)
    .values({
      sourceIdeaId: uSourceId,
      targetIdeaId: uTargetId,
      edgeType,
      score: scoreValue,
      reason,
    })
    .returning();
  return row;
}

/**
 * Synchronize tag_similarity edges for `ideaId`:
 * - Fetches only candidate structures sharing >= 1 normalized tag (avoids full table scan).
 * - Sets score deterministically to `sharedUniqueTags.length * 10` (idempotent on re-refine).
 * - Prunes stale tag_similarity edges when tags are removed.
 * - Batch-deletes stale edges and batch-inserts new edges.
 */
export async function linkByTagSimilarity(ideaId: number, rawTags: string[]) {
  if (!db) return;

  const uniqueTags = normalizeTags(rawTags);
  const existingEdges = await db
    .select()
    .from(ideaEdges)
    .where(
      and(
        eq(ideaEdges.edgeType, "tag_similarity"),
        or(eq(ideaEdges.sourceIdeaId, ideaId), eq(ideaEdges.targetIdeaId, ideaId)),
      ),
    );

  if (uniqueTags.length === 0) {
    if (existingEdges.length > 0) {
      await db.delete(ideaEdges).where(inArray(ideaEdges.id, existingEdges.map((e) => e.id)));
    }
    return;
  }

  const tagArraySql = sql`ARRAY[${sql.join(
    uniqueTags.map((tag) => sql`${tag}`),
    sql`, `,
  )}]::text[]`;

  const candidateStructures = await db
    .select({
      ideaId: ideaStructures.ideaId,
      tags: ideaStructures.tags,
    })
    .from(ideaStructures)
    .where(
      and(
        ne(ideaStructures.ideaId, ideaId),
        sql`EXISTS (
          SELECT 1
          FROM jsonb_array_elements_text(${ideaStructures.tags}) AS elem(tag)
          WHERE lower(btrim(elem.tag)) = ANY(${tagArraySql})
        )`,
      ),
    );

  const desiredEdges = computeTagEdgesForSingleIdea(ideaId, uniqueTags, candidateStructures);
  const existingByPair = new Map(
    existingEdges.map((edge) => [`${edge.sourceIdeaId}:${edge.targetIdeaId}`, edge]),
  );
  const desiredPairs = new Set<string>();

  const toInsert: Array<{
    sourceIdeaId: number;
    targetIdeaId: number;
    edgeType: string;
    score: number;
    reason: string;
  }> = [];
  const toUpdate: Array<{ id: number; score: number; reason: string }> = [];

  for (let i = 0; i < desiredEdges.length; i++) {
    const desired = desiredEdges[i];
    const key = `${desired.sourceIdeaId}:${desired.targetIdeaId}`;
    desiredPairs.add(key);

    const existing = existingByPair.get(key);
    if (!existing) {
      toInsert.push({
        sourceIdeaId: desired.sourceIdeaId,
        targetIdeaId: desired.targetIdeaId,
        edgeType: desired.edgeType,
        score: desired.score,
        reason: desired.reason,
      });
    } else if (existing.score !== desired.score || existing.reason !== desired.reason) {
      toUpdate.push({
        id: existing.id,
        score: desired.score,
        reason: desired.reason,
      });
    }
  }

  const staleIds = existingEdges
    .filter((edge) => !desiredPairs.has(`${edge.sourceIdeaId}:${edge.targetIdeaId}`))
    .map((edge) => edge.id);

  if (staleIds.length > 0) {
    await db.delete(ideaEdges).where(inArray(ideaEdges.id, staleIds));
  }

  if (toInsert.length > 0) {
    await db.insert(ideaEdges).values(toInsert).onConflictDoNothing();
  }

  if (toUpdate.length > 0) {
    await Promise.all(
      toUpdate.map((item) =>
        db!
          .update(ideaEdges)
          .set({ score: item.score, reason: item.reason })
          .where(eq(ideaEdges.id, item.id)),
      ),
    );
  }
}
