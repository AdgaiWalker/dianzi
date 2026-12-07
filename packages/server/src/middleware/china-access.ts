import type { MiddlewareHandler } from "hono";

const LOCAL_MEDIA_PLACEHOLDER = "/media-placeholder.svg";
const BLOCKED_MEDIA_RE = /picsum\.photos/i;

export const chinaAccessMediaMiddleware: MiddlewareHandler = async (c, next) => {
  await next();

  const contentType = c.res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return;

  // Fast path: avoid JSON.parse + deep object clone + JSON.stringify when no blocked host appears.
  const rawText = await c.res.clone().text().catch(() => null);
  if (rawText === null || !BLOCKED_MEDIA_RE.test(rawText)) return;

  let payload: unknown;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return;
  }

  const headers = new Headers(c.res.headers);
  headers.delete("content-length");

  c.res = new Response(JSON.stringify(sanitizeBlockedMedia(payload)), {
    status: c.res.status,
    statusText: c.res.statusText,
    headers,
  });
};

export function sanitizeBlockedMedia(value: unknown): unknown {
  if (typeof value === "string") {
    return isBlockedPlaceholderImage(value) ? LOCAL_MEDIA_PLACEHOLDER : value;
  }

  if (Array.isArray(value)) {
    return value.map(sanitizeBlockedMedia);
  }

  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = sanitizeBlockedMedia(entry);
    }
    return out;
  }

  return value;
}

export function isBlockedPlaceholderImage(value: string): boolean {
  return BLOCKED_MEDIA_RE.test(value);
}
