import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  UX_BACKGROUND_SYNC_EVENT,
  bindDirtyInputGuard,
  buildGuardedAiPrompt,
  clearUserDirty,
  createEpisodeLogger,
  createImeEnterGuard,
  isUserDirty,
  markUserDirty,
  resolveFieldValue,
  type EpisodeLogger,
  type ImeEnterGuard,
  type ImeKeyEventLike,
} from "@dianzi/shared";

export const ADMIN_EPISODE_STORAGE_KEY = "dianzi_admin_ux_episodes";

export const adminEpisodeLogger: EpisodeLogger = createEpisodeLogger({
  storageKey: ADMIN_EPISODE_STORAGE_KEY,
  maxEntries: 200,
});

export function useImeGuard(): ImeEnterGuard {
  const [guard] = useState<ImeEnterGuard>(() => createImeEnterGuard());
  return guard;
}

export function shouldPreventImeEnter(imeGuard: ImeEnterGuard, event: ImeKeyEventLike): boolean {
  const isEnter = event.key === "Enter" || event.keyCode === 13 || event.nativeEvent?.keyCode === 13;
  if (!isEnter) return false;
  return imeGuard.shouldBlockEnter(event);
}

export interface UseDirtyInputOptions {
  value: string;
  onChange: (nextValue: string) => void;
  incomingValue?: string | null;
  fallback?: string;
}

/**
 * Protects controlled inputs against background sync clobbering (TB-06):
 * - Attaches native DOM `input` listener via `bindDirtyInputGuard` so both
 *   human typing and programmatic probes mark `data-user-dirty="true"` and
 *   sync React state immediately.
 * - Listens to `ux:background-sync` and resolves values via `resolveFieldValue`
 *   so human dirty edits always dominate incoming server/system refreshes.
 */
export function useDirtyInput<T extends HTMLInputElement | HTMLTextAreaElement>(
  inputRef: RefObject<T | null>,
  { value, onChange, incomingValue, fallback = "" }: UseDirtyInputOptions,
) {
  const valueRef = useRef(value);
  const incomingRef = useRef(incomingValue);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    incomingRef.current = incomingValue;
  }, [incomingValue]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;

    const unbind = bindDirtyInputGuard(el, (nextValue) => {
      valueRef.current = nextValue;
      onChangeRef.current(nextValue);
    });

    const handleBackgroundSync = (event: Event) => {
      const target = inputRef.current;
      if (!target) return;
      const dirty = isUserDirty(target);
      const detail = (event as CustomEvent<{ incomingValue?: string } | undefined>).detail;
      const candidate =
        detail && typeof detail.incomingValue === "string"
          ? detail.incomingValue
          : incomingRef.current;

      const resolved = resolveFieldValue({
        userValue: dirty ? target.value : valueRef.current,
        dirty,
        incomingValue: candidate,
        fallback,
      });

      if (resolved !== valueRef.current) {
        valueRef.current = resolved;
        onChangeRef.current(resolved);
      }
    };

    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleBackgroundSync);
    return () => {
      unbind();
      window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleBackgroundSync);
    };
  }, [fallback, inputRef]);

  const markDirty = useCallback(() => {
    markUserDirty(inputRef.current);
  }, [inputRef]);

  const resetDirty = useCallback(() => {
    clearUserDirty(inputRef.current);
  }, [inputRef]);

  const syncFromIncoming = useCallback(
    (nextIncoming: string | null | undefined) => {
      const target = inputRef.current;
      const dirty = isUserDirty(target);
      const resolved = resolveFieldValue({
        userValue: dirty && target ? target.value : valueRef.current,
        dirty,
        incomingValue: nextIncoming,
        fallback,
      });
      if (resolved !== valueRef.current) {
        valueRef.current = resolved;
        onChangeRef.current(resolved);
      }
    },
    [fallback, inputRef],
  );

  return {
    markDirty,
    resetDirty,
    syncFromIncoming,
    isDirty: () => isUserDirty(inputRef.current),
  };
}

export function buildAdminDiagnosticPrompt(params: {
  site: string;
  route: string;
  lastError?: string | null;
}): string {
  const report = adminEpisodeLogger.buildChineseCheckup();
  return buildGuardedAiPrompt({
    platform: "dianzi/admin-console",
    stage: params.route || "/",
    errorCode: params.lastError ? "ADMIN_API_OR_UI_ERROR" : "HEALTH_CHECK",
    context: {
      site: params.site,
      episodes: report.totalEpisodes,
      successRate: `${Math.round(report.successRate * 100)}%`,
      lastError: params.lastError ?? "none",
    },
    instruction: "根据以上脱敏状态摘要排查点子框架控制台当前异常并给出最小修复建议。",
  });
}

export function triggerBackgroundSync(detail?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(UX_BACKGROUND_SYNC_EVENT, { detail }));
}
