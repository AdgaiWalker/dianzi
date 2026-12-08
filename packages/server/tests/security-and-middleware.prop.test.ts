import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { WORKSPACE_HEADER, type PlatformRole } from "@dianzi/shared";
import { GET as rootApiGet } from "../../../api/index";
import { app } from "../src/app";
import { signToken, verifyToken } from "../src/lib/auth";
import {
  getPermissionStateFromTrustLevel,
  getTrustLevelRank,
  type TrustLevel,
} from "../src/lib/permissions";
import {
  isBlockedPlaceholderImage,
  sanitizeBlockedMedia,
} from "../src/middleware/china-access";
import { callGatewayChat, hasAIConfig } from "../src/modules/ai-gateway/service";
import { insertOrDedupPendingTask } from "../src/modules/moderation/repository";
import {
  isAdmin,
  isAtLeastEditor,
  isAtLeastOperator,
  isAtLeastReviewer,
} from "../src/modules/platform/permissions";

describe("Security, middleware, auth & historical-bug property tests (fast-check)", () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalAiKey = process.env.AI_API_KEY;

  afterEach(() => {
    process.env.JWT_SECRET = originalJwtSecret;
    if (originalAiKey === undefined) {
      delete process.env.AI_API_KEY;
    } else {
      process.env.AI_API_KEY = originalAiKey;
    }
  });

  describe("BUG-H01: china-access media sanitization", () => {
    it("sanitizeBlockedMedia removes all picsum.photos URLs in arbitrary nested JSON, preserves non-picsum values, and is idempotent", () => {
      const valueArb: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
        val: fc.oneof(
          fc.constant("https://picsum.photos/400/300"),
          fc.constant("https://fastly.picsum.photos/id/10/200/200.jpg"),
          fc.constant("https://PICSUM.PHOTOS/800/600"),
          fc.string().filter((s) => !/picsum\.photos/i.test(s)),
          fc.integer(),
          fc.boolean(),
          fc.constant(null),
          fc.array(tie("val"), { maxLength: 4 }),
          fc.dictionary(fc.string({ minLength: 1, maxLength: 8 }), tie("val"), { maxKeys: 4 }),
        ),
      })).val;

      const containsBlocked = (node: unknown): boolean => {
        if (typeof node === "string") return isBlockedPlaceholderImage(node);
        if (Array.isArray(node)) return node.some(containsBlocked);
        if (node && typeof node === "object") return Object.values(node).some(containsBlocked);
        return false;
      };

      fc.assert(
        fc.property(valueArb, (input) => {
          const once = sanitizeBlockedMedia(input);
          expect(containsBlocked(once)).toBe(false);
          // Idempotence: f(f(x)) === f(x)
          expect(sanitizeBlockedMedia(once)).toEqual(once);
          // Non-blocked inputs are structurally preserved
          if (!containsBlocked(input)) {
            expect(once).toEqual(input);
          }
        }),
        { numRuns: 250 },
      );
    });
  });

  describe("BUG-H02: whitespace AI_API_KEY guard", () => {
    it("hasAIConfig returns false for undefined, empty, and arbitrary whitespace-only strings and true for trimmed non-empty keys", () => {
      const whitespaceArb = fc.array(fc.constantFrom(" ", "\t", "\n", "\r")).map((a) => a.join(""));

      fc.assert(
        fc.property(whitespaceArb, (ws) => {
          expect(hasAIConfig(undefined)).toBe(false);
          expect(hasAIConfig(ws)).toBe(false);
        }),
        { numRuns: 100 },
      );

      fc.assert(
        fc.property(fc.string({ minLength: 1 }).filter((s) => s.trim().length > 0), (key) => {
          expect(hasAIConfig(key)).toBe(true);
        }),
        { numRuns: 100 },
      );
    });

    it("callGatewayChat falls back to demo/missing_key for whitespace-only AI_API_KEY", async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.constantFrom(" ", "\t", "\n"), { minLength: 0, maxLength: 8 }).map((a) => a.join("")),
          async (wsKey) => {
            process.env.AI_API_KEY = wsKey;
            const res = await callGatewayChat({
              site: "default",
              actor: null,
              guestKey: "prop-test",
              route: "ideas/refine",
              body: { messages: [{ role: "user", content: "整理一个通用效率工具点子" }] },
              fallback: { choices: [{ message: { content: "{}" } }] },
              quotaCost: 0,
            });
            expect(res.mode).toBe("demo");
            expect(res.fallbackReason).toBe("missing_key");
          },
        ),
        { numRuns: 25 },
      );
    });
  });

  describe("BUG-H03: moderation pending task deduplication", () => {
    it("insertOrDedupPendingTask guarantees at most one pending task per (site, type, targetType, targetId)", () => {
      const taskInputArb = fc.record({
        site: fc.constantFrom("default", "team-alpha"),
        type: fc.constantFrom("report", "space_claim", "ai_output_review"),
        targetType: fc.constantFrom("article", "post", "space"),
        targetId: fc.constantFrom("1", "2", "3"),
        status: fc.constantFrom("pending", "resolved", "dismissed"),
      });

      fc.assert(
        fc.property(fc.array(taskInputArb, { maxLength: 40 }), (inputs) => {
          let tasks: Array<(typeof inputs)[number] & { id: string }> = [];
          inputs.forEach((item, idx) => {
            const candidate = { ...item, id: String(idx + 1) };
            const res = insertOrDedupPendingTask(tasks, candidate);
            tasks = res.tasks;
          });

          const pendingKeys = new Set<string>();
          for (const task of tasks) {
            if (task.status === "pending") {
              const key = `${task.site}:${task.type}:${task.targetType}:${task.targetId}`;
              expect(pendingKeys.has(key)).toBe(false);
              pendingKeys.add(key);
            }
          }
        }),
        { numRuns: 200 },
      );
    });
  });

  describe("BUG-H04: authMiddleware cross-workspace access control", () => {
    it("authMiddleware returns 403 Forbidden (not 401) when authenticated non-admin accesses workspace=all", async () => {
      const nonAdminRoles: PlatformRole[] = ["visitor", "user", "editor", "reviewer", "operator"];
      for (const role of nonAdminRoles) {
        const token = signToken({ sub: "1", name: "User", site: "default", role });
        const res = await app.request("/api/admin/summary", {
          headers: {
            Authorization: `Bearer ${token}`,
            [WORKSPACE_HEADER]: "all",
          },
        });
        expect(res.status).toBe(403);
      }
    });
  });

  describe("BUG-C07 / INV-AUTH-1: JWT verifyToken safety & tamper resistance", () => {
    it("verifyToken never throws on arbitrary strings including malformed lengths and short signatures", () => {
      const malformedTokenArb = fc.oneof(
        fc.string(),
        fc.tuple(fc.string(), fc.string(), fc.string()).map(([a, b, c]) => `${a}.${b}.${c}`),
        fc.constantFrom("a.b.c", "...", "a.b.", ".b.c", "eyJhbGciOiJIUzI1NiJ9.e30.short"),
      );

      fc.assert(
        fc.property(malformedTokenArb, (token) => {
          expect(() => verifyToken(token)).not.toThrow();
          expect(verifyToken(token)).toBeNull();
        }),
        { numRuns: 300 },
      );
    });

    it("signToken and verifyToken round-trip arbitrary claims and reject any tampered token segment", () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 100_000 }).map(String),
          fc.string({ minLength: 1, maxLength: 30 }),
          fc.constantFrom("default", "team-alpha"),
          fc.constantFrom("user", "editor", "reviewer", "admin"),
          (sub, name, site, role) => {
            const token = signToken({ sub, name, site, role });
            const verified = verifyToken(token);
            expect(verified).not.toBeNull();
            expect(verified?.sub).toBe(sub);
            expect(verified?.name).toBe(name);
            expect(verified?.site).toBe(site);
            expect(verified?.role).toBe(role);

            // Tampering signature or body must always fail verification
            const [h, b, s] = token.split(".");
            const flippedSig = `${s[0] === "A" ? "B" : "A"}${s.slice(1)}`;
            expect(verifyToken(`${h}.${b}.${flippedSig}`)).toBeNull();
            expect(verifyToken(`${h}.${b}.${s.slice(0, -1)}`)).toBeNull();
            const flippedBody = `${b[0] === "A" ? "B" : "A"}${b.slice(1)}`;
            expect(verifyToken(`${h}.${flippedBody}.${s}`)).toBeNull();
          },
        ),
        { numRuns: 200 },
      );
    });

    it("signToken and verifyToken fail closed when JWT_SECRET is unset or whitespace-only", () => {
      const token = signToken({ sub: "1", name: "User" });
      delete process.env.JWT_SECRET;
      expect(() => signToken({ sub: "1", name: "User" })).toThrow();
      expect(() => verifyToken(token)).toThrow();

      process.env.JWT_SECRET = "   ";
      expect(() => signToken({ sub: "1", name: "User" })).toThrow();
      expect(() => verifyToken(token)).toThrow();
    });
  });

  describe("BUG-C08 / INV-HTTP-1: Ideas HTTP route validation (400 not 500)", () => {
    it("ideas HTTP routes return 400 (never 500) on malformed JSON, non-object bodies, non-positive IDs, invalid enums, and self-links", async () => {
      const authHeader = `Bearer ${signToken({ sub: "1", name: "User", site: "default", role: "user" })}`;

      // Malformed JSON -> 400
      const malformedRes = await app.request("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad json",
      });
      expect(malformedRes.status).toBe(400);

      // Non-object JSON bodies -> 400
      for (const body of ["null", "123", '"hello"', "[]", "true"]) {
        const res = await app.request("/api/ideas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        expect(res.status).toBe(400);
      }

      // Non-positive or non-integer IDs -> 400
      for (const badId of ["0", "-1", "-99", "1.5", "abc"]) {
        const getRes = await app.request(`/api/ideas/${badId}`);
        expect(getRes.status).toBe(400);
        const structRes = await app.request(`/api/ideas/${badId}/structure`, { method: "POST" });
        expect(structRes.status).toBe(400);
      }

      // Invalid reaction enum -> 400
      const badReaction = await app.request("/api/ideas/1/reactions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({ reaction_type: "invalid_type" }),
      });
      expect(badReaction.status).toBe(400);

      // Invalid response enum -> 400
      const badResponseType = await app.request("/api/ideas/1/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({ response_type: "bogus", content: "正常内容" }),
      });
      expect(badResponseType.status).toBe(400);

      // Self-link -> 400
      const selfLink = await app.request("/api/ideas/5/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({ response_type: "discussion", content: "正常讨论", linked_idea_id: 5 }),
      });
      expect(selfLink.status).toBe(400);

      // Sensitive word in response -> 400
      const sensitiveResp = await app.request("/api/ideas/5/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({ response_type: "discussion", content: "教你如何买卖枪支" }),
      });
      expect(sensitiveResp.status).toBe(400);
    });
  });

  describe("BUG-C12 / INV-AUTH-2: Role Lattice & Trust Level Monotonicity", () => {
    it("platform role predicates satisfy strict lattice monotonicity and fail closed on unknown roles", () => {
      const roles: PlatformRole[] = ["visitor", "user", "editor", "reviewer", "operator", "admin"];
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: roles.length - 1 }),
          fc.integer({ min: 0, max: roles.length - 1 }),
          (i, j) => {
            if (i <= j) {
              const lower = roles[i];
              const higher = roles[j];
              if (isAtLeastEditor(lower)) expect(isAtLeastEditor(higher)).toBe(true);
              if (isAtLeastReviewer(lower)) expect(isAtLeastReviewer(higher)).toBe(true);
              if (isAtLeastOperator(lower)) expect(isAtLeastOperator(higher)).toBe(true);
              if (isAdmin(lower)) expect(isAdmin(higher)).toBe(true);
            }
          },
        ),
        { numRuns: 100 },
      );

      fc.assert(
        fc.property(
          fc.string().filter((s) => !(roles as string[]).includes(s)),
          (unknownRole) => {
            const role = unknownRole as PlatformRole;
            expect(isAtLeastEditor(role)).toBe(false);
            expect(isAtLeastReviewer(role)).toBe(false);
            expect(isAtLeastOperator(role)).toBe(false);
            expect(isAdmin(role)).toBe(false);
          },
        ),
        { numRuns: 100 },
      );
    });

    it("trust level ranking and permission predicates are monotonic and fail closed on unknown trust levels", () => {
      const levels: TrustLevel[] = ["guest", "user", "active", "author", "senior", "admin"];
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: levels.length - 1 }),
          fc.integer({ min: 0, max: levels.length - 1 }),
          (i, j) => {
            if (i <= j) {
              const a = getPermissionStateFromTrustLevel(levels[i]).permissions;
              const b = getPermissionStateFromTrustLevel(levels[j]).permissions;
              expect(getTrustLevelRank(levels[i])).toBeLessThanOrEqual(getTrustLevelRank(levels[j]));
              if (a.canPost) expect(b.canPost).toBe(true);
              if (a.canWrite) expect(b.canWrite).toBe(true);
              if (a.canCreateSpace) expect(b.canCreateSpace).toBe(true);
            }
          },
        ),
        { numRuns: 100 },
      );

      fc.assert(
        fc.property(
          fc.string().filter((s) => !(levels as string[]).includes(s)),
          (unknown) => {
            const level = unknown as TrustLevel;
            expect(getTrustLevelRank(level)).toBe(-1);
            expect(getPermissionStateFromTrustLevel(level).permissions).toEqual({
              canPost: false,
              canWrite: false,
              canCreateSpace: false,
            });
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe("BUG-H07: Health service branding & root api entrypoint", () => {
    it("GET /api/health reports service dianzi-api and root api handlers delegate cleanly to app.fetch", async () => {
      const res = await rootApiGet(new Request("https://dianzi.test/api/health"));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { status: string; service: string };
      expect(body.status).toBe("ok");
      expect(body.service).toBe("dianzi-api");
    });
  });
});
