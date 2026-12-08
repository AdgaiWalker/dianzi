import { Hono } from "hono";
import type { UpdateMemberProfileRequest } from "@dianzi/shared";
import { ok, readJson, sendResult } from "../../lib/http";
import { authMiddleware, requireAuthUser, resolveAuthUser } from "../../middleware/auth";
import { requireSiteContext, resolveConcreteWorkspace } from "../../middleware/site";
import {
  confirmPasswordReset,
  createAdminInviteCode,
  finishGitHubOAuth,
  getGitHubOAuthStatus,
  getIdentityModuleStatus,
  loginIdentity,
  readIdentityMe,
  registerIdentity,
  requestPasswordReset,
  startGitHubOAuth,
  submitApplicationRequest,
  updateMemberProfile,
  verifyIdentityEmail,
} from "./service";
import type {
  ApplicationRequestInput,
  CreateInviteCodeRequest,
  EmailVerificationRequest,
  GitHubOAuthStartRequest,
  LoginRequest,
  PasswordResetConfirmRequest,
  PasswordResetRequest,
  RegisterRequest,
} from "./types";

export const identityRoute = new Hono();

identityRoute.get("/api/identity/health", (c) => ok(c, getIdentityModuleStatus()));

identityRoute.get("/api/identity/oauth/github/status", (c) =>
  ok(c, getGitHubOAuthStatus(resolveConcreteWorkspace(requireSiteContext(c)))),
);

identityRoute.post("/api/identity/oauth/github/start", async (c) => {
  const body = await readJson<GitHubOAuthStartRequest>(c);
  const result = await startGitHubOAuth(
    body,
    resolveAuthUser(c),
    resolveConcreteWorkspace(requireSiteContext(c)),
  );
  return sendResult(c, result);
});

identityRoute.get("/api/identity/oauth/github/callback", async (c) => {
  const result = await finishGitHubOAuth({
    code: c.req.query("code"),
    state: c.req.query("state"),
    error: c.req.query("error"),
    errorDescription: c.req.query("error_description"),
  });
  return c.redirect(result.redirectUrl, 302);
});

identityRoute.post("/api/identity/register", async (c) => {
  const body = await readJson<RegisterRequest>(c);
  const result = await registerIdentity(body, resolveConcreteWorkspace(requireSiteContext(c)));
  return sendResult(c, result, 201);
});

identityRoute.post("/api/identity/applications", async (c) => {
  const body = await readJson<ApplicationRequestInput>(c);
  const result = await submitApplicationRequest(body, resolveConcreteWorkspace(requireSiteContext(c)));
  return sendResult(c, result, 201);
});

identityRoute.post("/api/identity/invites", authMiddleware, async (c) => {
  const body = await readJson<CreateInviteCodeRequest>(c);
  const result = await createAdminInviteCode(
    body,
    requireAuthUser(c),
    resolveConcreteWorkspace(requireSiteContext(c)),
  );
  return sendResult(c, result, 201);
});

identityRoute.post("/api/identity/login", async (c) => {
  const body = await readJson<LoginRequest>(c);
  const result = await loginIdentity(body, resolveConcreteWorkspace(requireSiteContext(c)));
  return sendResult(c, result);
});

identityRoute.get("/api/identity/me", authMiddleware, async (c) => {
  const result = await readIdentityMe(requireAuthUser(c));
  return sendResult(c, result);
});

identityRoute.patch("/api/identity/profile", authMiddleware, async (c) => {
  const result = await updateMemberProfile(
    requireAuthUser(c),
    await readJson<UpdateMemberProfileRequest>(c),
  );
  return sendResult(c, result);
});

identityRoute.post("/api/identity/email/verify", async (c) => {
  const body = await readJson<EmailVerificationRequest>(c);
  const result = await verifyIdentityEmail(body);
  return sendResult(c, result);
});

identityRoute.post("/api/identity/password-reset/request", async (c) => {
  const body = await readJson<PasswordResetRequest>(c);
  const result = await requestPasswordReset(body, resolveConcreteWorkspace(requireSiteContext(c)));
  return sendResult(c, result);
});

identityRoute.post("/api/identity/password-reset/confirm", async (c) => {
  const body = await readJson<PasswordResetConfirmRequest>(c);
  const result = await confirmPasswordReset(body);
  return sendResult(c, result);
});
