import type { SiteContext, WorkspaceId } from './site';

export const BEHAVIOR_EVENT_NAMES = [
  'search',
  'search_no_result',
  'ai_fallback',
  'feedback_helpful',
  'feedback_changed',
  'post_created',
  'reply_created',
  'space_visit',
  'entry_read',
  'favorite',
  'idea_created',
  'idea_structured',
  'plan_generate',
  'plan_save',
  'plan_export',
  'plan_feedback',
  'directory_item_click',
] as const;

export type BehaviorEventName = (typeof BEHAVIOR_EVENT_NAMES)[number];

export interface BehaviorEventRecord {
  id: string;
  site: WorkspaceId;
  userId: string | null;
  event: BehaviorEventName;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface CreateBehaviorEventRequest {
  site?: WorkspaceId;
  event: BehaviorEventName;
  metadata?: Record<string, unknown>;
}

export interface AnalyticsMetric {
  key: string;
  label: string;
  value: number;
  unit?: string;
  site: SiteContext;
}

export interface BehaviorEventListResponse {
  items: BehaviorEventRecord[];
}

export interface AnalyticsMetricListResponse {
  items: AnalyticsMetric[];
}
