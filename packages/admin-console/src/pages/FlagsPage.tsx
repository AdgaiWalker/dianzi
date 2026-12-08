import { useCallback, useMemo, useRef, useState } from "react";
import { getErrorMessage } from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { useApiResource } from "../components/useApiResource";
import { shouldPreventImeEnter, useDirtyInput, useImeGuard } from "../lib/ux";
import type { PageProps } from "../types";
import type { FeatureFlag } from "../services/api";
import { getFeatureFlags, updateSiteConfig } from "../services/api";

interface PendingFlagToggle {
  flag: FeatureFlag;
  nextEnabled: boolean;
  dialog: ConfirmDialogRequest;
}

export function FlagsPage({ site, token }: PageProps) {
  const [filterQuery, setFilterQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pendingToggle, setPendingToggle] = useState<PendingFlagToggle | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const filterRef = useRef<HTMLInputElement | null>(null);
  const imeGuard = useImeGuard();

  const filterDirty = useDirtyInput(filterRef, {
    value: filterQuery,
    onChange: setFilterQuery,
    fallback: "",
  });

  const cnLoad = useCallback((signal?: AbortSignal) => getFeatureFlags("cn", token, signal), [token]);
  const cnResource = useApiResource(cnLoad);

  const comLoad = useCallback((signal?: AbortSignal) => getFeatureFlags("com", token, signal), [token]);
  const comResource = useApiResource(comLoad);

  const cnFlags = useMemo(() => {
    const all = cnResource.data?.items ?? [];
    const q = filterQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (f) => f.key.toLowerCase().includes(q) || (f.description || "").toLowerCase().includes(q),
    );
  }, [cnResource.data?.items, filterQuery]);

  const comFlags = useMemo(() => {
    const all = comResource.data?.items ?? [];
    const q = filterQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (f) => f.key.toLowerCase().includes(q) || (f.description || "").toLowerCase().includes(q),
    );
  }, [comResource.data?.items, filterQuery]);

  const requestToggle = (flag: FeatureFlag) => {
    const nextEnabled = !flag.enabled;
    setPendingToggle({
      flag,
      nextEnabled,
      dialog: {
        title: nextEnabled ? "确认开启功能开关" : "确认关闭功能开关",
        impactScope: nextEnabled
          ? "开启后对应站点将立即启用该功能分支并记录审计日志。"
          : "关闭后对应站点将立即停止该功能分支，线上用户可能受影响。",
        targetSummary: `开关 ${flag.key} · 站点 ${flag.site} · ${flag.enabled ? "ON -> OFF" : "OFF -> ON"}`,
        confirmLabel: nextEnabled ? "确认开启" : "确认关闭",
        tone: nextEnabled ? "primary" : "danger",
        actionName: "admin_feature_flag_toggle",
      },
    });
  };

  const executeToggle = async () => {
    if (!pendingToggle) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    setMessage(null);
    try {
      await updateSiteConfig(
        site,
        token,
        pendingToggle.flag.id,
        { value: { enabled: pendingToggle.nextEnabled } },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setMessage(`功能开关 ${pendingToggle.flag.key} 已${pendingToggle.nextEnabled ? "开启" : "关闭"}`);
      setPendingToggle(null);
      cnResource.refresh();
      comResource.refresh();
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessage(getErrorMessage(err, "切换功能开关失败"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSubmitting(false);
      }
    }
  };

  const renderFlagRow = (flag: FeatureFlag) => (
    <div className="table-row" key={flag.id}>
      <div>
        <div className="font-medium text-ink">{flag.key}</div>
        <div className="mt-0.5 text-sm text-neutral-500">{flag.description || "无描述"}</div>
      </div>
      <button
        className={`${flag.enabled ? "primary-button" : "ghost-button"} ux-btn-squish min-w-16`}
        type="button"
        aria-pressed={flag.enabled}
        aria-label={`${flag.enabled ? "关闭" : "开启"} ${flag.key}`}
        onClick={() => requestToggle(flag)}
      >
        {flag.enabled ? "ON" : "OFF"}
      </button>
    </div>
  );

  return (
    <PageShell title="功能开关">
      {message && (
        <div role="status" className="notice-line">
          {message}
        </div>
      )}

      <div className="toolbar">
        <div className="w-full max-w-xs">
          <label htmlFor="admin-flags-filter" className="visually-hidden">
            筛选功能开关
          </label>
          <input
            id="admin-flags-filter"
            ref={filterRef}
            type="search"
            className="text-input mt-0 min-h-10"
            placeholder="筛选开关标识或描述"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={filterQuery}
            onCompositionStart={imeGuard.onCompositionStart}
            onCompositionEnd={() => imeGuard.onCompositionEnd()}
            onKeyDown={(event) => {
              if (shouldPreventImeEnter(imeGuard, event)) event.preventDefault();
            }}
            onChange={(event) => {
              filterDirty.markDirty();
              setFilterQuery(event.target.value);
            }}
          />
        </div>
      </div>

      <div className="grid gap-8 xl:grid-cols-2">
        <DataState
          loading={cnResource.loading}
          error={cnResource.error}
          empty={cnFlags.length === 0}
          emptyText="暂无功能开关"
          onRetry={cnResource.refresh}
          onCancel={cnResource.cancel}
        >
          <section className="detail-panel">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-ink">校园站</h2>
              <span className="ux-tabular text-xs text-neutral-500" data-tabular="true">
                {cnFlags.length} 个开关
              </span>
            </div>
            <div className="table-list">{cnFlags.map((flag) => renderFlagRow(flag))}</div>
          </section>
        </DataState>

        <DataState
          loading={comResource.loading}
          error={comResource.error}
          empty={comFlags.length === 0}
          emptyText="暂无功能开关"
          onRetry={comResource.refresh}
          onCancel={comResource.cancel}
        >
          <section className="detail-panel">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-ink">全球站</h2>
              <span className="ux-tabular text-xs text-neutral-500" data-tabular="true">
                {comFlags.length} 个开关
              </span>
            </div>
            <div className="table-list">{comFlags.map((flag) => renderFlagRow(flag))}</div>
          </section>
        </DataState>
      </div>

      <ConfirmDialog
        request={pendingToggle?.dialog ?? null}
        busy={submitting}
        onCancel={() => setPendingToggle(null)}
        onAbortInFlight={() => {
          abortRef.current?.abort();
          setSubmitting(false);
          setPendingToggle(null);
        }}
        onConfirm={() => void executeToggle()}
      />
    </PageShell>
  );
}
