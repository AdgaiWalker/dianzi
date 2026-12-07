import {
  isIdeaReactionType,
  normalizeOffsetPagination,
  normalizeStringArray,
  safeParseJsonObject,
  type ChatMessage,
  type IdeaAiStructure,
  type IdeaListItem,
  type IdeaReactionRecord,
  type IdeaReactionSummary,
  type IdeaReactionType,
  type IdeaRecord,
  type IdeaStructureRecord,
  type ListIdeasResponse,
  type RefineIdeaResponse,
} from "@dianzi/shared";
import type { AuthTokenPayload } from "../../lib/auth";

export const MAX_IDEA_TITLE_LENGTH = 255;
export const MAX_IDEA_SUMMARY_LENGTH = 255;

export const IDEA_REFINE_SYSTEM_PROMPT = `你是「点子 DIANZI」平台的 AI 结构化整理引擎。
你的任务是将用户模糊、零碎的想法整理成清晰、可讨论、可验证的点子规划。
要求：
- 保持真实、具体，不夸大，不营销化。
- 不要承诺结果，不替用户下绝对可行的结论。
- 必须严格只返回一个 JSON 对象，结构如下：
{
  "title": "点子标题（不超过20字）",
  "summary": "一句话简介（不超过50字）",
  "sourceScene": "来源场景分析",
  "problem": "用户想解决的痛点/问题",
  "targetUsers": "可能需要它的人/目标群体",
  "solutions": ["可能实现方向1", "可能实现方向2"],
  "validationSteps": ["下一步验证建议1", "下一步验证建议2"],
  "risks": ["潜在风险1", "潜在风险2"],
  "tags": ["标签1", "标签2", "标签3"]
}`;

export interface TagSimilarityEdge {
  sourceIdeaId: number;
  targetIdeaId: number;
  edgeType: "tag_similarity";
  score: number;
  sharedTags: string[];
  reason: string;
}

export interface IdeaTagsEntry {
  ideaId: number;
  tags: readonly string[];
}

/** Strict positive base-10 safe integer parser for route IDs. */
export function parsePositiveIntId(raw: string | number | undefined | null): number | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** Normalize a single tag: trim whitespace and lowercase for case-insensitive canonical matching. */
export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}

/** Normalize and deduplicate a tag list, preserving first-seen order. */
export function normalizeTags(tags: unknown): string[] {
  if (Array.isArray(tags)) {
    const len = tags.length;
    if (len === 0) return [];
    // Fast path for flat string arrays (99%+ of calls)
    let allFlatStrings = true;
    for (let i = 0; i < len; i++) {
      if (typeof tags[i] !== "string") {
        allFlatStrings = false;
        break;
      }
    }
    if (allFlatStrings) {
      if (len === 1) {
        const single = (tags[0] as string).trim().toLowerCase();
        return single ? [single] : [];
      }
      const seen = new Set<string>();
      const out: string[] = [];
      for (let i = 0; i < len; i++) {
        const normalized = (tags[i] as string).trim().toLowerCase();
        if (normalized && !seen.has(normalized)) {
          seen.add(normalized);
          out.push(normalized);
        }
      }
      return out;
    }
  }

  const raw = normalizeStringArray(tags);
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const normalized = normalizeTag(raw[i]);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

/** Canonical undirected edge endpoints: strictly irreflexive (source < target) and positive integers. */
export function canonicalEdgePair(sourceId: number, targetId: number): [number, number] | null {
  if (
    !Number.isSafeInteger(sourceId) ||
    !Number.isSafeInteger(targetId) ||
    sourceId <= 0 ||
    targetId <= 0 ||
    sourceId === targetId
  ) {
    return null;
  }
  return sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId];
}

export function buildTagSimilarityReason(sharedTags: readonly string[]): string {
  return `共享标签: ${sharedTags.join(", ")}`;
}

/**
 * Inverted tag index for O(N) auto-linking and O(1) tag-filtered plaza queries.
 */
export class IdeaTagIndex {
  private readonly tagToIdeas = new Map<string, Set<number>>();
  private readonly ideaToTags = new Map<number, string[]>();

  upsert(ideaId: number, rawTags: readonly string[]): TagSimilarityEdge[] {
    if (!Number.isSafeInteger(ideaId) || ideaId <= 0) return [];
    const normalized = normalizeTags(rawTags);
    const previous = this.ideaToTags.get(ideaId);

    if (previous) {
      for (let i = 0; i < previous.length; i++) {
        const set = this.tagToIdeas.get(previous[i]);
        if (set) {
          set.delete(ideaId);
          if (set.size === 0) this.tagToIdeas.delete(previous[i]);
        }
      }
    }

    this.ideaToTags.set(ideaId, normalized);
    for (let i = 0; i < normalized.length; i++) {
      const tag = normalized[i];
      let set = this.tagToIdeas.get(tag);
      if (!set) {
        set = new Set<number>();
        this.tagToIdeas.set(tag, set);
      }
      set.add(ideaId);
    }

    return this.findEdgesForIdea(ideaId, normalized);
  }

