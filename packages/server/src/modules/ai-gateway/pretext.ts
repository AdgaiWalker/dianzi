import {
  DEFAULT_FRAMEWORK_CONFIG,
  normalizeFrameworkConfig,
  type AiPretextScenario,
  type ChatMessage,
  type FrameworkConfig,
  type WorkspaceId,
} from "@dianzi/shared";

export interface AiPretextInput {
  site: WorkspaceId;
  route: string;
  goal?: string;
  scenario?: AiPretextScenario;
  messages?: ChatMessage[];
  frameworkConfig?: FrameworkConfig;
}

export function buildAiPretextMessages(input: AiPretextInput): ChatMessage[] {
  return [
    {
      role: "system",
      content: buildAiPretext(input),
    },
    ...(input.messages ?? []),
  ];
}

function buildAiPretext(input: AiPretextInput): string {
  const config = input.frameworkConfig
    ? normalizeFrameworkConfig(input.frameworkConfig)
    : DEFAULT_FRAMEWORK_CONFIG;
  const scenario = input.scenario ?? inferScenario(input);
  const goal = input.goal?.trim() || extractGoal(input.messages) || "未显式声明";
  const isIdeas = scenario === "ideas_refine" || isIdeasRoute(input.route);

  const guidelinesBlock = config.ai.guidelines.map((line) => `- ${line}`).join("\n");

  if (isIdeas) {
    return [
      `AI Pretext / ${config.brand.name} 点子结构化前置上下文`,
      `工作区: ${input.site}`,
      `调用路由: ${input.route}`,
      `任务类型: ${scenario}`,
      `用户目标: ${goal}`,
      "",
      "系统角色:",
      config.ai.systemRole,
      "",
      "全局规则:",
      guidelinesBlock,
      "- 严格忠于用户原始想法，保持克制、具体、可执行，不夸大、不虚构已验证结果。",
      "- 生成标签应简洁、可复用、贴近主题，便于发现相似点子与协作者。",
      "",
      buildScenarioPretext(scenario),
    ].join("\n");
  }

  return [
    `AI Pretext / ${config.brand.name} 全局前置上下文`,
    `工作区: ${input.site}`,
    `调用路由: ${input.route}`,
    `任务类型: ${scenario}`,
    `用户目标: ${goal}`,
    "",
    "系统角色:",
    config.ai.systemRole,
    "",
    "全局规则:",
    guidelinesBlock,
    "",
    buildScenarioPretext(scenario),
  ].join("\n");
}

function buildScenarioPretext(scenario: AiPretextScenario): string {
  switch (scenario) {
    case "ideas_refine":
      return "任务规则: ideas_refine 必须严格遵守调用方 JSON Schema 要求，提炼标题、摘要、来源背景、问题、目标群体、可行方向、验证步骤、风险与标签。";
    case "search":
      return "任务规则: search 要先基于已有上下文直接回答问题，并标注需要人工复核的条目或时效信息。";
    case "write":
      return "任务规则: write 要生成可人工审核的结构化条目草稿，避免替作者编造未提供的亲身经历或数据。";
    case "summary":
      return "任务规则: summary 仅基于给定正文提炼摘要，不加入原文未提及的事实。";
    case "plan":
      return "任务规则: plan 要输出 3-5 步可执行方案，并包含质量校验或复盘动作。";
    case "chat":
      return "任务规则: chat 要简洁实用，清晰区分已知上下文与推测建议。";
    default:
      return "任务规则: general 要保持克制、准确和可执行。";
  }
}

function isIdeasRoute(route: string): boolean {
  return route === "ideas/refine" || route.startsWith("ideas/") || route.startsWith("ideas.");
}

function inferScenario(input: AiPretextInput): AiPretextScenario {
  if (isIdeasRoute(input.route)) {
    return "ideas_refine";
  }

  const text = `${input.route}\n${input.goal ?? ""}\n${(input.messages ?? []).map((message) => message.content).join("\n")}`;

  if (text.includes("摘要")) return "summary";
  if (text.includes("条目") || text.includes("草稿") || text.includes("写作")) return "write";
  if (text.includes("emit_plan") || text.includes("方案") || text.includes("计划")) return "plan";
  if (text.includes("emit_search") || text.includes("搜索") || text.includes("检索")) return "search";
  return "chat";
}

function extractGoal(messages?: ChatMessage[]): string | undefined {
  const prompt = messages?.map((message) => message.content).join("\n") ?? "";
  const quotedGoal =
    prompt.match(/用户目标:\s*"([^"]+)"/)?.[1] ??
    prompt.match(/用户查询:\s*"([^"]+)"/)?.[1] ??
    prompt.match(/点子原始内容:\s*"([^"]+)"/)?.[1];
  if (quotedGoal?.trim()) return quotedGoal.trim();
  return undefined;
}
