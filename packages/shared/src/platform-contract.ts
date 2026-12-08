import type { WorkspaceId } from './site';

export interface WorkspaceCapabilityResponse {
  workspace: WorkspaceId;
  canPost: boolean;
  canWriteEntry: boolean;
  canCreateSpace: boolean;
  canUseAi: boolean;
  canSavePlan: boolean;
  canExportPlan: boolean;
  canSubmitContent: boolean;
  aiCreditsRemaining: number;
  lockedReason: string | null;
}

export type CapabilityResponse = WorkspaceCapabilityResponse;

export interface PlatformCapabilityItem {
  key: string;
  label: string;
  enabled: boolean;
  lockedReason: string | null;
}

export interface PlatformCapabilityListResponse {
  workspace: WorkspaceId;
  items: PlatformCapabilityItem[];
}
