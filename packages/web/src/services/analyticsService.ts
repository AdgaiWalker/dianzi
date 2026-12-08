import {
  BEHAVIOR_EVENT_NAMES,
  DEFAULT_WORKSPACE_ID,
  WORKSPACE_HEADER,
  type BehaviorEventName,
} from '@dianzi/shared';
import { useFrameworkStore } from '@/store/useFrameworkStore';

const baseURL = import.meta.env.VITE_API_BASE_URL ?? '';
const ALLOWED_EVENTS = new Set<string>(BEHAVIOR_EVENT_NAMES);

export function trackBehaviorEvent(
  eventType: BehaviorEventName,
  metadata: Record<string, unknown> = {},
) {
  if (!ALLOWED_EVENTS.has(eventType)) return;
  const workspace = useFrameworkStore.getState().workspaceId || DEFAULT_WORKSPACE_ID;

  fetch(`${baseURL}/api/analytics/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [WORKSPACE_HEADER]: workspace,
    },
    body: JSON.stringify({ site: workspace, event: eventType, metadata }),
  }).catch((error) => {
    console.error('analytics event failed', error);
  });
}