  remove(ideaId: number): void {
    const previous = this.ideaToTags.get(ideaId);
    if (!previous) return;
    for (let i = 0; i < previous.length; i++) {
      const set = this.tagToIdeas.get(previous[i]);
      if (set) {
        set.delete(ideaId);
        if (set.size === 0) this.tagToIdeas.delete(previous[i]);
      }
    }
    this.ideaToTags.delete(ideaId);
  }

  findIdeaIdsByTag(tag: string): ReadonlySet<number> {
    const normalized = normalizeTag(tag);
    if (!normalized) return new Set<number>();
    return this.tagToIdeas.get(normalized) ?? new Set<number>();
  }

  findEdgesForIdea(ideaId: number, rawTags: readonly string[]): TagSimilarityEdge[] {
    if (!Number.isSafeInteger(ideaId) || ideaId <= 0) return [];
    const uniqueTags = normalizeTags(rawTags);
    if (uniqueTags.length === 0) return [];

    const sharedByOther = new Map<number, string[]>();
    for (let i = 0; i < uniqueTags.length; i++) {
      const tag = uniqueTags[i];
      const postings = this.tagToIdeas.get(tag);
      if (!postings) continue;
      for (const otherId of postings) {
        if (otherId === ideaId) continue;
        let shared = sharedByOther.get(otherId);
        if (!shared) {
          shared = [tag];
          sharedByOther.set(otherId, shared);
        } else {
          shared.push(tag);
        }
      }
    }

    const edges: TagSimilarityEdge[] = [];
    for (const [otherId, sharedTags] of sharedByOther) {
      const pair = canonicalEdgePair(ideaId, otherId);
      if (!pair) continue;
      sharedTags.sort();
      edges.push({
        sourceIdeaId: pair[0],
        targetIdeaId: pair[1],
        edgeType: "tag_similarity",
        score: sharedTags.length * 10,
        sharedTags,
        reason: buildTagSimilarityReason(sharedTags),
      });
    }

    edges.sort((a, b) => a.sourceIdeaId - b.sourceIdeaId || a.targetIdeaId - b.targetIdeaId);
    return edges;
  }

  size(): number {
    return this.ideaToTags.size;
  }
}

/**
 * Compute all canonical tag-similarity edges across a set of ideas in O(N * T + E)
 * using an inverted tag index (replacing the O(N^2 * T^2) nested scan).
 *
 * Guarantees:
 * - Irreflexivity: sourceIdeaId !== targetIdeaId
 * - Canonical ordering: sourceIdeaId < targetIdeaId
 * - Uniqueness: at most one edge per (sourceIdeaId, targetIdeaId, "tag_similarity")
 * - Symmetry & determinism: identical output for any input permutation; normalized deduped tags
 */
export function buildTagEdgesInvertedIndex(entries: readonly IdeaTagsEntry[]): TagSimilarityEdge[] {
  // Deduplicate by ideaId (last entry wins, matching unique constraint on idea_structures.idea_id)
  const dedupedById = new Map<number, string[]>();
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!Number.isSafeInteger(entry.ideaId) || entry.ideaId <= 0) continue;
    dedupedById.set(entry.ideaId, normalizeTags(entry.tags));
  }

  const postings = new Map<string, number[]>();
  const edges: TagSimilarityEdge[] = [];

  for (const [ideaId, uniqueTags] of dedupedById) {
    const tagLen = uniqueTags.length;
    if (tagLen === 0) continue;

    let sharedByOther: Map<number, string[]> | null = null;
    for (let t = 0; t < tagLen; t++) {
      const tag = uniqueTags[t];
      const existingList = postings.get(tag);
      if (existingList) {
        if (!sharedByOther) sharedByOther = new Map<number, string[]>();
        for (let k = 0; k < existingList.length; k++) {
          const otherId = existingList[k];
          const shared = sharedByOther.get(otherId);
          if (shared === undefined) {
            sharedByOther.set(otherId, [tag]);
          } else {
            shared.push(tag);
          }
        }
        existingList.push(ideaId);
      } else {
        postings.set(tag, [ideaId]);
      }
    }

    if (sharedByOther) {
      for (const [otherId, sharedTags] of sharedByOther) {
        const sourceIdeaId = ideaId < otherId ? ideaId : otherId;
        const targetIdeaId = ideaId < otherId ? otherId : ideaId;
        if (sharedTags.length > 1) sharedTags.sort();
        edges.push({
          sourceIdeaId,
          targetIdeaId,
          edgeType: "tag_similarity",
          score: sharedTags.length * 10,
          sharedTags,
          reason:
            sharedTags.length === 1
              ? `共享标签: ${sharedTags[0]}`
              : buildTagSimilarityReason(sharedTags),
        });
      }
    }
  }

  edges.sort((a, b) => a.sourceIdeaId - b.sourceIdeaId || a.targetIdeaId - b.targetIdeaId);
  return edges;
}

