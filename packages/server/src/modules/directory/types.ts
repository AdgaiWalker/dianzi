import type {
  ContentCommentRecord,
  ContentLikeResponse,
  ContentVersion,
  CreateContentCommentRequest,
  CreateContentRequest,
  CreatePlanRequest,
  DirectoryCollectionDetail,
  DirectoryContentRecord,
  DirectoryContentStatus,
  DirectoryContentType,
  DirectoryFavoriteRecord,
  DirectoryGuideDetail,
  DirectoryResourceDetail,
  DirectoryUpdateRecord,
  PlanFeedbackRequest,
  PlanRecord,
  UpdateContentRequest,
  UserDirectoryStats,
} from "@dianzi/shared";

export type {
  ContentCommentRecord,
  ContentLikeResponse,
  ContentVersion,
  CreateContentCommentRequest,
  CreateContentRequest,
  CreatePlanRequest,
  DirectoryCollectionDetail,
  DirectoryContentRecord,
  DirectoryContentStatus,
  DirectoryContentType,
  DirectoryFavoriteRecord,
  DirectoryGuideDetail,
  DirectoryResourceDetail,
  DirectoryUpdateRecord,
  PlanFeedbackRequest,
  PlanRecord,
  UpdateContentRequest,
  UserDirectoryStats,
};

export interface DirectoryModuleStatus {
  module: "directory";
  ready: boolean;
}
