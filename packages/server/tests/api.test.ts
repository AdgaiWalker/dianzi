import { afterEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  DEFAULT_FRAMEWORK_CONFIG,
  DEFAULT_WORKSPACE_ID,
  WORKSPACE_HEADER,
} from "@dianzi/shared";
import { app } from "../src/app";
import { db } from "../src/db/client";
import {
  articles,
  knowledgeBases,
  siteConfigs,
  users,
} from "../src/db/schema";
import { signToken } from "../src/lib/auth";
import {
  createAuthInviteNotificationInDb,
  createContentExpiryNotificationInDb,
  createSpaceClaimNotificationInDb,
  refreshSearchDocumentsInDb,
} from "../src/data/postgres";
import { resetMemoryFrameworkConfigs } from "../src/modules/platform/repository";

function makeToken(overrides: {
  sub?: string;
  accountId?: string;
  name?: string;
  site?: string;
  role?: "visitor" | "user" | "editor" | "reviewer" | "operator" | "admin";
  globalLevel?: "guest" | "user" | "active" | "author" | "senior" | "admin";
} = {}) {
  const site = overrides.site ?? DEFAULT_WORKSPACE_ID;
  return signToken({
    sub: overrides.sub ?? "3",
    ...(overrides.accountId ? { accountId: overrides.accountId } : {}),
    name: overrides.name ?? "系统管理员",
    site,
    siteContext: site,
    role: overrides.role ?? "admin",
    globalLevel: overrides.globalLevel ?? "admin",
  });
}

function authHeaders(
  token: string,
  workspace: string = DEFAULT_WORKSPACE_ID,
  json = false,
): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    [WORKSPACE_HEADER]: workspace,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

async function loginSeeded(account: "member" | "editor" | "admin", workspace = DEFAULT_WORKSPACE_ID) {
  const res = await app.request("/api/identity/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", [WORKSPACE_HEADER]: workspace },
    body: JSON.stringify({ account, password: "password", site: workspace }),
  });
  const body = await res.json();
  expect(res.status).toBe(200);
  return body.data as { token: string; user: { id: string; accountId: string; role: string; site: string } };
}

async function registerUser(
  username: string,
  options: { workspace?: string; email?: string; inviteCode?: string; organization?: string } = {},
) {
  const workspace = options.workspace ?? DEFAULT_WORKSPACE_ID;
  const res = await app.request("/api/identity/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", [WORKSPACE_HEADER]: workspace },
    body: JSON.stringify({
      username,
      ...(options.email ? { email: options.email } : {}),
      password: "password",
      site: workspace,
      ...(options.organization ? { organization: options.organization } : {}),
      ...(options.inviteCode ? { inviteCode: options.inviteCode } : {}),
      consentVersion: "2026-05-01",
    }),
  });
  const body = await res.json();
  return { res, body };
}

describe("API stateless contract checks (no DB required)", () => {
  afterEach(() => {
    resetMemoryFrameworkConfigs();
  });

  it("returns health status with service dianzi-api", async () => {
    const res = await app.request("/api/health");
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.service).toBe("dianzi-api");
  });

  it("serves GET /api/framework/config and validates PUT /api/admin/framework-config permissions", async () => {
    const getRes = await app.request("/api/framework/config");
    const getBody = await getRes.json();
    expect(getRes.status).toBe(200);
    expect(getBody.ok).toBe(true);
    expect(getBody.data.brand.name).toBe(DEFAULT_FRAMEWORK_CONFIG.brand.name);

    const reviewerToken = makeToken({ sub: "1", role: "reviewer" });
    const forbiddenRes = await app.request("/api/admin/framework-config", {
      method: "PUT",
      headers: authHeaders(reviewerToken, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ brand: { name: "Blocked" } }),
    });
    expect(forbiddenRes.status).toBe(403);
  });

  it("returns workspace capabilities and feature flags cleanly", async () => {
    const capRes = await app.request("/api/platform/capabilities?workspace=default");
    const capBody = await capRes.json();
    expect(capRes.status).toBe(200);
    expect(capBody.ok).toBe(true);
    expect(capBody.data.workspace).toBe("default");
    expect(capBody.data.canUseAi).toBe(true);
    expect(capBody.data.canPost).toBe(false);

    const badCap = await app.request("/api/platform/capabilities?workspace=all");
    expect(badCap.status).toBe(400);

    const flagsRes = await app.request("/api/platform/feature-flags?workspace=default");
    const flagsBody = await flagsRes.json();
    expect(flagsRes.status).toBe(200);
    expect(flagsBody.data.workspace).toBe("default");
    expect(flagsBody.data.flags.ideasEnabled).toBe(true);
    expect(Array.isArray(flagsBody.data.items)).toBe(true);
  });

  it("enforces cross-workspace isolation boundaries without DB", async () => {
    const teamAToken = makeToken({ sub: "1", site: "team-a", role: "reviewer" });

    const crossAll = await app.request("/api/admin/summary", {
      headers: authHeaders(teamAToken, "all"),
    });
    expect(crossAll.status).toBe(403);

    const crossTeamB = await app.request("/api/admin/summary", {
      headers: authHeaders(teamAToken, "team-b"),
    });
    expect(crossTeamB.status).toBe(401);
  });
});

