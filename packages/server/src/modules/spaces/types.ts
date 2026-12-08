import type {
  AdminEntryDetail,
  CreateSpaceRequest,
  EntryFeedbackResponse,
  MemberVerificationRecord,
  PostReplyRequest,
  PostStatusResponse,
  SiteContext,
  SpaceClaimScanItem,
  SpaceClaimScanRequest,
  SpaceClaimScanResponse,
  SpaceSearchHit,
  SpaceSearchMode,
  SpaceSearchStateResponse,
  SpaceSummary,
  SubmitVerificationRequest,
} from "@dianzi/shared";

export type {
  AdminEntryDetail,
  CreateSpaceRequest,
  EntryFeedbackResponse,
  MemberVerificationRecord,
  PostReplyRequest,
  PostStatusResponse,
  SiteContext,
  SpaceClaimScanItem,
  SpaceClaimScanRequest,
  SpaceClaimScanResponse,
  SpaceSearchHit,
  SpaceSearchMode,
  SpaceSearchStateResponse,
  SpaceSummary,
  SubmitVerificationRequest,
};

export interface SpacesModuleStatus {
  module: "spaces";
  ready: boolean;
}
