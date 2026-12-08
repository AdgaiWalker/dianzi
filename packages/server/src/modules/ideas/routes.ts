import { Hono } from "hono";
import type { Context } from "hono";
import { isRecord } from "@dianzi/shared";
import { fail, HttpBadRequest, readJson, sendResult } from "../../lib/http";
import { authMiddleware, requireAuthUser, resolveOptionalAuthUser } from "../../middleware/auth";
import { requireSiteContext, resolveConcreteWorkspace } from "../../middleware/site";
import { parsePositiveIntId } from "./engine";
import {
  getIdeaDetail,
  IdeaForbiddenError,
  IdeaNotFoundError,
  IdeaValidationError,
  listPublicIdeas,
  publishRawIdea,
  reactionInteract,
  refineIdeaWithAI,
  responseInteract,
} from "./service";
import type { CreateIdeaInput } from "./types";

export const ideasRoute = new Hono();

function getGuestKey(c: Context): string {
  return c.req.header("x-guest-key") || c.req.header("user-agent") || "anonymous-guest";
}

async function readObjectJson<T extends Record<string, unknown>>(c: Context): Promise<T> {
  const body = await readJson<unknown>(c);
  if (!isRecord(body)) {
    throw new IdeaValidationError("请求体必须为 JSON 对象");
  }
  return body as T;
}

function handleKnownError(c: Context, error: unknown) {
  if (error instanceof HttpBadRequest) {
    return fail(c, 400, "BAD_REQUEST", error.message);
  }
  if (error instanceof IdeaValidationError) {
    return fail(c, error.status, "VALIDATION_ERROR", error.message);
  }
  if (error instanceof IdeaForbiddenError) {
    return fail(c, error.status, "FORBIDDEN", error.message);
  }
  if (error instanceof IdeaNotFoundError) {
    return fail(c, error.status, "NOT_FOUND", error.message);
  }
  return fail(c, 500, "INTERNAL_ERROR", "服务器内部错误，请稍后重试");
}

function parseOptionalQueryInt(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === "") return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

// 1. Submit raw idea (Guest or authenticated; invalid/revoked Bearer token is rejected with 401)
ideasRoute.post("/api/ideas", async (c) => {
  try {
    const auth = await resolveOptionalAuthUser(c);
    if (auth.invalid) {
      return fail(c, 401, "UNAUTHORIZED", "登录状态已失效，请重新登录");
    }
    const body = await readObjectJson<Record<string, unknown>>(c);
    const result = await publishRawIdea(auth.actor, body as unknown as CreateIdeaInput);
    return sendResult(c, result, 201);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

// 2. Refine idea using AI (Guest for public ideas, owner/admin for private ideas)
ideasRoute.post("/api/ideas/:id/structure", async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return fail(c, 400, "VALIDATION_ERROR", "点子 ID 不正确");
  }

  try {
    const auth = await resolveOptionalAuthUser(c);
    if (auth.invalid) {
      return fail(c, 401, "UNAUTHORIZED", "登录状态已失效，请重新登录");
    }
    const site = resolveConcreteWorkspace(requireSiteContext(c));
    const guestKey = getGuestKey(c);

    const result = await refineIdeaWithAI(site, auth.actor, guestKey, id);
    return sendResult(c, result);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

// 3. Get idea detail (hydrated with structure, reactions, responses, edges)
ideasRoute.get("/api/ideas/:id", async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return fail(c, 400, "VALIDATION_ERROR", "点子 ID 不正确");
  }

  try {
    const auth = await resolveOptionalAuthUser(c);
    if (auth.invalid) {
      return fail(c, 401, "UNAUTHORIZED", "登录状态已失效，请重新登录");
    }
    const result = await getIdeaDetail(id, auth.actor);
    return sendResult(c, result);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

// 4. List public ideas on plaza (Supports sorting, normalized tag filtering, and safe pagination)
ideasRoute.get("/api/ideas", async (c) => {
  try {
    const sort = c.req.query("sort") || "latest";
    const tag = c.req.query("tag");
    const limit = parseOptionalQueryInt(c.req.query("limit"));
    const offset = parseOptionalQueryInt(c.req.query("offset"));
    const result = await listPublicIdeas(sort, tag, limit, offset);
    return sendResult(c, result);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

// 5. Toggle reaction interaction (Requires authentication; 201 when added, 200 when removed)
ideasRoute.post("/api/ideas/:id/reactions", authMiddleware, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return fail(c, 400, "VALIDATION_ERROR", "点子 ID 不正确");
  }

  try {
    const actor = requireAuthUser(c);
    const body = await readObjectJson<Record<string, unknown>>(c);
    const result = await reactionInteract(id, actor, body.reaction_type);
    const status = result.data?.action === "removed" ? 200 : 201;
    return sendResult(c, result, status);
  } catch (error) {
    return handleKnownError(c, error);
  }
});

// 6. Submit growth response comment (Requires authentication)
ideasRoute.post("/api/ideas/:id/responses", authMiddleware, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return fail(c, 400, "VALIDATION_ERROR", "点子 ID 不正确");
  }

  try {
    const actor = requireAuthUser(c);
    const body = await readObjectJson<Record<string, unknown>>(c);
    const result = await responseInteract(
      id,
      actor,
      body.response_type,
      body.content,
      body.linked_idea_id,
    );
    return sendResult(c, result, 201);
  } catch (error) {
    return handleKnownError(c, error);
  }
});
