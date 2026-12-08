import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { db } from "../src/db/client";
import { signToken } from "../src/lib/auth";

function userAuthorization(userId = "1", site = "default") {
  return `Bearer ${signToken({ sub: userId, name: "Test User", site, role: "user" })}`;
}

describe("Ideas API Validation (no DB required)", () => {
  it("should block raw ideas containing sensitive terms", async () => {
    const res = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: "我想做一个买卖枪支交易网",
        sourceType: "life_observation",
      }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should fail validation if the input is too short", async () => {
    const res = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: "想法",
        sourceType: "random_spark",
      }),
    });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should reject malformed JSON, non-object bodies, and non-positive IDs with 400", async () => {
    const badJson = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid",
    });
    expect(badJson.status).toBe(400);

    const nullBody = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "null",
    });
    expect(nullBody.status).toBe(400);

    const zeroId = await app.request("/api/ideas/0");
    expect(zeroId.status).toBe(400);

    const negativeId = await app.request("/api/ideas/-3/structure", { method: "POST" });
    expect(negativeId.status).toBe(400);
  });

  it("should reject private idea submission from guests with 400", async () => {
    const res = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: "这是一个不希望被别人看到的私密点子草稿",
        sourceType: "random_spark",
        visibility: "private",
      }),
    });
    expect(res.status).toBe(400);
  });

  it("should reject invalid reaction/response enums and self-linking with 400", async () => {
    const authHeader = userAuthorization();

    const badReaction = await app.request("/api/ideas/1/reactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader },
      body: JSON.stringify({ reaction_type: "unknown_reaction" }),
    });
    expect(badReaction.status).toBe(400);

    const badResponse = await app.request("/api/ideas/1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader },
      body: JSON.stringify({ response_type: "unknown_type", content: "测试内容" }),
    });
    expect(badResponse.status).toBe(400);

    const selfLink = await app.request("/api/ideas/42/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader },
      body: JSON.stringify({
        response_type: "discussion",
        content: "尝试关联自己",
        linked_idea_id: 42,
      }),
    });
    expect(selfLink.status).toBe(400);
  });
});

