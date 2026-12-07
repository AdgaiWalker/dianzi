import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  IDEA_REACTION_TYPES,
  type IdeaRecord,
  type IdeaStructureRecord,
} from "@dianzi/shared";
import { buildAiPretextMessages } from "../src/modules/ai-gateway/pretext";
import {
  applyReactionToggle,
  buildFallbackRefinement,
  buildRefineMessages,
  buildTagEdgesInvertedIndex,
  canAccessIdea,
  canonicalEdgePair,
  filterAndSortIdeas,
  IDEA_REFINE_SYSTEM_PROMPT,
  IdeaTagIndex,
  MAX_IDEA_SUMMARY_LENGTH,
  MAX_IDEA_TITLE_LENGTH,
  normalizeTag,
  normalizeTags,
  parsePositiveIntId,
  parseRefinedIdeaOutput,
  queryIdeasIndexed,
  reactionWeight,
  summarizeReactions,
  type IdeaTagsEntry,
  type ReactionState,
  type TagSimilarityEdge,
} from "../src/modules/ideas/engine";

/** Naive O(N^2) specification oracle for tag-similarity edge generation. */
function oracleBuildTagEdges(entries: readonly IdeaTagsEntry[]): TagSimilarityEdge[] {
  const deduped = new Map<number, string[]>();
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.ideaId) || entry.ideaId <= 0) continue;
    deduped.set(entry.ideaId, normalizeTags(entry.tags));
  }

  const list = [...deduped.entries()];
  const out: TagSimilarityEdge[] = [];

  for (let i = 0; i < list.length; i++) {
    const [idA, tagsA] = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const [idB, tagsB] = list[j];
      const setB = new Set(tagsB);
      const shared = tagsA.filter((t) => setB.has(t)).sort();
      if (shared.length === 0) continue;
      const sourceIdeaId = Math.min(idA, idB);
      const targetIdeaId = Math.max(idA, idB);
      out.push({
        sourceIdeaId,
        targetIdeaId,
        edgeType: "tag_similarity",
        score: shared.length * 10,
        sharedTags: shared,
        reason: `共享标签: ${shared.join(", ")}`,
      });
    }
  }

  return out.sort((a, b) => a.sourceIdeaId - b.sourceIdeaId || a.targetIdeaId - b.targetIdeaId);
}

const tagArb = fc.oneof(
  fc.constantFrom("AI", "ai", "  AI ", "校园", "效率", "工具", "  效率  ", "原型", "设计", "开源", "  ", ""),
  fc.string({ maxLength: 10 }),
);

const ideaEntryArb = fc.record({
  ideaId: fc.integer({ min: 1, max: 40 }),
  tags: fc.array(tagArb, { maxLength: 6 }),
});

