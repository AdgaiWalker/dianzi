import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAiPretextMessages } from "../src/modules/ai-gateway/pretext";
import { callGatewayChat } from "../src/modules/ai-gateway/service";
import { buildRefineMessages } from "../src/modules/ideas/engine";

describe("AI pretext", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.AI_API_KEY;
    delete process.env.AI_BASE_URL;
  });

  it("builds site-specific global pretext messages", () => {
    const cnMessages = buildAiPretextMessages({
      site: "cn",
      route: "ai-gateway.chat",
      goal: "校园打印",
      scenario: "campus_search",
      messages: [{ role: "user", content: "打印店在哪" }],
    });
    const comMessages = buildAiPretextMessages({
      site: "com",
      route: "ai-gateway.chat",
      goal: "论文写作",
      scenario: "compass_solution",
      messages: [{ role: "user", content: "写论文" }],
    });

    expect(cnMessages[0]).toMatchObject({ role: "system" });
    expect(cnMessages[0].content).toContain("盘根校园");
    expect(cnMessages[0].content).toContain("cn 用户数据绝不流向海外");
    expect(cnMessages[0].content).toContain("campus_search");

    expect(comMessages[0]).toMatchObject({ role: "system" });
    expect(comMessages[0].content).toContain("盘根 AI 指南针");
    expect(comMessages[0].content).toContain("禁止收集中国敏感个人信息");
    expect(comMessages[0].content).toContain("compass_solution");
  });

  it("builds DIANZI pretext for ideas/refine route and preserves refine system prompt", () => {
    const refineMessages = buildRefineMessages({
      rawInput: "做一个自动整理报销单据的小工具",
      sourceType: "work_efficiency",
    });

    const messages = buildAiPretextMessages({
      site: "cn",
      route: "ideas/refine",
      messages: refineMessages,
    });

    expect(messages).toHaveLength(3);
    expect(messages[0]).toMatchObject({ role: "system" });
    expect(messages[0].content).toContain("点子 DIANZI");
    expect(messages[0].content).toContain("ideas_refine");
    expect(messages[0].content).not.toContain("盘根校园");
    expect(messages[1]).toEqual(refineMessages[0]);
    expect(messages[2]).toEqual(refineMessages[1]);
  });

  it("injects global pretext before caller messages when sending model requests", async () => {
    process.env.AI_API_KEY = "test-key";
    process.env.AI_BASE_URL = "https://ai.example.test";

    const fetchMock = vi.fn(async (_url: string | URL, _init?: RequestInit) => {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "可执行方案" } }],
          usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await callGatewayChat({
      site: "com",
      actor: null,
      guestKey: "pretext-test",
      route: "ai-gateway.chat",
      body: {
        goal: "论文写作",
        scenario: "compass_solution",
        messages: [
          { role: "system", content: "调用方局部提示" },
          { role: "user", content: "帮我组合工具" },
        ],
      },
      fallback: { choices: [{ message: { content: "fallback" } }] },
      quotaCost: 0,
    });

    expect(result.mode).toBe("ai");
    expect(result.model).toBe("glm-4-flash");
    expect(fetchMock).toHaveBeenCalledOnce();
    const firstCallInit = fetchMock.mock.calls[0]?.[1];
    const requestBody = JSON.parse((firstCallInit?.body as string) ?? "{}") as {
      messages: Array<{ role: string; content: string }>;
    };

    expect(requestBody.messages[0]).toMatchObject({ role: "system" });
    expect(requestBody.messages[0].content).toContain("AI Pretext");
    expect(requestBody.messages[0].content).toContain("盘根 AI 指南针");
    expect(requestBody.messages[1]).toEqual({ role: "system", content: "调用方局部提示" });
    expect(requestBody.messages[2]).toEqual({ role: "user", content: "帮我组合工具" });
    expect(requestBody).not.toHaveProperty("goal");
    expect(requestBody).not.toHaveProperty("scenario");
  });
});
