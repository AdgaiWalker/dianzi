import type { SiteContext, WorkspaceId } from './site';

export type LegalDocumentType = 'privacy' | 'terms';
export type LegalDocumentStatus = 'published' | 'archived';
export type AccountDeletionStatus = 'pending' | 'in_review' | 'processing' | 'completed' | 'rejected';

export interface LegalDocumentRecord {
  id: string;
  site: SiteContext;
  type: LegalDocumentType;
  version: string;
  title: string;
  content: string;
  status: LegalDocumentStatus;
  publishedAt: string;
}

export interface UserConsentRecord {
  id: string;
  userId: string;
  site: WorkspaceId;
  documentType: LegalDocumentType;
  version: string;
  consentedAt: string;
}

export interface AccountDeletionRequestRecord {
  id: string;
  userId: string;
  site: WorkspaceId;
  status: AccountDeletionStatus;
  reason?: string;
  requestedAt: string;
  resolvedAt?: string;
}

export interface DataExportResponse {
  userId: string;
  site: WorkspaceId;
  exportedAt: string;
  payload: Record<string, unknown>;
}

export interface ConsentRequest {
  site?: WorkspaceId;
  version: string;
}

export interface AccountDeletionRequestInput {
  reason?: string;
}

export interface CreateLegalDocumentRequest {
  site: WorkspaceId;
  type: LegalDocumentType;
  version: string;
  title: string;
  content: string;
  status?: LegalDocumentStatus;
}

export interface UpdateLegalDocumentStatusRequest {
  status: LegalDocumentStatus;
}

export interface LegalDocumentListResponse {
  items: LegalDocumentRecord[];
}

export interface UserConsentListResponse {
  items: UserConsentRecord[];
}

export interface AccountDeletionRequestListResponse {
  items: AccountDeletionRequestRecord[];
}
