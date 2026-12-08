import type { WorkspaceId } from './site';

export type PlatformRole = 'visitor' | 'user' | 'editor' | 'reviewer' | 'operator' | 'admin';
export type GlobalLevel = 'guest' | 'user' | 'active' | 'author' | 'senior' | 'admin';

const GLOBAL_LEVELS = new Set<string>(['guest', 'user', 'active', 'author', 'senior', 'admin']);

export function isGlobalLevel(value: unknown): value is GlobalLevel {
  return typeof value === 'string' && GLOBAL_LEVELS.has(value);
}

export type CredentialType = 'password' | 'github';

export interface IdentityUser {
  id: string;
  accountId: string;
  profileId: string;
  username: string;
  email: string;
  name: string;
  role: PlatformRole;
  site: WorkspaceId;
  globalLevel: GlobalLevel;
  emailVerified: boolean;
}

export interface AccountRecord {
  id: string;
  handle: string;
  email: string | null;
  name: string;
  globalLevel: GlobalLevel;
  disabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CredentialRecord {
  id: string;
  accountId: string;
  type: CredentialType;
  identifier: string;
  verified: boolean;
  createdAt: string;
}

export interface MemberProfileRecord {
  id: string;
  accountId: string;
  userId: string;
  site: WorkspaceId;
  username: string;
  name: string;
  organization: string | null;
  role: PlatformRole;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface LevelChangeLogRecord {
  id: string;
  accountId: string;
  fromLevel: GlobalLevel | null;
  toLevel: GlobalLevel;
  reason: string;
  changedBy: string | null;
  createdAt: string;
}

export interface RegisterRequest {
  username: string;
  email?: string;
  password: string;
  site?: WorkspaceId;
  organization?: string;
  consentVersion?: string;
  inviteCode?: string;
}

export interface LoginRequest {
  account: string;
  password: string;
  site?: WorkspaceId;
}

export interface IdentitySession {
  token: string;
  user: IdentityUser;
}

export interface IdentityMeResponse {
  user: IdentityUser;
  account: AccountRecord;
  profile: MemberProfileRecord | null;
  profiles?: MemberProfileRecord[];
}

export interface UpdateMemberProfileRequest {
  displayName?: string;
  organization?: string;
}

export interface UpdateMemberProfileResponse {
  profile: MemberProfileRecord;
}

export interface EmailVerificationRequest {
  token: string;
}

export interface EmailVerificationResponse {
  user: IdentityUser;
}

export interface PasswordResetRequest {
  email: string;
  site?: WorkspaceId;
}

export interface PasswordResetRequestResponse {
  message: string;
}

export interface PasswordResetConfirmRequest {
  token: string;
  password: string;
}

export interface PasswordResetConfirmResponse {
  message: string;
}

export type ApplicationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ApplicationRequestInput {
  name: string;
  email: string;
  useCase: string;
  site?: WorkspaceId;
}

export interface ApplicationRequestRecord {
  id: string;
  site: WorkspaceId;
  name: string;
  email: string;
  useCase: string;
  status: ApplicationRequestStatus;
  createdAt: string;
  reviewedAt?: string;
}

export interface CreateInviteCodeRequest {
  code?: string;
  site?: WorkspaceId;
  maxUses?: number;
  expiresAt?: string;
}

export interface InviteCodeRecord {
  id: string;
  site: WorkspaceId;
  code: string;
  maxUses: number;
  usedCount: number;
  expiresAt?: string;
  createdBy?: string;
  createdAt: string;
}

export interface GitHubOAuthStatusResponse {
  configured: boolean;
  site: WorkspaceId;
  callbackUrl?: string;
}

export interface GitHubOAuthStartRequest {
  site?: WorkspaceId;
}

export interface GitHubOAuthStartResponse {
  authorizeUrl: string;
}
