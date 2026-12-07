import { randomBytes, scryptSync, timingSafeEqual, createHmac } from "node:crypto";
import type { GlobalLevel, PlatformRole, SiteContext } from "@dianzi/shared";

const SCRYPT_OPTIONS = {
  N: 4096,
  r: 8,
  p: 1,
  maxmem: 16 * 1024 * 1024,
} as const;

export interface AuthTokenPayload {
  sub: string;
  accountId?: string;
  name: string;
  username?: string;
  email?: string;
  site?: SiteContext;
  siteContext?: SiteContext;
  globalLevel?: GlobalLevel;
  role?: PlatformRole;
  iat: string;
  issuedAtMs?: string;
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, SCRYPT_OPTIONS).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64, SCRYPT_OPTIONS);
  const target = Buffer.from(hash, "hex");
  return target.length === candidate.length && timingSafeEqual(candidate, target);
}

// 启动时校验，防止生产环境使用默认 secret
if (!process.env.JWT_SECRET?.trim()) {
  console.warn("[auth] JWT_SECRET 未设置，仅允许开发环境继续。");
}

function getSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error("JWT_SECRET 未配置，拒绝签名/验签。");
  }
  return secret;
}

export function signToken(payload: Record<string, string>) {
  const now = Date.now();
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64Url(
    JSON.stringify({
      ...payload,
      iat: Math.floor(now / 1000).toString(),
      issuedAtMs: now.toString(),
    }),
  );
  const signature = createHmac("sha256", getSecret()).update(`${header}.${body}`).digest("base64url");

  return `${header}.${body}.${signature}`;
}

export function verifyToken(token: string): AuthTokenPayload | null {
  if (typeof token !== "string" || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [header, body, signature] = parts;
  if (!header || !body || !signature) return null;

  const expected = createHmac("sha256", getSecret()).update(`${header}.${body}`).digest("base64url");
  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");

  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsedHeader = JSON.parse(Buffer.from(header, "base64url").toString("utf8")) as { alg?: unknown; typ?: unknown };
    if (parsedHeader?.alg !== "HS256" || parsedHeader?.typ !== "JWT") return null;

    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AuthTokenPayload;
    return payload && typeof payload.sub === "string" && payload.sub.length > 0 ? payload : null;
  } catch {
    return null;
  }
}

function base64Url(value: string) {
  return Buffer.from(value).toString("base64url");
}
