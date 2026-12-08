import { describe, expect, it } from "vitest";
import { isAdminRole, isIdentityUser, parseAdminSession } from "./session";

const validAdminUser = {
  id: "u-1",
  accountId: "a-1",
  profileId: "p-1",
  username: "admin",
  email: "admin@example.com",
  name: "Admin",
  site: "default" as const,
  role: "admin" as const,
  globalLevel: "admin" as const,
  emailVerified: true,
};

describe("admin session fail-closed parsing (BUG-F06 / INV-FE-6)", () => {
  it("accepts a valid admin session with concrete workspace id and admin role", () => {
    const raw = JSON.stringify({ token: "valid-jwt-token", user: validAdminUser });
    const session = parseAdminSession(raw);
    expect(session).toEqual({ token: "valid-jwt-token", user: validAdminUser });
    expect(isIdentityUser(validAdminUser)).toBe(true);
    expect(isIdentityUser({ ...validAdminUser, site: "acme-team" })).toBe(true);
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("reviewer")).toBe(true);
    expect(isAdminRole("operator")).toBe(true);
  });

  it("rejects non-string, empty, or whitespace-only tokens even with a valid admin user", () => {
    const badTokens: unknown[] = [null, undefined, "", "   ", "\t\n", 123, true, {}, ["token"]];
    for (const token of badTokens) {
      const raw = JSON.stringify({ token, user: validAdminUser });
      expect(parseAdminSession(raw)).toBeNull();
    }
  });

  it("rejects non-admin roles, invalid workspace slugs, malformed JSON, and corrupted shapes without throwing", () => {
    const badInputs: Array<string | null> = [
      null,
      "",
      "{not json",
      "null",
      "123",
      "[]",
      JSON.stringify({ token: "ok", user: null }),
      JSON.stringify({ token: "ok", user: { ...validAdminUser, role: "user" } }),
      JSON.stringify({ token: "ok", user: { ...validAdminUser, role: "editor" } }),
      JSON.stringify({ token: "ok", user: { ...validAdminUser, role: "visitor" } }),
      JSON.stringify({ token: "ok", user: { ...validAdminUser, site: "all" } }),
      JSON.stringify({ token: "ok", user: { ...validAdminUser, site: "" } }),
      JSON.stringify({ token: "ok", user: { ...validAdminUser, site: "Invalid Space!" } }),
      JSON.stringify({ token: "ok", user: { ...validAdminUser, globalLevel: 99 } }),
      JSON.stringify({ token: "ok", user: { ...validAdminUser, emailVerified: "yes" } }),
    ];

    for (const raw of badInputs) {
      expect(() => parseAdminSession(raw)).not.toThrow();
      expect(parseAdminSession(raw)).toBeNull();
    }
  });
});
