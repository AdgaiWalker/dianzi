import {
  checkSensitiveWords,
  IDEA_REACTION_TYPES,
  IDEA_RESPONSE_TYPES,
  isIdeaReactionType,
  isIdeaResponseType,
  type RefineIdeaResult,
  type WorkspaceId,
} from "@dianzi/shared";
import type { AuthTokenPayload } from "../../lib/auth";
import { callGatewayChat } from "../ai-gateway/service";
import {
  buildFallbackRefinement,
  buildRefineMessages,
  canAccessIdea,
  parsePositiveIntId,
  parseRefinedIdeaOutput,
} from "./engine";
import {
  createRawIdea,
  createResponse,
  findIdeaById,
  queryIdeas,
  saveStructuredResult,
  toggleReaction,
} from "./repository";
import type { CreateIdeaInput } from "./types";

export class IdeaValidationError extends Error {
  status = 400 as const;
  constructor(message: string) {
    super(message);
    this.name = "IdeaValidationError";
  }
}

export class IdeaForbiddenError extends Error {
  status = 403 as const;
  constructor(message: string) {
    super(message);
    this.name = "IdeaForbiddenError";
  }
}

export class IdeaNotFoundError extends Error {
  status = 404 as const;
  constructor(message: string) {
    super(message);
    this.name = "IdeaNotFoundError";
  }
}

export async function publishRawIdea(
  actor: AuthTokenPayload | null,
  input: CreateIdeaInput,
) {
  const text = typeof input.rawInput === "string" ? input.rawInput.trim() : "";
  if (!text || text.length < 5) {
    throw new IdeaValidationError("点子内容太短，多写几个字吧。(最少5字)");
  }

  const sourceType = typeof input.sourceType === "string" ? input.sourceType.trim() : "";
  if (!sourceType) {
    throw new IdeaValidationError("请选择点子来源类别");
  }

  const visibility = input.visibility ?? "public";
  if (visibility !== "public" && visibility !== "private") {
    throw new IdeaValidationError("可见范围仅支持 public 或 private");
  }

  const check = checkSensitiveWords(text);
  if (check.hit) {
    throw new IdeaValidationError(`想法包含不合规词汇: ${check.words.join(", ")}，请修改后提交。`);
  }

  const parsedUserId = actor ? parsePositiveIntId(actor.sub) : null;
  if (visibility === "private" && !parsedUserId) {
    throw new IdeaValidationError("仅登录用户可创建私密点子");
  }

  const idea = await createRawIdea(
    parsedUserId,
    text,
    sourceType,
    visibility,
    input.allowCollaboration !== false,
  );

  return resultOk(idea);
}

export async function refineIdeaWithAI(
  site: WorkspaceId,
  actor: AuthTokenPayload | null,
  guestKey: string,
  ideaId: number,
) {
  const idea = await findIdeaById(ideaId);
  if (!idea) {
    throw new IdeaNotFoundError("未找到该想法或点子");
  }

  if (!canAccessIdea(idea, actor)) {
    throw new IdeaForbiddenError("无权访问或整理该私密点子");
  }

  const fallback = buildFallbackRefinement(idea);
  const messages = buildRefineMessages(idea);

  const result = await callGatewayChat({
    site,
    actor,
    guestKey,
    route: "ideas/refine",
    body: {
      scenario: "ideas_refine",
      goal: fallback.title,
      messages,
      temperature: 0.2,
      max_tokens: 1000,
    },
    fallback: {
      choices: [{ message: { content: JSON.stringify(fallback) } }],
    },
    quotaCost: 1,
  });

  const outputText = result.response.choices?.[0]?.message?.content?.trim() || "";
  const refined = parseRefinedIdeaOutput(outputText, fallback);
  const aiModel = result.model;

  await saveStructuredResult(ideaId, {
    title: refined.title,
    summary: refined.summary,
    sourceScene: refined.sourceScene,
    aiModel,
    tags: refined.tags,
    aiStructure: {
      sourceScene: refined.sourceScene,
      problem: refined.problem,
      targetUsers: refined.targetUsers,
      possibleSolutions: refined.solutions,
      validationSteps: refined.validationSteps,
      risks: refined.risks,
      aiModel,
    },
  });

  const payload: RefineIdeaResult = {
    ideaId,
    title: refined.title,
    summary: refined.summary,
    sourceScene: refined.sourceScene,
    aiModel,
    tags: refined.tags,
    aiStructure: {
      sourceScene: refined.sourceScene,
      problem: refined.problem,
      targetUsers: refined.targetUsers,
      possibleSolutions: refined.solutions,
      validationSteps: refined.validationSteps,
      risks: refined.risks,
      aiModel,
    },
  };

  return resultOk(payload);
}

