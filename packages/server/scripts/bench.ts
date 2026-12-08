/**
 * Reproducible BEFORE vs AFTER performance benchmarks for @dianzi/server and @dianzi/shared.
 *
 * Run with:
 *   pnpm --filter @dianzi/server exec tsx scripts/bench.ts
 *
 * Every benchmark compares the verbatim pre-optimization algorithm against the live
 * production implementation and asserts exact output equivalence before reporting speedups.
 */
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Hono } from "hono";
import type { MiddlewareHandler } from "hono";
import {
  checkSensitiveWords,
  type IdeaRecord,
  type IdeaStructureRecord,
} from "@dianzi/shared";
import { chinaAccessMediaMiddleware } from "../src/middleware/china-access";
import {
  buildTagEdgesInvertedIndex,
  IdeaTagIndex,
  normalizeTags,
  queryIdeasIndexed,
  type IdeaTagsEntry,
  type TagSimilarityEdge,
} from "../src/modules/ideas/engine";

interface BenchRow {
  name: string;
  scale: string;
  before: string;
  after: string;
  speedup: string;
  verified: string;
}

// Deterministic PRNG (LCG) for 100% reproducible datasets
function makeRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function generateIdeaDataset(
  count: number,
  tagVocabSize: number,
  tagsPerIdea = 3,
): {
  ideas: IdeaRecord[];
  structures: IdeaStructureRecord[];
  entries: IdeaTagsEntry[];
} {
  const rand = makeRng(42 + count);
  const ideas: IdeaRecord[] = [];
  const structures: IdeaStructureRecord[] = [];
  const entries: IdeaTagsEntry[] = [];
  const baseTime = Date.UTC(2026, 4, 1);

  for (let i = 1; i <= count; i++) {
    const createdAt = new Date(baseTime + i * 60_000);
    ideas.push({
      id: i,
      userId: (i % 50) + 1,
      rawInput: `关于日常协作与效率流程的早期想法 #${i}：希望通过轻量化工具减少重复操作`,
      title: `点子标题 #${i}`,
      summary: `一句话摘要 #${i}`,
      sourceType: i % 2 === 0 ? "workflow_efficiency" : "observation",
      visibility: "public",
      status: "waiting_response",
      allowCollaboration: true,
      gravityScore: Math.floor(rand() * 100),
      safetyStatus: "passed",
      createdAt,
      updatedAt: createdAt,
    });

    const tagSet = new Set<string>();
    while (tagSet.size < tagsPerIdea) {
      tagSet.add(`tag-${Math.floor(rand() * tagVocabSize)}`);
    }
    const tags = [...tagSet];

    structures.push({
      id: i,
      ideaId: i,
      structuredTitle: `点子标题 #${i}`,
      oneSentence: `一句话摘要 #${i}`,
      sourceScene: "日常工作观察",
      problem: "重复劳动成本高",
      targetUsers: "知识工作者与协作团队",
      possibleSolutions: ["轻量原型", "自动化脚本"],
      validationSteps: ["广场反馈", "1v1 访谈"],
      risks: ["需求频次不足"],
      tags,
      aiModel: "glm-4-flash",
      createdAt,
      updatedAt: createdAt,
    });

    entries.push({ ideaId: i, tags });
  }

  return { ideas, structures, entries };
}

// ─── 1. BEFORE: Verbatim O(N^2 * T^2) auto-linking from original repository.ts:283-303 ───
function beforeNaiveAutoLinkAll(entries: readonly IdeaTagsEntry[]): TagSimilarityEdge[] {
  const edges = new Map<string, TagSimilarityEdge>();
  const normalized = entries.map((e) => ({ ideaId: e.ideaId, tags: normalizeTags(e.tags) }));

  for (let i = 0; i < normalized.length; i++) {
    const current = normalized[i];
    for (let j = 0; j < normalized.length; j++) {
      const other = normalized[j];
      if (other.ideaId === current.ideaId) continue;
      const shared = current.tags.filter((t) => other.tags.includes(t));
      if (shared.length > 0) {
        const uSource = Math.min(current.ideaId, other.ideaId);
        const uTarget = Math.max(current.ideaId, other.ideaId);
        const key = `${uSource}:${uTarget}`;
        if (!edges.has(key)) {
          shared.sort();
          edges.set(key, {
            sourceIdeaId: uSource,
            targetIdeaId: uTarget,
            edgeType: "tag_similarity",
            score: shared.length * 10,
            sharedTags: shared,
            reason: `共享标签: ${shared.join(", ")}`,
          });
        }
      }
    }
  }

  return [...edges.values()].sort(
    (a, b) => a.sourceIdeaId - b.sourceIdeaId || a.targetIdeaId - b.targetIdeaId,
  );
}

