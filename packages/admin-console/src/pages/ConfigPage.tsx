import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { getErrorMessage, type SiteConfigRecord } from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { useApiResource } from "../components/useApiResource";
import { useDirtyInput } from "../lib/ux";
import type { PageProps } from "../types";
import { getSiteConfigs, updateSiteConfig } from "../services/api";

export function ConfigPage({ site, token }: PageProps) {
  const load = useCallback((signal?: AbortSignal) => getSiteConfigs(site, token, signal), [site, token]);
  const resource = useApiResource(load);
  const items = resource.data?.items ?? [];

  return (
    <PageShell title="系统配置">
      <DataState
        loading={resource.loading}
        error={resource.error}
        empty={items.length === 0}
        emptyText="暂无系统配置"
        onRetry={resource.refresh}
        onCancel={resource.cancel}
      >
        <div className="grid gap-8">
          {items.map((item, index) => (
            <ConfigEditor
              key={item.id}
              item={item}
              inputId={index === 0 ? "admin-config-value" : `admin-config-value-${item.id}`}
              isPrimary={index === 0}
              site={site}
              token={token}
              onSaved={resource.refresh}
            />
          ))}
        </div>
      </DataState>
    </PageShell>
  );
}

interface PendingConfigSave {
  parsed: Record<string, unknown>;
  dialog: ConfirmDialogRequest;
}

function ConfigEditor({
  item,
  inputId,
  isPrimary,
  site,
  token,
  onSaved,
}: PageProps & {
  item: SiteConfigRecord;
  inputId: string;
  isPrimary: boolean;
  onSaved: () => void;
}) {
  const serializedIncoming = useMemo(() => JSON.stringify(item.value, null, 2), [item.value]);
  const [value, setValue] = useState(serializedIncoming);
  const [message, setMessage] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<PendingConfigSave | null>(null);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  const editorDirty = useDirtyInput(editorRef, {
    value,
    onChange: (nextVal) => {
      setValue(nextVal);
      setJsonError(null);
    },
    incomingValue: serializedIncoming,
    fallback: "{}",
  });

  const { syncFromIncoming } = editorDirty;

  useEffect(() => {
    syncFromIncoming(serializedIncoming);
  }, [serializedIncoming, syncFromIncoming]);

  const requestSave = () => {
    setMessage(null);
    setJsonError(null);
    const currentRaw = editorRef.current?.value ?? value;
    try {
      const parsed = JSON.parse(currentRaw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setJsonError("配置必须是 JSON 对象");
        editorRef.current?.focus();
        return;
      }
      setPendingSave({
        parsed,
        dialog: {
          title: "确认覆写站点配置",
          impactScope: "保存后将直接覆写线上运行时配置，并写入审计日志。",
          targetSummary: `配置项 ${item.key} · 站点 ${item.site} · 字段数 ${Object.keys(parsed).length}`,
          confirmLabel: "确认保存",
          tone: "danger",
          actionName: "admin_config_save",
        },
      });
    } catch (err) {
      setJsonError(getErrorMessage(err, "JSON 格式无效，请修正后再保存"));
      editorRef.current?.focus();
    }
  };

  const executeSave = async () => {
    if (!pendingSave) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSaving(true);
    setMessage(null);

    try {
      await updateSiteConfig(site, token, item.id, { value: pendingSave.parsed }, controller.signal);
      if (controller.signal.aborted) return;
      editorDirty.resetDirty();
      setPendingSave(null);
      setMessage("配置已保存");
      onSaved();
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessage(getErrorMessage(err, "配置保存失败"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSaving(false);
      }
    }
  };

  return (
    <section className="detail-panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <label htmlFor={inputId} className="block font-semibold text-ink">
            {item.key}
          </label>
          <p className="log-time ux-tabular text-xs text-neutral-500" data-tabular="true">
            {item.site} · {new Date(item.updatedAt).toLocaleString("zh-CN")}
          </p>
        </div>
        <button
          id={isPrimary ? "admin-primary-action" : undefined}
          className="primary-button ux-btn-squish"
          type="button"
          onClick={requestSave}
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          保存
        </button>
      </div>
      <textarea
        id={inputId}
        ref={editorRef}
        className="json-editor"
        value={value}
        aria-invalid={jsonError ? "true" : "false"}
        aria-describedby={jsonError ? `${inputId}-error` : undefined}
        onChange={(event) => {
          editorDirty.markDirty();
          setValue(event.target.value);
          setJsonError(null);
        }}
      />
      {jsonError && (
        <p id={`${inputId}-error`} className="error-msg" role="alert">
          {jsonError}
        </p>
      )}
      {message && (
        <div role="status" className="mt-3 text-sm text-neutral-600">
          {message}
        </div>
      )}

      <ConfirmDialog
        request={pendingSave?.dialog ?? null}
        busy={saving}
        onCancel={() => setPendingSave(null)}
        onAbortInFlight={() => {
          abortRef.current?.abort();
          setSaving(false);
          setPendingSave(null);
        }}
        onConfirm={() => void executeSave()}
      />
    </section>
  );
}