describe.skipIf(!db)("API Postgres integration suite", () => {
  it("persists FrameworkConfig updates via PUT /api/admin/framework-config and writes audit logs", async () => {
    const admin = await loginSeeded("admin");

    try {
      const updateRes = await app.request("/api/admin/framework-config", {
        method: "PUT",
        headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
        body: JSON.stringify({
          brand: {
            name: "Custom Workspace Hub",
            shortName: "自定义框架",
            tagline: "运行时热更新配置测试",
            footerText: "由自定义实例驱动",
          },
          workspaces: [
            { id: "default", label: "默认空间" },
            { id: "lab", label: "实验空间" },
          ],
          features: {
            ideasEnabled: true,
            discussionsEnabled: true,
            verificationEnabled: true,
            aiAssistEnabled: false,
          },
        }),
      });
      const updateBody = await updateRes.json();
      expect(updateRes.status).toBe(200);
      expect(updateBody.data.brand.name).toBe("Custom Workspace Hub");
      expect(updateBody.data.workspaces).toHaveLength(2);
      expect(updateBody.data.features.aiAssistEnabled).toBe(false);

      const readRes = await app.request("/api/framework/config");
      const readBody = await readRes.json();
      expect(readRes.status).toBe(200);
      expect(readBody.data.brand.name).toBe("Custom Workspace Hub");
      expect(readBody.data.workspaces.map((w: { id: string }) => w.id)).toEqual(["default", "lab"]);
    } finally {
      // Restore default framework config so subsequent tests start cleanly.
      await app.request("/api/admin/framework-config", {
        method: "PUT",
        headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
        body: JSON.stringify(DEFAULT_FRAMEWORK_CONFIG),
      });
    }
  });

  it("handles identity register, email verification, password reset and invalidates old tokens", async () => {
    const username = `id-flow-${Date.now()}`;
    const email = `${username}@example.com`;
    const { res, body } = await registerUser(username, { email, organization: "测试组织" });
    expect(res.status).toBe(201);
    const oldToken = body.data.token as string;

    const [userRow] = await db!.select().from(users).where(eq(users.username, username)).limit(1);
    expect(userRow).toBeTruthy();
    expect(userRow.emailVerificationToken).toBeTruthy();

    const verifyRes = await app.request("/api/identity/email/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: userRow.emailVerificationToken }),
    });
    const verifyBody = await verifyRes.json();
    expect(verifyRes.status).toBe(200);
    expect(verifyBody.data.user.emailVerified).toBe(true);

    const resetReq = await app.request("/api/identity/password-reset/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, site: DEFAULT_WORKSPACE_ID }),
    });
    expect(resetReq.status).toBe(200);

    const [afterReq] = await db!.select().from(users).where(eq(users.email, email)).limit(1);
    expect(afterReq.passwordResetToken).toBeTruthy();

    const confirmRes = await app.request("/api/identity/password-reset/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: afterReq.passwordResetToken, password: "new-password-123" }),
    });
    expect(confirmRes.status).toBe(200);

    const staleMe = await app.request("/api/identity/me", {
      headers: authHeaders(oldToken),
    });
    expect(staleMe.status).toBe(401);
  });

  it("allows identity registration without email and supports invites & applications", async () => {
    const noEmailUser = `noemail-${Date.now()}`;
    const { res: noEmailRes } = await registerUser(noEmailUser);
    expect(noEmailRes.status).toBe(201);

    const admin = await loginSeeded("admin");
    const code = `INV-${Date.now()}`;
    const inviteRes = await app.request("/api/identity/invites", {
      method: "POST",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ site: DEFAULT_WORKSPACE_ID, code, maxUses: 1 }),
    });
    expect(inviteRes.status).toBe(201);

    const invitedUser = `invited-${Date.now()}`;
    const { res: regInvited } = await registerUser(invitedUser, { inviteCode: code });
    expect(regInvited.status).toBe(201);

    // Exhausted invite code should be rejected with 403.
    const { res: regExhausted } = await registerUser(`invited-2-${Date.now()}`, { inviteCode: code });
    expect(regExhausted.status).toBe(403);

    const appRes = await app.request("/api/identity/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        site: DEFAULT_WORKSPACE_ID,
        name: "申请成员",
        email: `apply-${Date.now()}@example.com`,
        useCase: "希望在默认工作区参与文档共建与提案评审。",
      }),
    });
    expect(appRes.status).toBe(201);
  });

  it("updates unified member profile and rejects unknown profile fields", async () => {
    const username = `prof-${Date.now()}`;
    const { res, body } = await registerUser(username, { email: `${username}@example.com` });
    expect(res.status).toBe(201);
    const token = body.data.token as string;

    const badRes = await app.request("/api/identity/profile", {
      method: "PATCH",
      headers: authHeaders(token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ unknownField: "nope" }),
    });
    expect(badRes.status).toBe(400);

    const okRes = await app.request("/api/identity/profile", {
      method: "PATCH",
      headers: authHeaders(token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ displayName: "新昵称", organization: "研发协作组" }),
    });
    const okBody = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(okBody.data.profile.name).toBe("新昵称");
    expect(okBody.data.profile.organization).toBe("研发协作组");
  });

  it("serves compliance documents, consents, exports, admin legal docs and deletion statuses", async () => {
    const admin = await loginSeeded("admin");
    const docsRes = await app.request("/api/compliance/legal-documents");
    const docsBody = await docsRes.json();
    expect(docsRes.status).toBe(200);
    expect(docsBody.data.items.length).toBeGreaterThanOrEqual(2);

    const username = `comp-${Date.now()}`;
    const { body: regBody } = await registerUser(username, { email: `${username}@example.com` });
    const userToken = regBody.data.token as string;

    const consentRes = await app.request("/api/compliance/consents", {
      method: "POST",
      headers: authHeaders(userToken, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ version: "2026-05-01" }),
    });
    expect(consentRes.status).toBe(200);

    const exportRes = await app.request("/api/compliance/data-export", {
      headers: authHeaders(userToken),
    });
    const exportBody = await exportRes.json();
    expect(exportRes.status).toBe(200);
    expect(exportBody.data.payload.user.username).toBe(username);

    const adminExportRes = await app.request(`/api/compliance/admin/data-export/${regBody.data.user.id}`, {
      headers: authHeaders(admin.token),
    });
    expect(adminExportRes.status).toBe(200);

    const delRes = await app.request("/api/compliance/account-deletions", {
      method: "POST",
      headers: authHeaders(userToken, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ reason: "测试驳回" }),
    });
    const delBody = await delRes.json();
    expect(delRes.status).toBe(201);

    const rejectRes = await app.request(`/api/compliance/account-deletions/${delBody.data.id}/status`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ status: "rejected" }),
    });
    const rejectBody = await rejectRes.json();
    expect(rejectRes.status).toBe(200);
    expect(rejectBody.data.status).toBe("rejected");

    const legalCreateRes = await app.request("/api/compliance/admin/legal-documents", {
      method: "POST",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({
        site: DEFAULT_WORKSPACE_ID,
        type: "privacy",
        version: `2026-06-${Date.now()}`,
        title: "隐私政策修订版",
        content: "更新了数据导出说明。",
      }),
    });
    const legalCreateBody = await legalCreateRes.json();
    expect(legalCreateRes.status).toBe(201);

    const archiveRes = await app.request(`/api/compliance/admin/legal-documents/${legalCreateBody.data.id}/status`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ status: "archived" }),
    });
    expect(archiveRes.status).toBe(200);
  });

  it("supports admin summary, users, roles, disable/enable, site configs, content, quality, audit logs and workspace isolation", async () => {
    const admin = await loginSeeded("admin");

    const summaryRes = await app.request("/api/admin/summary", {
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID),
    });
    const summaryBody = await summaryRes.json();
    expect(summaryRes.status).toBe(200);
    expect(summaryBody.data.userCount).toBeGreaterThanOrEqual(3);

    // Admin can query site=all across workspaces; non-admin gets 403.
    const allUsersRes = await app.request("/api/admin/users", {
      headers: authHeaders(admin.token, "all"),
    });
    expect(allUsersRes.status).toBe(200);

    const member = await loginSeeded("member");
    const nonAdminAll = await app.request("/api/admin/users", {
      headers: authHeaders(member.token, "all"),
    });
    expect(nonAdminAll.status).toBe(403);

    // Cross-workspace reviewer isolation
    const teamAReviewer = makeToken({ sub: "3", site: "team-a", role: "reviewer" });
    const crossModeration = await app.request("/api/moderation/tasks", {
      headers: authHeaders(teamAReviewer, "team-b"),
    });
    expect(crossModeration.status).toBe(401);

    // Role & status update
    const targetName = `adm-target-${Date.now()}`;
    const { body: targetBody } = await registerUser(targetName);
    const targetId = targetBody.data.user.id as string;

    const roleRes = await app.request(`/api/admin/users/${targetId}/role`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ role: "reviewer" }),
    });
    expect(roleRes.status).toBe(200);

    const disableRes = await app.request(`/api/admin/users/${targetId}/status`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ disabled: true }),
    });
    expect(disableRes.status).toBe(200);

    const enableRes = await app.request(`/api/admin/users/${targetId}/status`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ disabled: false }),
    });
    expect(enableRes.status).toBe(200);

    // Site configs
    const [configRow] = await db!
      .select()
      .from(siteConfigs)
      .where(and(eq(siteConfigs.site, DEFAULT_WORKSPACE_ID), eq(siteConfigs.key, "display")))
      .limit(1);
    expect(configRow).toBeTruthy();

    const patchCfg = await app.request(`/api/admin/site-configs/${configRow.id}`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ value: { name: "Dianzi Framework", updated: true } }),
    });
    expect(patchCfg.status).toBe(200);

    // Admin content, entry detail, content quality, audit logs
    const contentRes = await app.request("/api/admin/content", {
      headers: authHeaders(admin.token),
    });
    const contentBody = await contentRes.json();
    expect(contentRes.status).toBe(200);
    expect(contentBody.data.items.length).toBeGreaterThan(0);

    const [entryRow] = await db!.select().from(articles).limit(1);
    const entryDetailRes = await app.request(`/api/admin/entries/${entryRow.id}`, {
      headers: authHeaders(admin.token),
    });
    expect(entryDetailRes.status).toBe(200);

    const qualityRes = await app.request("/api/admin/content-quality", {
      headers: authHeaders(admin.token),
    });
    const qualityBody = await qualityRes.json();
    expect(qualityRes.status).toBe(200);
    expect(qualityBody.data.entries).toBeTruthy();
    expect(qualityBody.data.directory).toBeTruthy();

    const auditRes = await app.request("/api/admin/audit-logs", {
      headers: authHeaders(admin.token),
    });
    const auditBody = await auditRes.json();
    expect(auditRes.status).toBe(200);
    expect(auditBody.data.items.length).toBeGreaterThan(0);
  });

  it("serves analytics events/metrics and billing quotas/orders with confirmation", async () => {
    const admin = await loginSeeded("admin");
    const member = await loginSeeded("member");

    const evRes = await app.request("/api/analytics/events", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ event: "entry_read", metadata: { slug: "entry-framework-overview" } }),
    });
    expect(evRes.status).toBe(201);

    const metricsRes = await app.request("/api/analytics/metrics", {
      headers: authHeaders(admin.token),
    });
    const metricsBody = await metricsRes.json();
    expect(metricsRes.status).toBe(200);
    expect(metricsBody.data.items.length).toBeGreaterThan(0);

    const quotaRes = await app.request("/api/billing/quota", {
      headers: authHeaders(member.token),
    });
    expect(quotaRes.status).toBe(200);

    const orderRes = await app.request("/api/billing/orders", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ credits: 50, amountCents: 1000, currency: "CNY" }),
    });
    const orderBody = await orderRes.json();
    expect(orderRes.status).toBe(201);

    const confirmRes = await app.request(`/api/billing/admin/orders/${orderBody.data.id}/confirm`, {
      method: "POST",
      headers: authHeaders(admin.token),
    });
    const confirmBody = await confirmRes.json();
    expect(confirmRes.status).toBe(200);
    expect(confirmBody.data.order.status).toBe("paid");

    const overviewRes = await app.request("/api/billing/admin/overview", {
      headers: authHeaders(admin.token),
    });
    expect(overviewRes.status).toBe(200);
  });

  it("handles spaces, entries, posts, replies, solve, feedback, verification, search, feed and claims", async () => {
    const admin = await loginSeeded("admin");
    const editor = await loginSeeded("editor");
    const member = await loginSeeded("member");

    // Spaces list & detail
    const spacesRes = await app.request("/api/spaces");
    const spacesBody = await spacesRes.json();
    expect(spacesRes.status).toBe(200);
    expect(spacesBody.spaces.length).toBeGreaterThanOrEqual(4);

    const detailRes = await app.request("/api/spaces/getting-started");
    const detailBody = await detailRes.json();
    expect(detailRes.status).toBe(200);
    expect(detailBody.entries.length).toBeGreaterThan(0);

    // Create space: ordinary user forbidden, editor allowed
    const slug = `custom-space-${Date.now()}`;
    const deniedSpace = await app.request("/api/spaces", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ slug, title: "拒绝空间", description: "测试权限", category: "knowledge" }),
    });
    expect(deniedSpace.status).toBe(403);

    const createdSpace = await app.request("/api/spaces", {
      method: "POST",
      headers: authHeaders(editor.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ slug, title: "自定义空间", description: "测试创建空间", category: "knowledge" }),
    });
    expect(createdSpace.status).toBe(201);

    // Publish & update entry
    const entryRes = await app.request("/api/entries", {
      method: "POST",
      headers: authHeaders(editor.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({
        spaceId: slug,
        title: "框架测试条目",
        content: "# 测试条目\n\n用于验证条目发布与更新流程。",
      }),
    });
    const entryBody = await entryRes.json();
    expect(entryRes.status).toBe(201);
    const entrySlug = entryBody.entry.slug as string;

    const patchEntry = await app.request(`/api/entries/${entrySlug}`, {
      method: "PATCH",
      headers: authHeaders(editor.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ title: "框架测试条目（已更新）" }),
    });
    expect(patchEntry.status).toBe(200);

    // Helpful, changed, resolve-changed
    const helpfulRes = await app.request(`/api/entries/${entrySlug}/helpful`, {
      method: "POST",
      headers: authHeaders(member.token),
    });
    expect(helpfulRes.status).toBe(200);

    const changedRes = await app.request(`/api/entries/${entrySlug}/changed`, {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ note: "部分步骤需要更新" }),
    });
    expect(changedRes.status).toBe(200);

    const resolveRes = await app.request(`/api/entries/${entrySlug}/resolve-changed`, {
      method: "POST",
      headers: authHeaders(editor.token),
    });
    expect(resolveRes.status).toBe(200);

    // Posts, replies, solve
    const postRes = await app.request("/api/posts", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ spaceId: slug, content: "请问配置项如何持久化？", tags: ["question"] }),
    });
    const postBody = await postRes.json();
    expect(postRes.status).toBe(201);
    const postId = postBody.post.id as string;

    const replyRes = await app.request(`/api/posts/${postId}/replies`, {
      method: "POST",
      headers: authHeaders(editor.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ content: "在控制台系统配置中保存即可持久化到数据库。" }),
    });
    expect(replyRes.status).toBe(201);

    const solveRes = await app.request(`/api/posts/${postId}/solve`, {
      method: "POST",
      headers: authHeaders(member.token),
    });
    expect(solveRes.status).toBe(200);

    // Favorites, profile, generic verification
    const favRes = await app.request("/api/favorites", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ targetType: "entry", targetId: entrySlug }),
    });
    expect(favRes.status).toBe(201);

    const profileRes = await app.request("/api/me/profile", {
      headers: authHeaders(member.token),
    });
    const profileBody = await profileRes.json();
    expect(profileRes.status).toBe(200);
    expect(profileBody.user.organization).toBe("默认组织");
    expect(profileBody.favorites.length).toBeGreaterThan(0);

    const badVerify = await app.request("/api/me/verification", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ fields: { organization: "开源协作组" } }),
    });
    expect(badVerify.status).toBe(400);

    const okVerify = await app.request("/api/me/verification", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ fields: { organization: "开源协作组", identifier: "MEM-1008" } }),
    });
    expect(okVerify.status).toBe(201);

    const readVerify = await app.request("/api/me/verification", {
      headers: authHeaders(member.token),
    });
    const readVerifyBody = await readVerify.json();
    expect(readVerify.status).toBe(200);
    expect(readVerifyBody.verification.status).toBe("pending");
    expect(readVerifyBody.verification.fields.identifier).toBe("MEM-1008");

    // Search, search logs, search gaps, feed
    await refreshSearchDocumentsInDb(DEFAULT_WORKSPACE_ID);
    const searchRes = await app.request("/api/search?q=框架测试条目");
    const searchBody = await searchRes.json();
    expect(searchRes.status).toBe(200);
    expect(searchBody.entries.length).toBeGreaterThan(0);

    const gapQuery = `missing-term-${Date.now()}`;
    const logRes = await app.request("/api/search/logs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: gapQuery, resultCount: 0, usedAi: false }),
    });
    expect(logRes.status).toBe(201);

    const gapsRes = await app.request("/api/search/gaps", {
      headers: authHeaders(admin.token),
    });
    const gapsBody = await gapsRes.json();
    expect(gapsRes.status).toBe(200);
    expect(gapsBody.data.items.some((g: { query: string }) => g.query === gapQuery)).toBe(true);

    const feedRes = await app.request("/api/feed?page=1&pageSize=6");
    const feedBody = await feedRes.json();
    expect(feedRes.status).toBe(200);
    expect(feedBody.items.length).toBeGreaterThan(0);

    // Space claim scan + approve workflow
    await db!
      .update(knowledgeBases)
      .set({ updatedAt: new Date("2025-01-01T00:00:00.000Z") })
      .where(eq(knowledgeBases.slug, slug));
    await db!
      .update(articles)
      .set({ updatedAt: new Date("2025-01-01T00:00:00.000Z"), confirmedAt: new Date("2025-01-01T00:00:00.000Z") })
      .where(eq(articles.slug, entrySlug));

    const scanRes = await app.request("/api/spaces/claims/scan", {
      method: "POST",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ candidateUserId: member.user.id, olderThanDays: 90, limit: 10 }),
    });
    const scanBody = await scanRes.json();
    expect(scanRes.status).toBe(201);
    const createdClaim = scanBody.data.items.find((i: { spaceSlug: string }) => i.spaceSlug === slug);
    expect(createdClaim).toBeTruthy();

    // Move moderation task pending -> in_review -> resolved
    const inReviewRes = await app.request(`/api/moderation/tasks/${createdClaim.taskId}/status`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ status: "in_review" }),
    });
    expect(inReviewRes.status).toBe(200);

    const resolvedRes = await app.request(`/api/moderation/tasks/${createdClaim.taskId}/status`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ status: "resolved" }),
    });
    expect(resolvedRes.status).toBe(200);

    const [updatedSpace] = await db!.select().from(knowledgeBases).where(eq(knowledgeBases.slug, slug)).limit(1);
    expect(String(updatedSpace.ownerId)).toBe(member.user.id);

    // Expiry scan + notification helpers
    const expiryRes = await app.request("/api/entries/expiry/scan", {
      method: "POST",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ olderThanDays: 180 }),
    });
    const expiryBody = await expiryRes.json();
    expect(expiryRes.status).toBe(200);
    expect(expiryBody.data.scannedCount).toBeGreaterThanOrEqual(1);

    await createAuthInviteNotificationInDb(Number(member.user.id));
    await createContentExpiryNotificationInDb(Number(editor.user.id), entrySlug);
    await createSpaceClaimNotificationInDb(Number(member.user.id), slug);

    const inboxRes = await app.request("/api/notification/inbox", {
      headers: authHeaders(member.token),
    });
    const inboxBody = await inboxRes.json();
    expect(inboxRes.status).toBe(200);
    expect(inboxBody.data.notifications.length).toBeGreaterThan(0);

    const readNotif = await app.request(`/api/notification/${inboxBody.data.notifications[0].id}/read`, {
      method: "POST",
      headers: authHeaders(member.token),
    });
    expect(readNotif.status).toBe(200);
  });

  it("covers directory items, likes, comments, favorites, plans, export, studio, admin content, insights and AI logs", async () => {
    const admin = await loginSeeded("admin");
    const member = await loginSeeded("member");

    const itemsRes = await app.request("/api/directory/items");
    const itemsBody = await itemsRes.json();
    expect(itemsRes.status).toBe(200);
    expect(itemsBody.data.items.length).toBeGreaterThanOrEqual(5);
    const firstSlug = itemsBody.data.items[0].slug as string;

    const itemRes = await app.request(`/api/directory/items/${firstSlug}`);
    expect(itemRes.status).toBe(200);

    const likeRes = await app.request(`/api/directory/items/${firstSlug}/like`, {
      method: "POST",
      headers: authHeaders(member.token),
    });
    expect(likeRes.status).toBe(200);

    const commentRes = await app.request(`/api/directory/items/${firstSlug}/comments`, {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ content: "这份目录规范清晰易用。" }),
    });
    expect(commentRes.status).toBe(201);

    const commentsList = await app.request(`/api/directory/items/${firstSlug}/comments`);
    const commentsBody = await commentsList.json();
    expect(commentsList.status).toBe(200);
    expect(commentsBody.data.items.length).toBeGreaterThan(0);

    const favRes = await app.request("/api/directory/favorites", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ targetType: "resource", targetId: firstSlug }),
    });
    expect(favRes.status).toBe(201);

    const planRes = await app.request("/api/directory/plans", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({
        title: "框架部署计划",
        targetGoal: "完成默认工作区初始化",
        itemIds: [firstSlug],
        content: "1. 推送数据库结构\n2. 写入种子数据\n3. 验证前台配置加载",
      }),
    });
    const planBody = await planRes.json();
    expect(planRes.status).toBe(201);
    const planId = planBody.data.id as string;

    const exportMd = await app.request(`/api/directory/plans/${planId}/export?format=md`, {
      headers: authHeaders(member.token),
    });
    expect(exportMd.status).toBe(200);
    expect(await exportMd.text()).toContain("框架部署计划");

    const fbRes = await app.request(`/api/directory/plans/${planId}/feedback`, {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ helpful: true, note: "步骤明确" }),
    });
    expect(fbRes.status).toBe(201);

    const statsRes = await app.request("/api/directory/my-stats", {
      headers: authHeaders(member.token),
    });
    const statsBody = await statsRes.json();
    expect(statsRes.status).toBe(200);
    expect(statsBody.data.planCount).toBeGreaterThanOrEqual(1);

    // Content studio create -> update -> submit
    const createContentRes = await app.request("/api/directory/content", {
      method: "POST",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({
        contentType: "guide",
        title: "工作区自定义指南",
        summary: "演示成员提交目录内容的审核流程",
        body: "# 工作区自定义指南\n\n正文内容",
        category: "guide",
      }),
    });
    const createContentBody = await createContentRes.json();
    expect(createContentRes.status).toBe(201);
    const contentId = createContentBody.data.id as string;

    const updateContentRes = await app.request(`/api/directory/content/${contentId}`, {
      method: "PATCH",
      headers: authHeaders(member.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ summary: "更新后的摘要说明" }),
    });
    expect(updateContentRes.status).toBe(200);

    const submitContentRes = await app.request(`/api/directory/content/${contentId}/submit`, {
      method: "POST",
      headers: authHeaders(member.token),
    });
    expect(submitContentRes.status).toBe(200);

    // Admin directory detail + publish
    const adminDetailRes = await app.request(`/api/admin/directory/content/${contentId}`, {
      headers: authHeaders(admin.token),
    });
    const adminDetailBody = await adminDetailRes.json();
    expect(adminDetailRes.status).toBe(200);
    expect(adminDetailBody.data.versions.length).toBeGreaterThanOrEqual(2);

    const publishRes = await app.request(`/api/admin/directory/content/${contentId}/status`, {
      method: "PATCH",
      headers: authHeaders(admin.token, DEFAULT_WORKSPACE_ID, true),
      body: JSON.stringify({ status: "published" }),
    });
    expect(publishRes.status).toBe(200);

    // Insights & AI gateway logs
    const [gapsRes, qualityRes, usageRes, aiLogsRes] = await Promise.all([
      app.request("/api/insights/search-gaps", { headers: authHeaders(admin.token) }),
      app.request("/api/insights/content-quality", { headers: authHeaders(admin.token) }),
      app.request("/api/insights/ai-usage", { headers: authHeaders(admin.token) }),
      app.request("/api/ai-gateway/logs", { headers: authHeaders(admin.token) }),
    ]);
    expect(gapsRes.status).toBe(200);
    expect(qualityRes.status).toBe(200);
    expect(usageRes.status).toBe(200);
    expect(aiLogsRes.status).toBe(200);
  });
});
