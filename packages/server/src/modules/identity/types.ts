import type {
  ApplicationRequestInput,
  ApplicationRequestRecord,
  CreateInviteCodeRequest,
  EmailVerificationRequest,
  EmailVerificationResponse,
  GitHubOAuthStartRequest,
  GitHubOAuthStartResponse,
  GitHubOAuthStatusResponse,
  IdentityMeResponse,
  IdentitySession,
  IdentityUser,
  InviteCodeRecord,
  LoginRequest,
  PasswordResetConfirmRequest,
  PasswordResetConfirmResponse,
  PasswordResetRequest,
  PasswordResetRequestResponse,
  RegisterRequest,
  UpdateMemberProfileRequest,
  UpdateMemberProfileResponse,
  WorkspaceId,
} from "@dianzi/shared";

export type {
  ApplicationRequestInput,
  ApplicationRequestRecord,
  CreateInviteCodeRequest,
  EmailVerificationRequest,
  EmailVerificationResponse,
  GitHubOAuthStartRequest,
  GitHubOAuthStartResponse,
  GitHubOAuthStatusResponse,
  IdentityMeResponse,
  IdentitySession,
  IdentityUser,
  InviteCodeRecord,
  LoginRequest,
  PasswordResetConfirmRequest,
  PasswordResetConfirmResponse,
  PasswordResetRequest,
  PasswordResetRequestResponse,
  RegisterRequest,
  UpdateMemberProfileRequest,
  UpdateMemberProfileResponse,
};

export interface IdentityModuleStatus {
  module: "identity";
  ready: boolean;
}

export interface IdentityCreateInput {
  accountId?: number;
  username: string;
  email?: string;
  passwordHash?: string;
  site: WorkspaceId;
  githubId?: string;
  nickname?: string;
  avatar?: string;
  organization?: string;
  emailVerified?: boolean;
  consentVersion?: string;
  emailVerificationToken?: string;
  emailVerificationExpiresAt?: Date;
}
