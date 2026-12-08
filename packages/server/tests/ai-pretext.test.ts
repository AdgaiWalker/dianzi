import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FRAMEWORK_CONFIG, normalizeFrameworkConfig } from "@dianzi/shared";
import { buildAiPretextMessages } from "../src/modules/ai-gateway/pretext";
import { callGatewayChat } from "../src/modules/ai-gateway/service";
import { buildRefineMessages } from "../src/modules/ideas/engine";

describe("AI pretext (FrameworkConfig-driven)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.AI_API_KEY;
    delete process.env.AI_BASE_URL;
  });

  it("derives pretext dynamically from FrameworkConfig brand, systemRole, and guidelines", () => {
    const customConfig = normalizeFrameworkConfig({
      brand: { name: "Acme Knowledge Hub" },
      ai: {
        systemRole: "你是 Acme 团队的内部协作助手。",
        guidelines: ["仅依据团队知识库作答。", "敏感信息需人工复核。"],
      },
    });

    const messages = buildAiPretextMessages({
      site: "default",
      route: "ai-gateway.chat",
      goal: "整理发布流程",
      scenario: "search",
      messages: [{ role: "user", content: "发布检查清单在哪里" }],
      frameworkConfig: customConfig,
    });

    expect(messages[0]).toMatchObject({ role: "system" });
    expect(messages[0].content).toContain("Acme Knowledge Hub");
    expect(messages[0].content).toContain("你是 Acme 团队的内部协作助手。");
    expect(messages[0].content).toContain("仅依据团队知识库作答。");
    expect(messages[0].content).toContain("任务类型: search");
    expect(messages[1]).toEqual({ role: "user", content: "发布检查清单在哪里" });
  });

  it("builds ideas_refine pretext with default FrameworkConfig and preserves refine system prompt", () => {
    const refineMessages = buildRefineMessages({
      rawInput: "做一个自动整理报销单据的小工具",
      sourceType: "workflow_efficiency",
    });

    const messages = buildAiPretextMessages({
      site: "default",
      route: "ideas/refine",
      messages: refineMessages,
    });

    expect(messages).toHaveLength(3);
    expect(messages[0]).toMatchObject({ role: "system" });
    expect(messages[0].content).toContain(DEFAULT_FRAMEWORK_CONFIG.brand.name);
    expect(messages[0].content).toContain("ideas_refine");
    expect(messages[1]).toEqual(refineMessages[0]);
    expect(messages[2]).toEqual(refineMessages[1]);
  });

  it("injects config-driven pretext before caller messages when sending model requests", async () => {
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

    const customConfig = normalizeFrameworkConfig({
      brand: { name: "Nebula Studio" },
      ai: { systemRole: "你是 Nebula Studio 的方案梳理助手。" },
    });

    const result = await callGatewayChat({
      site: "default",
      actor: null,
      guestKey: "pretext-test",
      route: "ai-gateway.chat",
      frameworkConfig: customConfig,
      body: {
        goal: "自动化测试",
        scenario: "plan",
        messages: [
          { role: "system", content: "调用方局部提示" },
          { role: "user", content: "帮我拆解执行步骤" },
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
    expect(requestBody.messages[0].content).toContain("Nebula Studio");
    expect(requestBody.messages[0].content).toContain("你是 Nebula Studio 的方案梳理助手。");
    expect(requestBody.messages[1]).toEqual({ role: "system", content: "调用方局部提示" });
    expect(requestBody.messages[2]).toEqual({ role: "user", content: "帮我拆解执行步骤" });
    expect(requestBody).not.toHaveProperty("goal");
    expect(requestBody).not.toHaveProperty("scenario");
  });
});
