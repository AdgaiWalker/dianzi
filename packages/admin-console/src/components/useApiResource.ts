import { useCallback, useEffect, useRef, useState } from "react";
import { UX_BACKGROUND_SYNC_EVENT, getErrorMessage } from "@dianzi/shared";

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

export function useApiResource<T>(load: (signal?: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelled, setCancelled] = useState(false);
  const mountedRef = useRef(false);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const runLoad = useCallback(
    (silent: boolean) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      setCancelled(false);

      void load(controller.signal)
        .then((nextData) => {
          if (!mountedRef.current || requestIdRef.current !== requestId) return;
          setData(nextData);
        })
        .catch((err) => {
          if (!mountedRef.current || requestIdRef.current !== requestId) return;
          if (controller.signal.aborted || isAbortError(err)) {
            setCancelled(true);
            return;
          }
          setError(getErrorMessage(err, "请求失败，请稍后重试"));
          if (!silent) {
            setData(null);
          }
        })
        .finally(() => {
          if (!mountedRef.current || requestIdRef.current !== requestId) return;
          setLoading(false);
        });
    },
    [load],
  );

  const refresh = useCallback(() => {
    runLoad(false);
  }, [runLoad]);

  const cancel = useCallback(() => {
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (mountedRef.current) {
      setLoading(false);
      setCancelled(true);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resource hook: initial load triggers refresh which calls setState
    refresh();

    const handleBackgroundSync = () => {
      runLoad(true);
    };
    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleBackgroundSync);

    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
      window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleBackgroundSync);
    };
  }, [refresh, runLoad]);

  return { data, error, loading, cancelled, refresh, cancel };
}
