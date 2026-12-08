import { useEffect, type ReactNode } from 'react';
import { create } from 'zustand';
import {
  DEFAULT_FRAMEWORK_CONFIG,
  DEFAULT_WORKSPACE_ID,
  isWorkspaceId,
  normalizeFrameworkConfig,
  type FrameworkConfig,
} from '@dianzi/shared';

interface FrameworkState {
  config: FrameworkConfig;
  workspaceId: string;
  loaded: boolean;
  loading: boolean;
  setConfig: (raw: unknown) => void;
  setWorkspaceId: (workspaceId: string) => void;
  reset: () => void;
}

export const useFrameworkStore = create<FrameworkState>()((set, get) => ({
  config: DEFAULT_FRAMEWORK_CONFIG,
  workspaceId: DEFAULT_WORKSPACE_ID,
  loaded: false,
  loading: false,
  setConfig: (raw) => {
    const normalized = normalizeFrameworkConfig(raw);
    const currentWs = get().workspaceId;
    const hasCurrent = normalized.workspaces.some((ws) => ws.id === currentWs);
    const nextWs = hasCurrent ? currentWs : (normalized.workspaces[0]?.id ?? DEFAULT_WORKSPACE_ID);
    set({
      config: normalized,
      workspaceId: nextWs,
      loaded: true,
      loading: false,
    });
  },
  setWorkspaceId: (workspaceId) => {
    if (!isWorkspaceId(workspaceId)) return;
    set({ workspaceId });
  },
  reset: () =>
    set({
      config: DEFAULT_FRAMEWORK_CONFIG,
      workspaceId: DEFAULT_WORKSPACE_ID,
      loaded: false,
      loading: false,
    }),
}));

export function useFrameworkConfig(): FrameworkConfig {
  return useFrameworkStore((state) => state.config);
}

interface FrameworkProviderProps {
  children: ReactNode;
  loadConfig: () => Promise<FrameworkConfig>;
}

export function FrameworkProvider({ children, loadConfig }: FrameworkProviderProps) {
  const config = useFrameworkStore((state) => state.config);
  const setConfig = useFrameworkStore((state) => state.setConfig);

  useEffect(() => {
    let active = true;
    loadConfig()
      .then((next) => {
        if (active) setConfig(next);
      })
      .catch(() => {
        if (active) setConfig(DEFAULT_FRAMEWORK_CONFIG);
      });

    return () => {
      active = false;
    };
  }, [loadConfig, setConfig]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = `${config.brand.shortName} · ${config.brand.name}`;
    }
  }, [config.brand.name, config.brand.shortName]);

  return <>{children}</>;
}