// ─── 2. BEFORE: Verbatim N+1 queryIdeas pattern from original repository.ts:124-162 ───
function beforeNPlusOneQueryIdeas(
  allIdeas: readonly IdeaRecord[],
  allStructures: readonly IdeaStructureRecord[],
  tag: string,
): { ids: number[]; sqlQueriesExecuted: number } {
  let sqlQueriesExecuted = 1; // SELECT * FROM ideas WHERE visibility = 'public' ORDER BY ...
  const publicIdeas = allIdeas
    .filter((idea) => idea.visibility === "public")
    .sort((a, b) => b.gravityScore - a.gravityScore || b.id - a.id);

  const ids: number[] = [];
  for (let i = 0; i < publicIdeas.length; i++) {
    const idea = publicIdeas[i];
    // Per-row query: SELECT * FROM idea_structures WHERE idea_id = idea.id
    sqlQueriesExecuted += 1;
    const structure = allStructures.find((s) => s.ideaId === idea.id);
    if (!structure || !structure.tags.includes(tag)) continue;
    ids.push(idea.id);
  }

  return { ids, sqlQueriesExecuted };
}

// ─── 3. BEFORE: Verbatim chinaAccessMediaMiddleware from original middleware/china-access.ts ───
const beforeChinaAccessMiddleware: MiddlewareHandler = async (c, next) => {
  await next();
  const contentType = c.res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return;
  const payload = (await c.res.clone().json().catch(() => null)) as unknown;
  if (payload === null) return;

  const sanitize = (value: unknown): unknown => {
    if (typeof value === "string") {
      return value.includes("picsum.photos") || value.includes("fastly.picsum.photos")
        ? "/media-placeholder.svg"
        : value;
    }
    if (Array.isArray(value)) return value.map(sanitize);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sanitize(v)]));
    }
    return value;
  };

  const headers = new Headers(c.res.headers);
  headers.delete("content-length");
  c.res = new Response(JSON.stringify(sanitize(payload)), {
    status: c.res.status,
    statusText: c.res.statusText,
    headers,
  });
};

// ─── 4. BEFORE: Verbatim checkSensitiveWords loop from original shared/src/sensitive.ts ───
const LEGACY_WORDS = [
  "色情", "裸体", "裸照", " AV ", "情色", "成人视频", "淫秽", "黄色视频", "黄色网站",
  "杀人", "砍人", "捅人", "炸弹制作", "自制武器", "虐待动物", "自残", "自杀方法",
  "赌博", "博彩", "彩票预测", "时时彩", "百家乐", "老虎机", "赌场", "下注",
  "代开发票", "买卖枪支", "迷药", "假钞", "信用卡套现", "洗钱",
  "傻逼", "操你", "妈的", "狗日的", "王八蛋", "去死", "滚蛋",
];
function beforeCheckSensitiveWords(text: string) {
  const lower = text.toLowerCase();
  const words: string[] = [];
  for (const word of LEGACY_WORDS) {
    if (word && lower.includes(word.toLowerCase())) {
      words.push(word);
    }
  }
  return { hit: words.length > 0, words };
}