export async function getIdeaDetail(id: number, actor: AuthTokenPayload | null = null) {
  const idea = await findIdeaById(id);
  if (!idea) {
    throw new IdeaNotFoundError("未找到该想法或点子");
  }
  if (!canAccessIdea(idea, actor)) {
    throw new IdeaForbiddenError("无权查看该私密点子");
  }
  return resultOk(idea);
}

export async function listPublicIdeas(
  sort?: string,
  tag?: string,
  limit?: number,
  offset?: number,
) {
  const data = await queryIdeas(sort, tag, limit, offset);
  return resultOk(data);
}

export async function reactionInteract(
  ideaId: number,
  actor: AuthTokenPayload,
  type: unknown,
) {
  const userId = parsePositiveIntId(actor.sub);
  if (!userId) {
    throw new IdeaValidationError("登录状态已失效");
  }

  if (!isIdeaReactionType(type)) {
    throw new IdeaValidationError(
      `不支持的互动类型，允许值: ${IDEA_REACTION_TYPES.join(", ")}`,
    );
  }

  const idea = await findIdeaById(ideaId);
  if (!idea) {
    throw new IdeaNotFoundError("想法不存在");
  }
  if (!canAccessIdea(idea, actor)) {
    throw new IdeaForbiddenError("无权对该私密点子互动");
  }

  const result = await toggleReaction(ideaId, userId, type);
  return resultOk(result);
}

export async function responseInteract(
  ideaId: number,
  actor: AuthTokenPayload,
  type: unknown,
  content: unknown,
  linkedIdeaId?: unknown,
) {
  const userId = parsePositiveIntId(actor.sub);
  if (!userId) {
    throw new IdeaValidationError("登录状态已失效");
  }

  if (!isIdeaResponseType(type)) {
    throw new IdeaValidationError(
      `不支持的回应类型，允许值: ${IDEA_RESPONSE_TYPES.join(", ")}`,
    );
  }

  const text = typeof content === "string" ? content.trim() : "";
  if (!text) {
    throw new IdeaValidationError("回应内容不能为空");
  }

  const check = checkSensitiveWords(text);
  if (check.hit) {
    throw new IdeaValidationError(`回应包含不合规词汇: ${check.words.join(", ")}，请修改后提交。`);
  }

  let normalizedLinkedId: number | undefined;
  if (linkedIdeaId !== undefined && linkedIdeaId !== null) {
    const parsed = parsePositiveIntId(
      typeof linkedIdeaId === "number" || typeof linkedIdeaId === "string" ? linkedIdeaId : null,
    );
    if (!parsed) {
      throw new IdeaValidationError("关联点子 ID 必须为正整数");
    }
    if (parsed === ideaId) {
      throw new IdeaValidationError("点子不能关联自身");
    }
    normalizedLinkedId = parsed;
  }

  const idea = await findIdeaById(ideaId);
  if (!idea) {
    throw new IdeaNotFoundError("想法不存在");
  }
  if (!canAccessIdea(idea, actor)) {
    throw new IdeaForbiddenError("无权回应私密点子");
  }

  if (normalizedLinkedId !== undefined) {
    const linkedIdea = await findIdeaById(normalizedLinkedId);
    if (!linkedIdea || !canAccessIdea(linkedIdea, actor)) {
      throw new IdeaNotFoundError("关联的目标点子不存在或无权访问");
    }
  }

  const response = await createResponse(ideaId, userId, type, text, normalizedLinkedId);
  return resultOk(response);
}

interface Result<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    status: 400 | 401 | 403 | 404 | 503;
  };
}

function resultOk<T>(data: T): Result<T> {
  return { ok: true, data };
}
