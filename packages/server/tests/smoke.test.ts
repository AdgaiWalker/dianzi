import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { DEFAULT_WORKSPACE_ID, WORKSPACE_HEADER } from "@dianzi/shared";
import { app } from "../src/app";
import { db } from "../src/db/client";
import { cleanupAnalyticsData } from "../src/modules/analytics/service";
import {
  accountDeletionRequests,
  articles,
  behaviorEvents,
  quotas,
} from "../src/db/schema";
import { signToken } from "../src/lib/auth";

function adminAuthorization(workspace = DEFAULT_WORKSPACE_ID) {
  return `Bearer ${signToken({ sub: "3", name: "系统管理员", site: workspace, role: "admin" })}`;
}

async function register(username: string, workspace = DEFAULT_WORKSPACE_ID) {
  const response = await app.request("/api/identity/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", [WORKSPACE_HEADER]: workspace },
    body: JSON.stringify({
      username,
      email: `${username}@example.com`,
      password: "password",
      site: workspace,
      consentVersion: "2026-05-01",
    }),
  });

  const body = await response.json().catch(() => null);
  return { response, body };
}

describe("architecture smoke tests (no DB required)", () => {
  it("returns default FrameworkConfig from GET /api/framework/config", async () => {
    const response = await app.request("/api/framework/config");
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.data.brand.name).toBeTruthy();
    expect(body.data.workspaces.length).toBeGreaterThanOrEqual(1);
  });

  it("returns demo mode and fallback reason without an AI key", async () => {
    const oldKey = process.env.AI_API_KEY;
    delete process.env.AI_API_KEY;
    try {
      const response = await app.request("/api/ai-gateway/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "帮我整理工作流文档" }] }),
      });
      const body = await response.json();
      expect(response.status).toBe(200);
      expect(body.data.mode).toBe("demo");
      expect(body.data.fallbackReason).toBe("missing_key");
    } finally {
      if (oldKey !== undefined) process.env.AI_API_KEY = oldKey;
    }
  });

  it("rejects invalid tokens with 401", async () => {
    const response = await app.request("/api/identity/me", {
      headers: { Authorization: "Bearer invalid-token", [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID },
    });
    expect(response.status).toBe(401);
  });

  it("keeps frontend API wrappers prepared for server outage graceful failure", async () => {
    const root = resolve(__dirname, "../../");
    const webApi = await readFile(resolve(root, "web/src/services/api.ts"), "utf8");
    const webAnalytics = await readFile(resolve(root, "web/src/services/analyticsService.ts"), "utf8");
    const adminApi = await readFile(resolve(root, "admin-console/src/services/api.ts"), "utf8");

    expect(webApi).toContain("createReadableMessage");
    expect(webApi).toContain("fetch(");
    expect(webAnalytics).toContain("catch");
    expect(adminApi).toContain("fetch(");
  });
});