describe("Ideas domain & algorithmic property tests (fast-check)", () => {
  describe("BUG-C01 / INV-IDEA-1: Prompt Inclusion & DIANZI Pretext", () => {
    it("buildRefineMessages always prepends system prompt before user message for arbitrary ideas", () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1, maxLength: 300 }),
          fc.string({ minLength: 1, maxLength: 40 }),
          (rawInput, sourceType) => {
            const messages = buildRefineMessages({ rawInput, sourceType });
            expect(messages).toHaveLength(2);
            expect(messages[0]).toEqual({ role: "system", content: IDEA_REFINE_SYSTEM_PROMPT });
            expect(messages[1].role).toBe("user");
            expect(messages[1].content).toContain(rawInput);
            expect(messages[1].content).toContain(sourceType);
          },
        ),
        { numRuns: 150 },
      );
    });

    it("buildAiPretextMessages uses DIANZI pretext (never PanGen) for ideas/refine and preserves caller messages", () => {
      fc.assert(
        fc.property(
          fc.constantFrom("cn" as const, "com" as const),
          fc.string({ minLength: 1, maxLength: 120 }),
          fc.string({ minLength: 1, maxLength: 40 }),
          (site, rawInput, sourceType) => {
            const callerMessages = buildRefineMessages({ rawInput, sourceType });
            const messages = buildAiPretextMessages({
              site,
              route: "ideas/refine",
              messages: callerMessages,
            });
            expect(messages).toHaveLength(callerMessages.length + 1);
            expect(messages[0].role).toBe("system");
            expect(messages[0].content).toContain("点子 DIANZI");
            expect(messages[0].content).toContain("ideas_refine");
            expect(messages[0].content).not.toContain("盘根校园");
            expect(messages[0].content).not.toContain("盘根 AI 指南针");
            expect(messages.slice(1)).toEqual(callerMessages);
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe("BUG-C02 / INV-IDEA-2: AI Output Schema Validity & Fallback Safety", () => {
    it("parseRefinedIdeaOutput never throws on arbitrary strings or malformed JSON and always yields a DB-safe schema-valid RefineIdeaResponse", () => {
      const malformedOutputArb = fc.oneof(
        fc.string(),
        fc.constant("null"),
        fc.constant("123"),
        fc.constant("[]"),
        fc.constant("{}"),
        fc.constant('{"title": 42, "summary": null, "tags": "not-an-array"}'),
        fc.constant('```json\n{"title": "   ", "solutions": [], "risks": [null, "  "]}\n```'),
        fc.dictionary(fc.string(), fc.anything()).map((obj) => JSON.stringify(obj)),
      );

      fc.assert(
        fc.property(
          fc.string({ minLength: 5, maxLength: 400 }),
          fc.constantFrom("life_observation", "work_efficiency", "random_spark"),
          malformedOutputArb,
          (rawInput, sourceType, outputText) => {
            const fallback = buildFallbackRefinement({ rawInput, sourceType });
            const parsed = parseRefinedIdeaOutput(outputText, fallback);

            expect(typeof parsed.title).toBe("string");
            expect(parsed.title.trim().length).toBeGreaterThan(0);
            expect(parsed.title.length).toBeLessThanOrEqual(MAX_IDEA_TITLE_LENGTH);

            expect(typeof parsed.summary).toBe("string");
            expect(parsed.summary.trim().length).toBeGreaterThan(0);
            expect(parsed.summary.length).toBeLessThanOrEqual(MAX_IDEA_SUMMARY_LENGTH);

            expect(typeof parsed.sourceScene).toBe("string");
            expect(parsed.sourceScene.trim().length).toBeGreaterThan(0);
            expect(typeof parsed.problem).toBe("string");
            expect(parsed.problem.trim().length).toBeGreaterThan(0);
            expect(typeof parsed.targetUsers).toBe("string");
            expect(parsed.targetUsers.trim().length).toBeGreaterThan(0);

            expect(Array.isArray(parsed.solutions)).toBe(true);
            expect(parsed.solutions.length).toBeGreaterThan(0);
            expect(Array.isArray(parsed.validationSteps)).toBe(true);
            expect(parsed.validationSteps.length).toBeGreaterThan(0);
            expect(Array.isArray(parsed.risks)).toBe(true);
            expect(parsed.risks.length).toBeGreaterThan(0);
            expect(Array.isArray(parsed.tags)).toBe(true);
            expect(parsed.tags.length).toBeGreaterThan(0);

            // Tags must be normalized and unique
            expect(parsed.tags).toEqual(normalizeTags(parsed.tags));
          },
        ),
        { numRuns: 300 },
      );
    });

    it("parseRefinedIdeaOutput clamps oversized title and summary to <= 255 chars and deduplicates case-variant tags", () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 260, maxLength: 600 }).filter((s) => s.trim().length > 255),
          fc.string({ minLength: 260, maxLength: 600 }).filter((s) => s.trim().length > 255),
          fc.array(tagArb, { minLength: 1, maxLength: 10 }),
          (longTitle, longSummary, rawTags) => {
            const fallback = buildFallbackRefinement({
              rawInput: "测试想法原始内容长度足够",
              sourceType: "work_efficiency",
            });
            const output = JSON.stringify({
              title: longTitle,
              summary: longSummary,
              tags: rawTags,
            });
            const parsed = parseRefinedIdeaOutput(output, fallback);
            expect(parsed.title.length).toBeLessThanOrEqual(MAX_IDEA_TITLE_LENGTH);
            expect(parsed.summary.length).toBeLessThanOrEqual(MAX_IDEA_SUMMARY_LENGTH);
            expect(new Set(parsed.tags).size).toBe(parsed.tags.length);
            for (const t of parsed.tags) {
              expect(t).toBe(normalizeTag(t));
            }
          },
        ),
        { numRuns: 150 },
      );
    });
  });

  describe("BUG-C04 / INV-QUERY-1: Tag-Filter Soundness, Null-Structure Exclusion & Indexed Equivalence", () => {
    const datasetArb = fc
      .array(
        fc.record({
          visibility: fc.constantFrom("public" as const, "private" as const),
          gravityScore: fc.integer({ min: 0, max: 500 }),
          createdOffsetMs: fc.integer({ min: 0, max: 1_000_000 }),
          hasStructure: fc.boolean(),
          tags: fc.array(tagArb, { maxLength: 5 }),
        }),
        { maxLength: 40 },
      )
      .map((specs) => {
        const ideas: IdeaRecord[] = [];
        const structures = new Map<number, IdeaStructureRecord>();
        const tagIndex = new IdeaTagIndex();
        const base = Date.UTC(2026, 4, 1);

        specs.forEach((spec, idx) => {
          const id = idx + 1;
          const createdAt = new Date(base + spec.createdOffsetMs);
          ideas.push({
            id,
            userId: 1,
            rawInput: `raw idea ${id}`,
            title: spec.hasStructure ? `title ${id}` : null,
            summary: spec.hasStructure ? `summary ${id}` : null,
            sourceType: "life_observation",
            visibility: spec.visibility,
            status: spec.hasStructure ? "waiting_response" : "thinking",
            allowCollaboration: true,
            gravityScore: spec.gravityScore,
            safetyStatus: "passed",
            createdAt,
            updatedAt: createdAt,
          });
          if (spec.hasStructure) {
            const structure: IdeaStructureRecord = {
              id,
              ideaId: id,
              structuredTitle: `title ${id}`,
              oneSentence: `summary ${id}`,
              sourceScene: "scene",
              problem: "problem",
              targetUsers: "users",
              possibleSolutions: ["s1"],
              validationSteps: ["v1"],
              risks: ["r1"],
              tags: spec.tags,
              aiModel: "glm-4-flash",
              createdAt,
              updatedAt: createdAt,
            };
            structures.set(id, structure);
            tagIndex.upsert(id, spec.tags);
          }
        });

        return {
          ideas,
          ideasById: new Map(ideas.map((i) => [i.id, i])),
          structures,
          tagIndex,
        };
      });

    it("filterAndSortIdeas excludes null-structure ideas whenever a non-empty tag filter is active", () => {
      fc.assert(
        fc.property(
          datasetArb,
          fc.constantFrom("AI", "ai", "  AI ", "效率", "校园", "nonexistent-tag"),
          fc.constantFrom("latest", "gravity"),
          (ds, tag, sort) => {
            const result = filterAndSortIdeas(ds.ideas, ds.structures, { sort, tag, limit: 100 });
            const expectedTag = normalizeTag(tag);
            for (const item of result.items) {
              expect(item.visibility).toBe("public");
              expect(ds.structures.has(item.id)).toBe(true);
              expect(item.tags).toContain(expectedTag);
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it("queryIdeasIndexed produces exact identical results to filterAndSortIdeas across arbitrary queries", () => {
      fc.assert(
        fc.property(
          datasetArb,
          fc.option(tagArb, { nil: undefined }),
          fc.constantFrom("latest", "gravity"),
          fc.integer({ min: -5, max: 30 }),
          fc.integer({ min: -5, max: 50 }),
          (ds, tag, sort, limit, offset) => {
            const oracle = filterAndSortIdeas(ds.ideas, ds.structures, { sort, tag, limit, offset });
            const indexed = queryIdeasIndexed(ds.ideasById, ds.structures, ds.tagIndex, {
              sort,
              tag,
              limit,
              offset,
            });
            expect(indexed).toEqual(oracle);
          },
        ),
        { numRuns: 250 },
      );
    });

    it("filterAndSortIdeas pagination slices are monotonic, pairwise disjoint, and preserve total count", () => {
      fc.assert(
        fc.property(
          datasetArb,
          fc.constantFrom("latest", "gravity"),
          fc.integer({ min: 1, max: 15 }),
          (ds, sort, pageSize) => {
            const all = filterAndSortIdeas(ds.ideas, ds.structures, { sort, limit: 100, offset: 0 });
            const seenIds = new Set<number>();
            const stitched: number[] = [];

            let offset = 0;
            while (true) {
              const page = filterAndSortIdeas(ds.ideas, ds.structures, {
                sort,
                limit: pageSize,
                offset,
              });
              expect(page.total).toBe(all.total);
              for (const item of page.items) {
                expect(seenIds.has(item.id)).toBe(false);
                seenIds.add(item.id);
                stitched.push(item.id);
              }
              if (!page.hasMore) break;
              offset += pageSize;
            }

            expect(stitched).toEqual(all.items.map((i) => i.id));
          },
        ),
        { numRuns: 150 },
      );
    });
  });

  describe("BUG-C05 / INV-GRAPH-1..5: O(N) Inverted Index Edge Auto-Linking & Graph Invariants", () => {
    it("buildTagEdgesInvertedIndex is exactly equivalent to the O(N^2) specification oracle", () => {
      fc.assert(
        fc.property(fc.array(ideaEntryArb, { maxLength: 35 }), (entries) => {
          const fast = buildTagEdgesInvertedIndex(entries);
          const oracle = oracleBuildTagEdges(entries);
          expect(fast).toEqual(oracle);
        }),
        { numRuns: 300 },
      );
    });

    it("buildTagEdgesInvertedIndex enforces irreflexivity, canonical ordering, uniqueness, and positive scores", () => {
      fc.assert(
        fc.property(fc.array(ideaEntryArb, { maxLength: 35 }), (entries) => {
          const edges = buildTagEdgesInvertedIndex(entries);
          const seenPairs = new Set<string>();
          for (const edge of edges) {
            expect(edge.sourceIdeaId).not.toBe(edge.targetIdeaId);
            expect(edge.sourceIdeaId).toBeLessThan(edge.targetIdeaId);
            expect(edge.score).toBe(edge.sharedTags.length * 10);
            expect(edge.score).toBeGreaterThan(0);
            const key = `${edge.sourceIdeaId}:${edge.targetIdeaId}:${edge.edgeType}`;
            expect(seenPairs.has(key)).toBe(false);
            seenPairs.add(key);
          }
        }),
        { numRuns: 250 },
      );
    });

    it("buildTagEdgesInvertedIndex is permutation-invariant and symmetric under duplicate or case-variant tags", () => {
      const uniqueEntriesArb = fc
        .uniqueArray(fc.integer({ min: 1, max: 50 }), { maxLength: 25 })
        .chain((ids) =>
          fc.tuple(...ids.map((ideaId) => fc.record({ ideaId: fc.constant(ideaId), tags: fc.array(tagArb, { maxLength: 5 }) }))),
        );

      fc.assert(
        fc.property(uniqueEntriesArb, (entries) => {
          const forward = buildTagEdgesInvertedIndex(entries);
          const reversed = buildTagEdgesInvertedIndex([...entries].reverse());
          expect(reversed).toEqual(forward);
        }),
        { numRuns: 200 },
      );

      // Explicit counterexample regression: ["AI", "AI", "AI"] vs ["ai"] must be symmetric with score 10
      const ab = buildTagEdgesInvertedIndex([
        { ideaId: 1, tags: ["AI", "AI", "AI"] },
        { ideaId: 2, tags: ["ai"] },
      ]);
      const ba = buildTagEdgesInvertedIndex([
        { ideaId: 2, tags: ["ai"] },
        { ideaId: 1, tags: ["AI", "AI", "AI"] },
      ]);
      expect(ab).toEqual(ba);
      expect(ab).toHaveLength(1);
      expect(ab[0].score).toBe(10);
      expect(ab[0].sharedTags).toEqual(["ai"]);
    });

    it("IdeaTagIndex incremental upsert matches batch buildTagEdgesInvertedIndex and prunes stale edges when tags change", () => {
      fc.assert(
        fc.property(
          fc.array(ideaEntryArb, { minLength: 1, maxLength: 30 }),
          fc.integer({ min: 1, max: 40 }),
          fc.array(tagArb, { maxLength: 5 }),
          (initialEntries, updatedId, newTags) => {
            const index = new IdeaTagIndex();
            for (const entry of initialEntries) {
              index.upsert(entry.ideaId, entry.tags);
            }
            const incrementalEdges = index.upsert(updatedId, newTags);

            const batchEdges = buildTagEdgesInvertedIndex([
              ...initialEntries,
              { ideaId: updatedId, tags: newTags },
            ]).filter((e) => e.sourceIdeaId === updatedId || e.targetIdeaId === updatedId);

            expect(incrementalEdges).toEqual(batchEdges);

            // Clearing tags must remove all tag_similarity edges for updatedId
            const clearedEdges = index.upsert(updatedId, []);
            expect(clearedEdges).toEqual([]);
          },
        ),
        { numRuns: 200 },
      );
    });

    it("canonicalEdgePair rejects non-positive, non-integer, and self-loop pairs", () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.integer({ min: -20, max: 20 }), fc.double(), fc.constant(Number.NaN)),
          fc.oneof(fc.integer({ min: -20, max: 20 }), fc.double(), fc.constant(Number.NaN)),
          (a, b) => {
            const pair = canonicalEdgePair(a, b);
            const valid =
              Number.isSafeInteger(a) &&
              Number.isSafeInteger(b) &&
              a > 0 &&
              b > 0 &&
              a !== b;
            if (!valid) {
              expect(pair).toBeNull();
            } else {
              expect(pair).toEqual([Math.min(a, b), Math.max(a, b)]);
            }
          },
        ),
        { numRuns: 250 },
      );
    });
  });

  describe("BUG-C06 / INV-REACT-1..3: Reaction Toggle Involution & Gravity Score Conservation", () => {
    const reactionTypeArb = fc.constantFrom(...IDEA_REACTION_TYPES);

    it("applyReactionToggle is an involution: toggling the same (user, type) twice restores exact state", () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 100 }),
          fc.integer({ min: 1, max: 50 }),
          reactionTypeArb,
          fc.integer({ min: 0, max: 200 }),
          (ideaId, userId, type, baseScore) => {
            const initial: ReactionState = { gravityScore: baseScore, reactions: [] };
            const afterAdd = applyReactionToggle(initial, ideaId, userId, type, 1);
            expect(afterAdd.action).toBe("added");
            expect(afterAdd.state.gravityScore).toBe(baseScore + reactionWeight(type));
            expect(afterAdd.state.reactions).toHaveLength(1);

            const afterRemove = applyReactionToggle(afterAdd.state, ideaId, userId, type, 2);
            expect(afterRemove.action).toBe("removed");
            expect(afterRemove.state.gravityScore).toBe(baseScore);
            expect(afterRemove.state.reactions).toEqual([]);
          },
        ),
        { numRuns: 200 },
      );
    });

    it("applyReactionToggle preserves uniqueness, non-negativity, and exact gravityScore conservation across arbitrary sequences", () => {
      const actionArb = fc.record({
        userId: fc.integer({ min: 1, max: 10 }),
        type: reactionTypeArb,
      });

      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 100 }),
          fc.array(actionArb, { maxLength: 60 }),
          (baseScore, actions) => {
            const ideaId = 7;
            let state: ReactionState = { gravityScore: baseScore, reactions: [] };
            let nextId = 1;

            for (const action of actions) {
              const res = applyReactionToggle(state, ideaId, action.userId, action.type, nextId++);
              state = res.state;

              expect(state.gravityScore).toBeGreaterThanOrEqual(0);
              const keys = new Set(state.reactions.map((r) => `${r.ideaId}:${r.userId}:${r.reactionType}`));
              expect(keys.size).toBe(state.reactions.length);

              const expectedScore =
                baseScore +
                state.reactions.reduce(
                  (sum, r) => sum + reactionWeight(r.reactionType as (typeof IDEA_REACTION_TYPES)[number]),
                  0,
                );
              expect(state.gravityScore).toBe(expectedScore);

              const summary = summarizeReactions(state.reactions);
              expect(summary.total).toBe(state.reactions.length);
              const sumByType = Object.values(summary.byType).reduce((a, b) => a + b, 0);
              expect(sumByType).toBe(summary.total);
            }
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe("BUG-C11 / INV-PRIV-1 & BUG-C08: Visibility Guard & Positive Integer ID Parsing", () => {
    it("canAccessIdea allows anyone for public ideas and restricts private ideas strictly to owner or admin", () => {
      fc.assert(
        fc.property(
          fc.constantFrom("public", "private"),
          fc.option(fc.integer({ min: 1, max: 10 }), { nil: null }),
          fc.option(
            fc.record({
              sub: fc.integer({ min: 1, max: 10 }).map(String),
              name: fc.constant("User"),
              role: fc.constantFrom("visitor" as const, "user" as const, "editor" as const, "reviewer" as const, "operator" as const, "admin" as const),
              iat: fc.constant("1700000000"),
            }),
            { nil: null },
          ),
          (visibility, ownerId, actor) => {
            const allowed = canAccessIdea({ visibility, userId: ownerId }, actor);
            if (visibility === "public") {
              expect(allowed).toBe(true);
            } else {
              const expected =
                actor !== null &&
                (actor.role === "admin" || (ownerId !== null && Number(actor.sub) === ownerId));
              expect(allowed).toBe(expected);
            }
          },
        ),
        { numRuns: 250 },
      );
    });

    it("parsePositiveIntId accepts only positive base-10 safe integers and rejects 0, negatives, floats, and arbitrary non-numeric strings", () => {
      fc.assert(
        fc.property(fc.integer({ min: 1, max: 1_000_000 }), (n) => {
          expect(parsePositiveIntId(n)).toBe(n);
          expect(parsePositiveIntId(String(n))).toBe(n);
        }),
        { numRuns: 150 },
      );

      fc.assert(
        fc.property(
          fc.oneof(
            fc.integer({ min: -1000, max: 0 }).map(String),
            fc.double({ min: 0.1, max: 100, noInteger: true }).map(String),
            fc.constantFrom("0", "-1", "1.5", "1e2", "01", "12abc", "NaN", "Infinity", "", "   "),
          ),
          (bad) => {
            expect(parsePositiveIntId(bad)).toBeNull();
          },
        ),
        { numRuns: 150 },
      );
    });
  });
});
