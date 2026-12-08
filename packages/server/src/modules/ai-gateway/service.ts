import {
  checkSensitiveWords,
  getErrorMessage,
  normalizeWorkspaceId,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type ChatMessage,
  type FrameworkConfig,
  type SiteContext,
  type WorkspaceId,
} from "@dianzi/shared";
import type { AuthTokenPayload } from "../../lib/auth";
import { consumeQuota } from "../billing/repository";
import { assertSiteReadable } from "../../db/site-aware";
import { createModerationTask } from "../moderation/repository";
import { isAtLeastReviewer } from "../platform/permissions";
import { readFrameworkConfig } from "../platform/service";
import { createAiCallLog, getAiGatewayModuleStatus as repoModuleStatus, listAiCallLogs } from "./repository";
import { buildAiPretextMessages } from "./pretext";
import type { AiGatewayFallbackReason } from "./types";

export type { ChatCompletionRequest, ChatCompletionResponse, ChatMessage };

export function getAiGatewayModuleStatus() {
  return repoModuleStatus();
}

export async function callGatewayChat(input: {
  site: WorkspaceId;
  actor: AuthTokenPayload | null;
  guestKey: string;
  route: string;
  body: ChatCompletionRequest;
  fallback: ChatCompletionResponse;
  quotaCost?: number;
  frameworkConfig?: FrameworkConfig;
}) {
  const start = Date.now();
  const site = normalizeWorkspaceId(input.site);
  const quotaCost = input.quotaCost ?? 1;
  const resolvedModel = input.body.model?.trim() || process.env.AI_MODEL?.trim() || "glm-4-flash";
  const frameworkConfig = input.frameworkConfig ?? (await readFrameworkConfig(site));
  const messages = buildAiPretextMessages({
    site,
    route: input.route,
    goal: input.body.goal,
    scenario: input.body.scenario,
    messages: input.body.messages,
    frameworkConfig,
  });
  const prompt = messages.map((message) => message.content).join("\n");

  if (checkSensitiveWords(prompt).hit) {
    await logGatewayCall({ ...input, site }, "demo", "sensitive_blocked", start);
    return {
      mode: "demo" as const,
      fallbackReason: "sensitive_blocked" as const,
      model: "demo-fallback",
      response: input.fallback,
    };
  }

  if (!hasAIConfig()) {
    await logGatewayCall({ ...input, site }, "demo", "missing_key", start);
    return {
      mode: "demo" as const,
      fallbackReason: "missing_key" as const,
      model: "demo-fallback",
      response: input.fallback,
    };
  }

  const quota = await reserveQuota({ ...input, site }, quotaCost);
  if (!quota.ok) {
    await logGatewayCall({ ...input, site }, "demo", "quota_exhausted", start);
    return {
      mode: "demo" as const,
      fallbackReason: "quota_exhausted" as const,
      model: "demo-fallback",
      response: input.fallback,
    };
  }

  try {
    const { goal: _goal, scenario: _scenario, ...gatewayBody } = input.body;
    const response = await fetch(`${getAIBaseURL()}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.AI_API_KEY?.trim()}`,
      },
      body: JSON.stringify({
        ...gatewayBody,
        messages,
        model: resolvedModel,
        stream: false,
      }),
    });

    if (!response.ok) {
      await logGatewayCall({ ...input, site }, "demo", "network_error", start);
      return {
        mode: "demo" as const,
        fallbackReason: "network_error" as const,
        model: "demo-fallback",
        response: input.fallback,
      };
    }

    const data = (await response.json()) as ChatCompletionResponse;
    const outputText = extractOutputText(data);
    if (!outputText) {
      await logGatewayCall({ ...input, site }, "demo", "empty_result", start);
      return {
        mode: "demo" as const,
        fallbackReason: "empty_result" as const,
        model: "demo-fallback",
        response: input.fallback,
      };
    }

    if (checkSensitiveWords(outputText).hit) {
      await logGatewayCall({ ...input, site }, "demo", "sensitive_output", start);
      return {
        mode: "demo" as const,
        fallbackReason: "sensitive_output" as const,
        model: "demo-fallback",
        response: input.fallback,
      };
    }

    const usage = data.usage;
    const tokens = usage
      ? { prompt: usage.prompt_tokens, completion: usage.completion_tokens, total: usage.total_tokens }
      : undefined;
    await logGatewayCall({ ...input, site }, "ai", "", start, tokens);

    maybeSampleForModeration({ ...input, site }, outputText);

    return { mode: "ai" as const, fallbackReason: "" as const, model: resolvedModel, response: data };
  } catch {
    await logGatewayCall({ ...input, site }, "demo", "network_error", start);
    return {
      mode: "demo" as const,
      fallbackReason: "network_error" as const,
      model: "demo-fallback",
      response: input.fallback,
    };
  }
}