describe.skipIf(!db)("architecture smoke tests (Postgres integration)", () => {
  it("covers spaces and entries APIs: search, spaces, entries and feedback", async () => {
    const database = db!;
    const spacesResponse = await app.request("/api/spaces");
    const spacesBody = await spacesResponse.json();
    expect(spacesResponse.status).toBe(200);
    expect(spacesBody.spaces.length).toBeGreaterThan(0);

    const searchResponse = await app.request("/api/search?q=框架");
    const searchBody = await searchResponse.json();
    expect(searchResponse.status).toBe(200);
    expect(["exact", "partial", "none"]).toContain(searchBody.matchStatus);

    const [entry] = await database.select({ slug: articles.slug }).from(articles).limit(1);
    expect(entry).toBeTruthy();

    const entryResponse = await app.request(`/api/entries/${entry.slug}`);
    const entryBody = await entryResponse.json();
    expect(entryResponse.status).toBe(200);
    expect(entryBody.entry.title).toBeTruthy();

    const helpfulResponse = await app.request(`/api/entries/${entryBody.entry.id}/helpful`, {
      method: "POST",
      headers: { Authorization: adminAuthorization(), [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID },
    });
    expect(helpfulResponse.status).toBe(200);
  });

  it("covers directory APIs: items, plans and favorites", async () => {
    const username = `smoke-dir-${Date.now()}`;
    const { response: registerResponse, body: registerBody } = await register(username);
    expect(registerResponse.status).toBe(201);
    const authorization = `Bearer ${registerBody.data.token}`;

    const itemsResponse = await app.request("/api/directory/items");
    const itemsBody = await itemsResponse.json();
    expect(itemsResponse.status).toBe(200);
    expect(itemsBody.data.items.length).toBeGreaterThan(0);

    const planResponse = await app.request("/api/directory/plans", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authorization,
        [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID,
      },
      body: JSON.stringify({
        title: "Smoke 方案",
        targetGoal: "验证目录与方案接口",
        itemIds: [itemsBody.data.items[0].slug],
        content: "检索目录项，整理方案，保存结果。",
      }),
    });
    expect(planResponse.status).toBe(201);

    const favoriteResponse = await app.request("/api/directory/favorites", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authorization,
        [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID,
      },
      body: JSON.stringify({ targetType: "resource", targetId: itemsBody.data.items[0].slug }),
    });
    expect(favoriteResponse.status).toBe(201);
  });

  it("covers admin smoke: review queue, users, framework config and directory content", async () => {
    const reviewResponse = await app.request("/api/moderation/tasks", {
      headers: { Authorization: adminAuthorization(), [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID },
    });
    expect(reviewResponse.status).toBe(200);

    const usersResponse = await app.request("/api/admin/users", {
      headers: { Authorization: adminAuthorization(), [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID },
    });
    expect(usersResponse.status).toBe(200);

    const contentResponse = await app.request("/api/admin/directory/content", {
      headers: { Authorization: adminAuthorization(), [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID },
    });
    expect(contentResponse.status).toBe(200);
  });

  it("keeps separate workspace profiles isolated under the same account", async () => {
    const username = `smoke-isolation-${Date.now()}`;
    const { response: regRes, body: regBody } = await register(username, DEFAULT_WORKSPACE_ID);
    expect(regRes.status).toBe(201);

    const meRes = await app.request("/api/identity/me", {
      headers: { Authorization: `Bearer ${regBody.data.token}`, [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID },
    });
    const meBody = await meRes.json();
    expect(meRes.status).toBe(200);
    expect(meBody.data.profile.userId).toBe(regBody.data.user.id);
    expect(meBody.data.account.id).toBe(regBody.data.user.accountId);

    // Cross-workspace login creates a distinct profile in workspace 'team-b' under the same account.
    const teamLogin = await app.request("/api/identity/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", [WORKSPACE_HEADER]: "team-b" },
      body: JSON.stringify({ account: username, password: "password", site: "team-b" }),
    });
    const teamBody = await teamLogin.json();
    expect(teamLogin.status).toBe(200);
    expect(teamBody.data.user.accountId).toBe(regBody.data.user.accountId);
    expect(teamBody.data.user.site).toBe("team-b");
    expect(teamBody.data.user.id).not.toBe(regBody.data.user.id);
  });

  it("returns quota_exhausted when AI quota is empty", async () => {
    const database = db!;
    const oldKey = process.env.AI_API_KEY;
    process.env.AI_API_KEY = "smoke-test-key";
    try {
      const username = `smoke-quota-${Date.now()}`;
      const { response: registerResponse, body: registerBody } = await register(username);
      expect(registerResponse.status).toBe(201);

      await database
        .insert(quotas)
        .values({
          userId: Number(registerBody.data.user.id),
          site: DEFAULT_WORKSPACE_ID,
          aiCreditsRemaining: 0,
        })
        .onConflictDoUpdate({
          target: [quotas.userId, quotas.site],
          set: { aiCreditsRemaining: 0 },
        });

      const response = await app.request("/api/ai-gateway/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${registerBody.data.token}`,
          [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID,
        },
        body: JSON.stringify({ messages: [{ role: "user", content: "帮我检索配置指南" }] }),
      });
      const body = await response.json();
      expect(response.status).toBe(200);
      expect(body.data.mode).toBe("demo");
      expect(body.data.fallbackReason).toBe("quota_exhausted");
    } finally {
      if (oldKey === undefined) delete process.env.AI_API_KEY;
      else process.env.AI_API_KEY = oldKey;
    }
  });

  it("handles empty data states for search and user content", async () => {
    const searchResponse = await app.request(`/api/search?q=empty-smoke-${Date.now()}`);
    const searchBody = await searchResponse.json();
    expect(searchResponse.status).toBe(200);
    expect(searchBody.matchStatus).toBe("none");

    const username = `smoke-empty-${Date.now()}`;
    const { response: registerResponse, body: registerBody } = await register(username);
    expect(registerResponse.status).toBe(201);

    const contentResponse = await app.request("/api/directory/content", {
      headers: { Authorization: `Bearer ${registerBody.data.token}`, [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID },
    });
    const contentBody = await contentResponse.json();
    expect(contentResponse.status).toBe(200);
    expect(contentBody.data.items).toHaveLength(0);
  });

  it("cleans behavior data older than 90 days", async () => {
    const database = db!;
    const oldDate = new Date("2025-01-01T00:00:00.000Z");
    const [row] = await database
      .insert(behaviorEvents)
      .values({
        site: DEFAULT_WORKSPACE_ID,
        userId: null,
        event: "search",
        metadata: { query: "old-smoke" },
        createdAt: oldDate,
      })
      .returning({ id: behaviorEvents.id });

    const result = await cleanupAnalyticsData(90);
    expect(result.deleted).toBeGreaterThanOrEqual(1);

    const rows = await database.select().from(behaviorEvents).where(eq(behaviorEvents.id, row.id));
    expect(rows).toHaveLength(0);
  });

  it("covers data export and deletion workflow", async () => {
    const database = db!;
    const username = `smoke-delete-${Date.now()}`;
    const { response: registerResponse, body: registerBody } = await register(username);
    expect(registerResponse.status).toBe(201);
    const authorization = `Bearer ${registerBody.data.token}`;

    const exportResponse = await app.request("/api/compliance/data-export", {
      headers: { Authorization: authorization, [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID },
    });
    expect(exportResponse.status).toBe(200);

    const requestResponse = await app.request("/api/compliance/account-deletions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authorization,
        [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID,
      },
      body: JSON.stringify({ reason: "smoke test" }),
    });
    const requestBody = await requestResponse.json();
    expect(requestResponse.status).toBe(201);

    const approveResponse = await app.request(`/api/compliance/account-deletions/${requestBody.data.id}/status`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: adminAuthorization(),
        [WORKSPACE_HEADER]: DEFAULT_WORKSPACE_ID,
      },
      body: JSON.stringify({ status: "completed" }),
    });
    expect(approveResponse.status).toBe(200);

    const [deletedRequest] = await database
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.id, Number(requestBody.data.id)))
      .limit(1);
    expect(deletedRequest.status).toBe("completed");
  });
});
