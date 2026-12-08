import { Hono } from "hono";
import type { Context } from "hono";
import { fail, ok, readJson } from "../../lib/http";
import { authMiddleware, requireAuthUser, resolveAuthUser } from "../../middleware/auth";
import { requireSiteContext, resolveConcreteWorkspace } from "../../middleware/site";
import {
  AiGatewayPermissionError,
  callGatewayChat,
  getAiGatewayModuleStatus,
  readAiGatewayLogs,
} from "./service";
import type { ChatCompletionRequest } from "./service";

export const aiGatewayRoute = new Hono();

aiGatewayRoute.get("/api/ai-gateway/health", (c) => ok(c, getAiGatewayModuleStatus()));

aiGatewayRoute.post("/api/ai-gateway/chat", async (c) => {
  const site = resolveConcreteWorkspace(requireSiteContext(c));
  const body = await readJson<ChatCompletionRequest>(c);
  const fallback = buildGatewayFallback(body);
  const result = await callGatewayChat({
    site,
    actor: resolveAuthUser(c),
    guestKey: readGuestKey(c),
    route: "ai-gateway.chat",
    body,
    fallback,
    quotaCost: 1,
  });

  return ok(c, {
    ...result.response,
    mode: result.mode,
    fallbackReason: result.fallbackReason,
  });
});

aiGatewayRoute.get("/api/ai-gateway/logs", authMiddleware, async (c) => {
  try {
    return ok(c, { items: await readAiGatewayLogs(requireSiteContext(c), requireAuthUser(c)) });
  } catch (error) {
    if (error instanceof AiGatewayPermissionError) {
      return fail(c, error.status, "AI_GATEWAY_FORBIDDEN", error.message);
    }
    throw error;
  }
});

function readGuestKey(c: Context) {
  return c.req.header("x-forwarded-for") ?? c.req.header("cf-connecting-ip") ?? "guest";
}

function buildGatewayFallback(body: ChatCompletionRequest) {
  const prompt = body.messages?.map((message) => message.content).join("\n") ?? "";
  const goal = body.goal?.trim() || prompt.match(/"([^"]+)"/)?.[1] || "当前目标";
  const functionName = getFunctionName(body);
  const argumentsText = functionName?.includes("search")
    ? JSON.stringify({
        summary: `已进入演示模式：${goal}`,
        recommendation: "先依据当前工作区条目完成基础判断，AI 服务恢复后再补充综合分析。",
        suggestedItems: [],
        suggestedEntries: [],
      })
    : JSON.stringify({
        title: `${goal} 的方案草稿`,
        aiAdvice:
          "### 演示模式\n\nAI 服务当前不可用或额度不足，建议按“目标拆解、资源匹配、结果校验”三步推进。\n\n1. 明确目标与交付边界。\n2. 整理现有条目并起草最小可行方案。\n3. 邀请成员评审并记录变更反馈。",
      });

  return {
    choices: [
      {
        message: {
          tool_calls: functionName
            ? [
                {
                  type: "function",
                  function: {
                    name: functionName,
                    arguments: argumentsText,
                  },
                },
              ]
            : undefined,
          content: functionName ? undefined : argumentsText,
        },
      },
    ],
  };
}

function getFunctionName(body: ChatCompletionRequest) {
  const toolChoice = body.tool_choice as { function?: { name?: string } } | undefined;
  return (
    toolChoice?.function?.name ??
    (body.tools?.[0] as { function?: { name?: string } } | undefined)?.function?.name
  );
}