export async function readAiGatewayLogs(site: SiteContext, actor: AuthTokenPayload) {
  assertSiteReadable(site, actor.site, actor.role);
  if (!isAtLeastReviewer(actor.role!)) {
    throw new AiGatewayPermissionError("没有 AI 调用日志访问权限");
  }
  return listAiCallLogs(site);
}

async function reserveQuota(
  input: { site: WorkspaceId; actor: AuthTokenPayload | null; guestKey: string; route: string },
  quotaCost: number,
) {
  if (quotaCost <= 0) return { ok: true as const };

  if (!input.actor) {
    return consumeGuestQuota(input.site, input.guestKey, quotaCost);
  }

  const userId = Number(input.actor.sub);
  if (!Number.isInteger(userId)) return { ok: false as const };
  if (input.actor.site && input.actor.site !== input.site && input.actor.role !== "admin") {
    return { ok: false as const };
  }

  const result = await consumeQuota({
    userId,
    site: input.site,
    amount: quotaCost,
    reason: `ai:${input.route}`,
  });

  return result?.ok ? { ok: true as const } : { ok: false as const };
}

async function logGatewayCall(
  input: { site: WorkspaceId; actor: AuthTokenPayload | null; route: string },
  mode: "ai" | "demo",
  fallbackReason: AiGatewayFallbackReason,
  start: number,
  tokens?: { prompt: number; completion: number; total: number },
) {
  await createAiCallLog({
    site: input.site,
    userId: input.actor ? toNumberOrNull(input.actor.sub) : null,
    route: input.route,
    mode,
    fallbackReason,
    latencyMs: Date.now() - start,
    promptTokens: tokens?.prompt,
    completionTokens: tokens?.completion,
  });
}

function extractOutputText(response: ChatCompletionResponse) {
  const message = response.choices?.[0]?.message;
  const toolArguments = message?.tool_calls?.[0]?.function?.arguments;
  if (typeof toolArguments === "string") return toolArguments.trim();
  return message?.content?.trim() ?? "";
}

export function hasAIConfig(apiKey: string | undefined = process.env.AI_API_KEY): boolean {
  return Boolean(apiKey?.trim());
}

function getAIBaseURL() {
  return (process.env.AI_BASE_URL || "https://open.bigmodel.cn/api/paas/v4").replace(/\/$/, "");
}

function toNumberOrNull(value: string) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function consumeGuestQuota(site: WorkspaceId, guestKey: string, amount: number) {
  const today = new Date().toISOString().slice(0, 10);
  const key = `${today}:${site}:${guestKey}`;
  const used = guestQuotaUsage.get(key) ?? 0;
  const limit = 3;
  if (used + amount > limit) return { ok: false as const };
  guestQuotaUsage.set(key, used + amount);
  return { ok: true as const };
}

const guestQuotaUsage = new Map<string, number>();

const AI_MODERATION_SAMPLE_RATE = 0.1;

function maybeSampleForModeration(
  input: { site: WorkspaceId; actor: AuthTokenPayload | null; route: string },
  outputText: string,
) {
  if (Math.random() > AI_MODERATION_SAMPLE_RATE) return;

  const userId = input.actor ? toNumberOrNull(input.actor.sub) : null;

  void createModerationTask(
    {
      site: input.site,
      type: "ai_output_review",
      targetType: "ai_output",
      targetId: `route:${input.route}`,
      title: `AI 输出抽检 — ${input.route}`,
      reason: "自动抽检",
      payload: {
        route: input.route,
        outputPreview: outputText.slice(0, 500),
        userId,
      },
    },
    null,
  ).catch((err) => {
    console.error("[ai-gateway] moderation sample failed:", getErrorMessage(err, "unknown error"));
  });
}

export class AiGatewayPermissionError extends Error {
  status = 403 as const;

  constructor(message: string) {
    super(message);
    this.name = "AiGatewayPermissionError";
  }
}
