import type { IdentityUser } from "@dianzi/shared";
import { isGlobalLevel } from "@dianzi/shared";
import type { AdminSession } from "../types";

export function parseAdminSession(raw: string | null): AdminSession | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<AdminSession> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.token !== "string" || parsed.token.trim().length === 0) return null;
    if (!isIdentityUser(parsed.user) || !isAdminRole(parsed.user.role)) return null;
    return { token: parsed.token, user: parsed.user };
  } catch {
    return null;
  }
}

export function readSession(): AdminSession | null {
  return parseAdminSession(localStorage.getItem("admin_session"));
}

export function isIdentityUser(value: unknown): value is IdentityUser {
  if (!value || typeof value !== "object") return false;
  const user = value as Partial<IdentityUser>;
  return (
    typeof user.id === "string" &&
    typeof user.accountId === "string" &&
    typeof user.profileId === "string" &&
    typeof user.username === "string" &&
    typeof user.email === "string" &&
    typeof user.name === "string" &&
    (user.site === "cn" || user.site === "com") &&
    isAdminRole(user.role) &&
    isGlobalLevel(user.globalLevel) &&
    typeof user.emailVerified === "boolean"
  );
}

export function isAdminRole(role: unknown): role is "reviewer" | "operator" | "admin" {
  return role === "reviewer" || role === "operator" || role === "admin";
}