/**
 * Compute tag-similarity edges between one target idea and a list of other structures.
 */
export function computeTagEdgesForSingleIdea(
  ideaId: number,
  tags: readonly string[],
  others: readonly IdeaTagsEntry[],
): TagSimilarityEdge[] {
  if (!Number.isSafeInteger(ideaId) || ideaId <= 0) return [];
  const uniqueTags = normalizeTags(tags);
  if (uniqueTags.length === 0) return [];

  const tagSet = new Set(uniqueTags);
  const edgesByPair = new Map<string, TagSimilarityEdge>();

  for (let i = 0; i < others.length; i++) {
    const other = others[i];
    const pair = canonicalEdgePair(ideaId, other.ideaId);
    if (!pair) continue;

    const otherUniqueTags = normalizeTags(other.tags);
    const sharedTags: string[] = [];
    for (let j = 0; j < otherUniqueTags.length; j++) {
      if (tagSet.has(otherUniqueTags[j])) {
        sharedTags.push(otherUniqueTags[j]);
      }
    }

    if (sharedTags.length === 0) continue;
    sharedTags.sort();
    const key = `${pair[0]}:${pair[1]}`;
    edgesByPair.set(key, {
      sourceIdeaId: pair[0],
      targetIdeaId: pair[1],
      edgeType: "tag_similarity",
      score: sharedTags.length * 10,
      sharedTags,
      reason: buildTagSimilarityReason(sharedTags),
    });
  }

  return [...edgesByPair.values()].sort(
    (a, b) => a.sourceIdeaId - b.sourceIdeaId || a.targetIdeaId - b.targetIdeaId,
  );
}

/** Map a structure row to the public IdeaAiStructure contract. */
export function toIdeaAiStructure(structure: IdeaStructureRecord | null | undefined): IdeaAiStructure | undefined {
  if (!structure) return undefined;
  return {
    sourceScene: structure.sourceScene ?? null,
    problem: structure.problem ?? "",
    targetUsers: structure.targetUsers ?? "",
    possibleSolutions: structure.possibleSolutions ?? [],
    validationSteps: structure.validationSteps ?? [],
    risks: structure.risks ?? [],
    aiModel: structure.aiModel ?? null,
  };
}

function toTimestamp(value: string | Date): number {
  const ts = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ts) ? ts : 0;
}

export function compareIdeas(a: IdeaRecord, b: IdeaRecord, sort?: string): number {
  if (sort === "gravity") {
    return (
      b.gravityScore - a.gravityScore ||
      toTimestamp(b.createdAt) - toTimestamp(a.createdAt) ||
      b.id - a.id
    );
  }
  return toTimestamp(b.createdAt) - toTimestamp(a.createdAt) || b.id - a.id;
}

/**
 * Pure spec oracle for querying public ideas with normalized tag filtering,
 * deterministic tie-broken sorting, and safe pagination.
 * Fixes null-structure leak: when `tag` is non-empty, ideas with `structure === null` are EXCLUDED.
 */
export function filterAndSortIdeas(
  allIdeas: readonly IdeaRecord[],
  structuresByIdeaId: ReadonlyMap<number, IdeaStructureRecord>,
  options: { sort?: string; tag?: string; limit?: number; offset?: number } = {},
): ListIdeasResponse {
  const normalizedTag = options.tag ? normalizeTag(options.tag) : "";
  const { limit, offset } = normalizeOffsetPagination(options.limit, options.offset, {
    defaultLimit: 50,
    maxLimit: 100,
  });

  const matched: IdeaListItem[] = [];
  for (let i = 0; i < allIdeas.length; i++) {
    const idea = allIdeas[i];
    if (idea.visibility !== "public") continue;

    const structure = structuresByIdeaId.get(idea.id) ?? null;
    const tags = structure ? normalizeTags(structure.tags) : [];

    if (normalizedTag && !tags.includes(normalizedTag)) {
      continue;
    }

    matched.push({
      ...idea,
      tags,
      aiStructure: toIdeaAiStructure(structure),
    });
  }

  matched.sort((a, b) => compareIdeas(a, b, options.sort));
  const paged = offset >= matched.length ? [] : matched.slice(offset, offset + limit);

  return {
    items: paged,
    total: matched.length,
    limit,
    offset,
    hasMore: offset + paged.length < matched.length,
  };
}