describe.skipIf(!db)("Ideas API Postgres Integration", () => {
  it("should allow guests or users to submit a raw idea", async () => {
    const res = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: "我想做一个帮公司整理旧发票的 AI 助理",
        sourceType: "work_efficiency",
        visibility: "public",
        allowCollaboration: true,
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.id).toBeDefined();
    expect(body.data.rawInput).toBe("我想做一个帮公司整理旧发票的 AI 助理");
  });

  it("should refine an idea persisting sourceScene/aiModel and hydrate detail with reactions, responses, and edges", async () => {
    const submitRes = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: "我想做一个可以在寝室顺便代拿快递并收取低代金券的工具",
        sourceType: "life_observation",
      }),
    });
    expect(submitRes.status).toBe(201);
    const ideaId = (await submitRes.json()).data.id as number;

    const refineRes = await app.request(`/api/ideas/${ideaId}/structure`, {
      method: "POST",
      headers: { "x-guest-key": "test-key" },
    });
    expect(refineRes.status).toBe(200);
    const refineBody = await refineRes.json();
    expect(refineBody.ok).toBe(true);
    expect(refineBody.data.title).toBeDefined();
    expect(refineBody.data.sourceScene).toBeTruthy();
    expect(refineBody.data.aiModel).toBeTruthy();
    expect(refineBody.data.aiStructure.problem).toBeDefined();

    const detailRes = await app.request(`/api/ideas/${ideaId}`);
    expect(detailRes.status).toBe(200);
    const detailBody = await detailRes.json();
    expect(detailBody.ok).toBe(true);
    expect(detailBody.data.title).toBe(refineBody.data.title);
    expect(detailBody.data.structure).toBeDefined();
    expect(detailBody.data.structure.sourceScene).toBe(refineBody.data.sourceScene);
    expect(detailBody.data.structure.aiModel).toBe(refineBody.data.aiModel);
    expect(Array.isArray(detailBody.data.reactions)).toBe(true);
    expect(Array.isArray(detailBody.data.responses)).toBe(true);
    expect(Array.isArray(detailBody.data.edges)).toBe(true);
  });

  it("should exclude unstructured ideas when filtering plaza by tag", async () => {
    const rawRes = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: `未整理原始点子-${Date.now()}-用于验证标签过滤不泄露`,
        sourceType: "random_spark",
      }),
    });
    expect(rawRes.status).toBe(201);
    const rawId = (await rawRes.json()).data.id as number;

    const listRes = await app.request("/api/ideas?tag=早期想法");
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.ok).toBe(true);
    expect(listBody.data.items.some((item: { id: number }) => item.id === rawId)).toBe(false);
  });

  it("should enforce reaction toggle involution and allow growth responses", async () => {
    const submitRes = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: "在校门外摆摊卖多肉植物的想法和推广方式",
        sourceType: "random_spark",
      }),
    });
    const ideaId = (await submitRes.json()).data.id as number;
    await app.request(`/api/ideas/${ideaId}/structure`, { method: "POST" });

    const authHeader = userAuthorization();

    const addRes = await app.request(`/api/ideas/${ideaId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader },
      body: JSON.stringify({ reaction_type: "need" }),
    });
    expect(addRes.status).toBe(201);
    const addBody = await addRes.json();
    expect(addBody.ok).toBe(true);
    expect(addBody.data.action).toBe("added");
    expect(addBody.data.gravityScore).toBe(3);

    // Second identical reaction toggles off and conserves gravityScore
    const removeRes = await app.request(`/api/ideas/${ideaId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader },
      body: JSON.stringify({ reaction_type: "need" }),
    });
    expect(removeRes.status).toBe(200);
    const removeBody = await removeRes.json();
    expect(removeBody.ok).toBe(true);
    expect(removeBody.data.action).toBe("removed");
    expect(removeBody.data.gravityScore).toBe(0);

    const responseRes = await app.request(`/api/ideas/${ideaId}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader },
      body: JSON.stringify({
        response_type: "solution",
        content: "我认为这个点子可以通过先在小范围社群里进行试运行验证。",
      }),
    });
    expect(responseRes.status).toBe(201);
    const responseBody = await responseRes.json();
    expect(responseBody.ok).toBe(true);
  });

  it("should automatically build canonical relationship edges when tags overlap or discussions link ideas", async () => {
    const authHeader = userAuthorization();

    const resA = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: "我想做一个给学校附近快餐店自动点单并智能排单的小软件",
        sourceType: "work_efficiency",
      }),
    });
    const idA = (await resA.json()).data.id as number;
    await app.request(`/api/ideas/${idA}/structure`, { method: "POST" });

    const resB = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rawInput: "这是一个配送辅助小助手，配合点单系统使用",
        sourceType: "life_observation",
      }),
    });
    const idB = (await resB.json()).data.id as number;
    await app.request(`/api/ideas/${idB}/structure`, { method: "POST" });

    const linkRes = await app.request(`/api/ideas/${idB}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authHeader },
      body: JSON.stringify({
        response_type: "discussion",
        content: "本工具可以作为自动点单后台的补充配送终端",
        linked_idea_id: idA,
      }),
    });
    expect(linkRes.status).toBe(201);

    const detailRes = await app.request(`/api/ideas/${idB}`);
    const detailBody = await detailRes.json();
    expect(detailBody.data.edges.length).toBeGreaterThan(0);
    for (const edge of detailBody.data.edges) {
      expect(edge.sourceIdeaId).toBeLessThan(edge.targetIdeaId);
    }
  });

  it("should protect private ideas from guests and non-owners", async () => {
    const ownerAuth = userAuthorization("1", "cn");
    const otherAuth = userAuthorization("2", "cn");

    const createRes = await app.request("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: ownerAuth },
      body: JSON.stringify({
        rawInput: "这是一个只有创建者本人可见的私密想法记录",
        sourceType: "random_spark",
        visibility: "private",
      }),
    });
    expect(createRes.status).toBe(201);
    const ideaId = (await createRes.json()).data.id as number;

    const guestGet = await app.request(`/api/ideas/${ideaId}`);
    expect(guestGet.status).toBe(403);

    const otherGet = await app.request(`/api/ideas/${ideaId}`, {
      headers: { Authorization: otherAuth },
    });
    expect(otherGet.status).toBe(403);

    const ownerGet = await app.request(`/api/ideas/${ideaId}`, {
      headers: { Authorization: ownerAuth },
    });
    expect(ownerGet.status).toBe(200);
  });
});