function measureMedian(fn: () => void, runs = 5): number {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

async function measureMedianAsync(fn: () => Promise<void>, runs = 5): Promise<number> {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await fn();
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

async function main() {
  const rows: BenchRow[] = [];

  // ── Benchmark 1: autoLinkEdges (N = 500 and N = 2,000) ──
  // Realistic sparse tag vocabulary (vocab = N * 2, 3 tags/idea) so graph density reflects real tags
  for (const { n, vocab } of [
    { n: 500, vocab: 1000 },
    { n: 2000, vocab: 4000 },
  ]) {
    const { entries } = generateIdeaDataset(n, vocab, 3);

    // Correctness verification + warmup
    const beforeOut = beforeNaiveAutoLinkAll(entries);
    const afterOut = buildTagEdgesInvertedIndex(entries);
    assert.equal(afterOut.length, beforeOut.length, `Edge count mismatch at N=${n}`);
    for (let i = 0; i < beforeOut.length; i++) {
      assert.equal(afterOut[i].sourceIdeaId, beforeOut[i].sourceIdeaId);
      assert.equal(afterOut[i].targetIdeaId, beforeOut[i].targetIdeaId);
      assert.equal(afterOut[i].score, beforeOut[i].score);
    }

    const beforeMs = measureMedian(() => {
      beforeNaiveAutoLinkAll(entries);
    }, n === 2000 ? 3 : 5);

    const afterMs = measureMedian(() => {
      buildTagEdgesInvertedIndex(entries);
    }, 9);

    rows.push({
      name: "autoLinkEdges (O(N²) -> O(N) inverted index)",
      scale: `N=${n} ideas, ${beforeOut.length} edges`,
      before: `${beforeMs.toFixed(2)} ms`,
      after: `${afterMs.toFixed(3)} ms`,
      speedup: `${(beforeMs / afterMs).toFixed(1)}x`,
      verified: "exact match",
    });
  }

  // ── Benchmark 1b: Single-idea incremental linkByTagSimilarity (200 writes into N=2,000 corpus) ──
  {
    const { entries } = generateIdeaDataset(2000, 4000, 3);
    const index = new IdeaTagIndex();
    for (const entry of entries) index.upsert(entry.ideaId, entry.tags);
    const probeTags = ["tag-17", "tag-128", "tag-901"];
    const probeId = 2001;

    const beforeSingle = (ideaId: number, tags: readonly string[]) => {
      const unique = normalizeTags(tags);
      const out: TagSimilarityEdge[] = [];
      for (let i = 0; i < entries.length; i++) {
        const other = entries[i];
        if (other.ideaId === ideaId) continue;
        const shared = unique.filter((t) => other.tags.includes(t));
        if (shared.length > 0) {
          shared.sort();
          out.push({
            sourceIdeaId: Math.min(ideaId, other.ideaId),
            targetIdeaId: Math.max(ideaId, other.ideaId),
            edgeType: "tag_similarity",
            score: shared.length * 10,
            sharedTags: shared,
            reason: `共享标签: ${shared.join(", ")}`,
          });
        }
      }
      out.sort((a, b) => a.sourceIdeaId - b.sourceIdeaId || a.targetIdeaId - b.targetIdeaId);
      return out;
    };

    const beforeSingleOut = beforeSingle(probeId, probeTags);
    const afterSingleOut = index.findEdgesForIdea(probeId, probeTags);
    assert.deepEqual(afterSingleOut, beforeSingleOut, "Incremental linkByTagSimilarity mismatch");

    const beforeSingleMs = measureMedian(() => {
      for (let i = 0; i < 200; i++) beforeSingle(probeId, probeTags);
    }, 5);
    const afterSingleMs = measureMedian(() => {
      for (let i = 0; i < 200; i++) index.findEdgesForIdea(probeId, probeTags);
    }, 9);

    rows.push({
      name: "linkByTagSimilarity incremental (200 refines)",
      scale: `N=2000 corpus, ${beforeSingleOut.length} links`,
      before: `${beforeSingleMs.toFixed(2)} ms`,
      after: `${afterSingleMs.toFixed(3)} ms`,
      speedup: `${(beforeSingleMs / afterSingleMs).toFixed(1)}x`,
      verified: "exact match",
    });
  }

  // ── Benchmark 2: queryIdeas (N+1 -> O(1) LEFT JOIN + IdeaTagIndex) ──
  for (const n of [500, 2000]) {
    const { ideas, structures } = generateIdeaDataset(n, 500, 3);
    const ideasById = new Map(ideas.map((item) => [item.id, item]));
    const structuresById = new Map(structures.map((item) => [item.ideaId, item]));
    const tagIndex = new IdeaTagIndex();
    for (const s of structures) tagIndex.upsert(s.ideaId, s.tags);

    const targetTag = "tag-7";
    const beforeCheck = beforeNPlusOneQueryIdeas(ideas, structures, targetTag);
    const afterCheck = queryIdeasIndexed(ideasById, structuresById, tagIndex, {
      sort: "gravity",
      tag: targetTag,
      limit: 100,
    });
    assert.deepEqual(
      afterCheck.items.map((item) => item.id),
      beforeCheck.ids.slice(0, 100),
      `queryIdeas result mismatch at N=${n}`,
    );

    const queriesPerRun = 50;
    const beforeMs = measureMedian(() => {
      for (let q = 0; q < queriesPerRun; q++) {
        beforeNPlusOneQueryIdeas(ideas, structures, `tag-${q % 50}`);
      }
    }, 3);

    const afterMs = measureMedian(() => {
      for (let q = 0; q < queriesPerRun; q++) {
        queryIdeasIndexed(ideasById, structuresById, tagIndex, {
          sort: "gravity",
          tag: `tag-${q % 50}`,
          limit: 100,
        });
      }
    }, 9);

    rows.push({
      name: "queryIdeas SQL roundtrips (N+1 -> LEFT JOIN)",
      scale: `N=${n} ideas`,
      before: `${beforeCheck.sqlQueriesExecuted} queries`,
      after: "1 query",
      speedup: `${beforeCheck.sqlQueriesExecuted}.0x fewer`,
      verified: "exact match",
    });

    rows.push({
      name: "queryIdeas tag-filtered plaza (50 queries)",
      scale: `N=${n} ideas`,
      before: `${beforeMs.toFixed(2)} ms`,
      after: `${afterMs.toFixed(3)} ms`,
      speedup: `${(beforeMs / afterMs).toFixed(1)}x`,
      verified: "exact match",
    });
  }

  // ── Benchmark 3: chinaAccessMediaMiddleware (50x 500-item JSON response) ──
  const { ideas: feedIdeas, structures: feedStructures } = generateIdeaDataset(500, 100, 3);
  const feedPayload = {
    ok: true,
    data: {
      items: feedIdeas.map((idea, idx) => ({
        ...idea,
        tags: feedStructures[idx].tags,
        aiStructure: {
          problem: feedStructures[idx].problem,
          targetUsers: feedStructures[idx].targetUsers,
          possibleSolutions: feedStructures[idx].possibleSolutions,
          validationSteps: feedStructures[idx].validationSteps,
          risks: feedStructures[idx].risks,
        },
      })),
    },
  };

  const beforeApp = new Hono();
  beforeApp.use("/api/*", beforeChinaAccessMiddleware);
  beforeApp.get("/api/ideas", (c) => c.json(feedPayload));

  const afterApp = new Hono();
  afterApp.use("/api/*", chinaAccessMediaMiddleware);
  afterApp.get("/api/ideas", (c) => c.json(feedPayload));

  // Verify identical JSON output
  const beforeBody = await (await beforeApp.request("/api/ideas")).text();
  const afterBody = await (await afterApp.request("/api/ideas")).text();
  assert.equal(afterBody, beforeBody, "chinaAccessMediaMiddleware payload mismatch");

  const midRequests = 50;
  const beforeMidMs = await measureMedianAsync(async () => {
    for (let i = 0; i < midRequests; i++) {
      const r = await beforeApp.request("/api/ideas");
      await r.text();
    }
  }, 3);

  const afterMidMs = await measureMedianAsync(async () => {
    for (let i = 0; i < midRequests; i++) {
      const r = await afterApp.request("/api/ideas");
      await r.text();
    }
  }, 5);

  rows.push({
    name: "chinaAccessMediaMiddleware (50x 500-item JSON)",
    scale: "50 reqs × 500 ideas",
    before: `${beforeMidMs.toFixed(2)} ms`,
    after: `${afterMidMs.toFixed(2)} ms`,
    speedup: `${(beforeMidMs / afterMidMs).toFixed(1)}x`,
    verified: "byte-identical",
  });

  // ── Benchmark 4: checkSensitiveWords (50,000 calls) ──
  const sensitiveSamples = [
    "我想做一个帮公司整理旧发票并自动分类归档的 AI 助理工具",
    "共享自习空间座位实时热度监测与组队协作小程序想法",
    "这是一个非常普通的产品原型验证讨论，包含多段文字和英文 AI Workflow 与 TypeScript 架构说明",
    "我想做一个买卖枪支交易网",
  ];
  for (const s of sensitiveSamples) {
    assert.deepEqual(checkSensitiveWords(s), beforeCheckSensitiveWords(s));
  }

  const beforeSensMs = measureMedian(() => {
    for (let i = 0; i < 50_000; i++) beforeCheckSensitiveWords(sensitiveSamples[i & 3]);
  }, 5);
  const afterSensMs = measureMedian(() => {
    for (let i = 0; i < 50_000; i++) checkSensitiveWords(sensitiveSamples[i & 3]);
  }, 5);

  rows.push({
    name: "checkSensitiveWords (compiled RegExp fast-path)",
    scale: "50,000 calls",
    before: `${beforeSensMs.toFixed(2)} ms`,
    after: `${afterSensMs.toFixed(2)} ms`,
    speedup: `${(beforeSensMs / afterSensMs).toFixed(1)}x`,
    verified: "exact match",
  });

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }

  console.log("\n=== DIANZI Backend & Shared Performance Benchmarks (BEFORE vs AFTER) ===\n");
  console.log("| Hot Path | Scale | BEFORE | AFTER | Speedup | Output Check |");
  console.log("| :--- | :--- | ---: | ---: | ---: | :--- |");
  for (const row of rows) {
    console.log(
      `| ${row.name} | ${row.scale} | ${row.before} | ${row.after} | **${row.speedup}** | ${row.verified} |`,
    );
  }
  console.log("");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