/**
 * O(1) tag-indexed query equivalent to `filterAndSortIdeas`.
 */
export function queryIdeasIndexed(
  ideasById: ReadonlyMap<number, IdeaRecord>,
  structuresByIdeaId: ReadonlyMap<number, IdeaStructureRecord>,
  tagIndex: IdeaTagIndex,
  options: { sort?: string; tag?: string; limit?: number; offset?: number } = {},
): ListIdeasResponse {
  const normalizedTag = options.tag ? normalizeTag(options.tag) : "";
  if (!normalizedTag) {
    return filterAndSortIdeas([...ideasById.values()], structuresByIdeaId, options);
  }

  const { limit, offset } = normalizeOffsetPagination(options.limit, options.offset, {
    defaultLimit: 50,
    maxLimit: 100,
  });

  const candidateIds = tagIndex.findIdeaIdsByTag(normalizedTag);
  const matched: IdeaListItem[] = [];

  for (const id of candidateIds) {
    const idea = ideasById.get(id);
    if (!idea || idea.visibility !== "public") continue;
    const structure = structuresByIdeaId.get(id) ?? null;
    if (!structure) continue;
    const tags = normalizeTags(structure.tags);
    if (!tags.includes(normalizedTag)) continue;

    matched.push({
      ...idea,
      tags,
      aiStructure: toIdeaAiStructure(structure),
    });
  }

  matched.sort((a, b) => compareIdeas(a, b, options.sort));
  const paged = offset >= matched.length ? [] : matched.slice(offset, offset + limit);

  return {
    items: paged,
    total: matched.length,
    limit,
    offset,
    hasMore: offset + paged.length < matched.length,
  };
}

/** Build AI refinement chat messages — ALWAYS includes system prompt before user prompt. */
export function buildRefineMessages(idea: { rawInput: string; sourceType: string }): ChatMessage[] {
  return [
    { role: "system", content: IDEA_REFINE_SYSTEM_PROMPT },
    {
      role: "user",
      content: `点子原始内容: "${idea.rawInput}"\n来源类别: "${idea.sourceType}"`,
    },
  ];
}

function clampString(value: string, maxLen: number): string {
  if (value.length <= maxLen) return value;
  return value.slice(0, maxLen);
}

/** Build deterministic, schema-valid fallback refinement for any raw idea. */
export function buildFallbackRefinement(idea: {
  rawInput: string;
  sourceType: string;
}): RefineIdeaResponse {
  const trimmedInput = idea.rawInput.trim() || "未命名点子";
  const rawTitle = trimmedInput.slice(0, 15) + (trimmedInput.length > 15 ? "..." : "");
  const rawSummary = trimmedInput.slice(0, 45) + (trimmedInput.length > 45 ? "..." : "");

  return {
    title: clampString(rawTitle, MAX_IDEA_TITLE_LENGTH),
    summary: clampString(rawSummary, MAX_IDEA_SUMMARY_LENGTH),
    sourceScene:
      idea.sourceType === "life_observation"
        ? "生活中的微小观察与启发"
        : "日常工作中发现的效率痛点",
    problem: "目前想法较为模糊，需要进行结构化和明确定义。",
    targetUsers: "对该领域有共同兴趣的同行者。",
    solutions: ["通过微信群或低代码工具快速搭建原型", "小范围调研目标用户"],
    validationSteps: ["发布到点子广场收集同频者反馈", "向潜在需求者发起 1v1 访谈"],
    risks: ["想法过于早期，商业路径不明确", "执行成本和时间精力有限"],
    tags: normalizeTags(["早期想法", "行动派"]),
  };
}

function nonEmptyStringOrFallback(value: unknown, fallback: string, maxLen?: number): string {
  if (typeof value !== "string") return maxLen ? clampString(fallback, maxLen) : fallback;
  const trimmed = value.trim();
  if (!trimmed) return maxLen ? clampString(fallback, maxLen) : fallback;
  return maxLen ? clampString(trimmed, maxLen) : trimmed;
}

function nonEmptyStringArrayOrFallback(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const normalized = normalizeStringArray(value);
  return normalized.length > 0 ? normalized : [...fallback];
}

/**
 * Parse and validate LLM refinement output safely.
 * Guarantees: NEVER throws on any string, always returns a complete, length-bounded,
 * tag-normalized RefineIdeaResponse matching DB column constraints (varchar(255)).
 */
export function parseRefinedIdeaOutput(
  outputText: string,
  fallback: RefineIdeaResponse,
): RefineIdeaResponse {
  const parsed = safeParseJsonObject(outputText);
  if (!parsed) {
    return {
      ...fallback,
      title: clampString(fallback.title, MAX_IDEA_TITLE_LENGTH),
      summary: clampString(fallback.summary, MAX_IDEA_SUMMARY_LENGTH),
      solutions: [...fallback.solutions],
      validationSteps: [...fallback.validationSteps],
      risks: [...fallback.risks],
      tags: normalizeTags(fallback.tags),
    };
  }

  const parsedTags = Array.isArray(parsed.tags) ? normalizeTags(parsed.tags) : [];
  const tags = parsedTags.length > 0 ? parsedTags : normalizeTags(fallback.tags);

  return {
    title: nonEmptyStringOrFallback(parsed.title, fallback.title, MAX_IDEA_TITLE_LENGTH),
    summary: nonEmptyStringOrFallback(parsed.summary, fallback.summary, MAX_IDEA_SUMMARY_LENGTH),
    sourceScene: nonEmptyStringOrFallback(parsed.sourceScene, fallback.sourceScene),
    problem: nonEmptyStringOrFallback(parsed.problem, fallback.problem),
    targetUsers: nonEmptyStringOrFallback(parsed.targetUsers, fallback.targetUsers),
    solutions: nonEmptyStringArrayOrFallback(parsed.solutions, fallback.solutions),
    validationSteps: nonEmptyStringArrayOrFallback(parsed.validationSteps, fallback.validationSteps),
    risks: nonEmptyStringArrayOrFallback(parsed.risks, fallback.risks),
    tags,
  };
}

/** Gravity score weight for each reaction type. */
export function reactionWeight(reactionType: IdeaReactionType): number {
  return reactionType === "can_help" ? 10 : 3;
}

export interface ReactionState {
  gravityScore: number;
  reactions: IdeaReactionRecord[];
}

export interface ReactionTransitionResult {
  action: "added" | "removed";
  reaction: IdeaReactionRecord | null;
  state: ReactionState;
}

/**
 * Pure reaction toggle transition satisfying:
 * - Uniqueness per (ideaId, userId, reactionType)
 * - Toggle involution: applying the same (userId, reactionType) twice restores exact state
 * - Gravity score conservation & non-negativity (gravityScore >= 0)
 */
export function applyReactionToggle(
  state: ReactionState,
  ideaId: number,
  userId: number,
  reactionType: string,
  nextReactionId: number,
  now: Date = new Date(),
): ReactionTransitionResult {
  if (!isIdeaReactionType(reactionType)) {
    throw new Error(`Invalid reaction type: ${reactionType}`);
  }

  const weight = reactionWeight(reactionType);
  const existingIndex = state.reactions.findIndex(
    (r) => r.ideaId === ideaId && r.userId === userId && r.reactionType === reactionType,
  );

  if (existingIndex >= 0) {
    const nextReactions = [
      ...state.reactions.slice(0, existingIndex),
      ...state.reactions.slice(existingIndex + 1),
    ];
    return {
      action: "removed",
      reaction: null,
      state: {
        gravityScore: Math.max(0, state.gravityScore - weight),
        reactions: nextReactions,
      },
    };
  }

  const created: IdeaReactionRecord = {
    id: nextReactionId,
    ideaId,
    userId,
    reactionType,
    createdAt: now,
  };

  return {
    action: "added",
    reaction: created,
    state: {
      gravityScore: Math.max(0, state.gravityScore) + weight,
      reactions: [...state.reactions, created],
    },
  };
}

export function summarizeReactions(reactions: readonly IdeaReactionRecord[]): IdeaReactionSummary {
  const byType: Record<string, number> = {};
  for (let i = 0; i < reactions.length; i++) {
    const type = reactions[i].reactionType;
    byType[type] = (byType[type] ?? 0) + 1;
  }
  return {
    total: reactions.length,
    byType,
  };
}

/** Visibility access control invariant: private ideas are readable/modifiable only by owner or admin. */
export function canAccessIdea(
  idea: { visibility: string; userId: number | null },
  actor: AuthTokenPayload | null,
): boolean {
  if (idea.visibility !== "private") return true;
  if (!actor) return false;
  if (actor.role === "admin") return true;
  const actorId = Number(actor.sub);
  return Number.isSafeInteger(actorId) && idea.userId !== null && actorId === idea.userId;
}
