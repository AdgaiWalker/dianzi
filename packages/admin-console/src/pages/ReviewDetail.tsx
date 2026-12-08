import { useCallback, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowUpCircle, CheckCircle2, Play, XCircle } from "lucide-react";
import { getErrorMessage, type ModerationTaskRecord } from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { useApiResource } from "../components/useApiResource";
import type { PageProps } from "../types";
import { getReviewTask, updateReviewTaskStatus } from "../services/api";

interface PendingStatusChange {
  status: ModerationTaskRecord["status"];
  dialog: ConfirmDialogRequest;
}

export function ReviewDetail({ site, token }: PageProps) {
  const { id = "" } = useParams();
  const [message, setMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingStatusChange | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback((signal?: AbortSignal) => getReviewTask(site, token, id, signal), [site, token, id]);
  const resource = useApiResource(load);

  const executeStatusChange = async (status: ModerationTaskRecord["status"]) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    setMessage(null);
    try {
      await updateReviewTaskStatus(site, token, id, status, controller.signal);
      if (controller.signal.aborted) return;
      setMessage("审核状态已更新");
      setPendingAction(null);
      resource.refresh();
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessage(getErrorMessage(err, "审核状态更新失败"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSubmitting(false);
      }
    }
  };

  const requestStatusChange = (status: ModerationTaskRecord["status"]) => {
    if (status === "in_review") {
      void executeStatusChange(status);
      return;
    }

    const task = resource.data;
    const summary = task
      ? `任务 #${task.id} · ${task.title}（${task.targetType}/${task.targetId}）`
      : `任务 #${id}`;

    if (status === "dismissed") {
      setPendingAction({
        status,
        dialog: {
          title: "确认驳回审核任务",
          impactScope: "驳回后该任务将进入终态并写入审计日志，举报或反馈不会生效。",
          targetSummary: summary,
          confirmLabel: "确认驳回",
          tone: "danger",
          actionName: "review_dismiss",
        },
      });
      return;
    }

    if (status === "escalated") {
      setPendingAction({
        status,
        dialog: {
          title: "确认升级审核任务",
          impactScope: "升级后任务将移交高权限复核队列并记录审计日志。",
          targetSummary: summary,
          confirmLabel: "确认升级",
          tone: "primary",
          actionName: "review_escalate",
        },
      });
      return;
    }

    setPendingAction({
      status,
      dialog: {
        title: "确认标记审核已解决",
        impactScope: "标记解决后将关闭本次审核任务并持久化裁决结果。",
        targetSummary: summary,
        confirmLabel: "确认解决",
        tone: "primary",
        actionName: "review_resolve",
      },
    });
  };

  return (
    <PageShell title="审核详情">
      <DataState
        loading={resource.loading}
        error={resource.error}
        empty={!resource.data}
        emptyText="审核任务不存在"
        onRetry={resource.refresh}
        onCancel={resource.cancel}
      >
        {resource.data && (
          <section className="detail-panel">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-ink">{resource.data.title}</h2>
              <span className="status-text">{resource.data.status}</span>
            </div>
            <dl className="detail-grid">
              <div>
                <dt>工作区</dt>
                <dd>{resource.data.site}</dd>
              </div>
              <div>
                <dt>类型</dt>
                <dd>{resource.data.type}</dd>
              </div>
              <div>
                <dt>目标</dt>
                <dd className="ux-tabular" data-tabular="true">
                  {resource.data.targetType}/{resource.data.targetId}
                </dd>
              </div>
              <div>
                <dt>原因</dt>
                <dd>{resource.data.reason || "暂无原因"}</dd>
              </div>
            </dl>
            <TaskPayload task={resource.data} />
            <div className="action-row">
              {resource.data.status === "pending" && (
                <>
                  <button
                    id="admin-primary-action"
                    className="primary-button ux-btn-squish"
                    type="button"
                    onClick={() => requestStatusChange("in_review")}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    开始处理
                  </button>
                  <button
                    className="ghost-button ux-btn-squish"
                    type="button"
                    onClick={() => requestStatusChange("escalated")}
                  >
                    <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
                    升级
                  </button>
                </>
              )}
              {resource.data.status === "in_review" && (
                <>
                  <button
                    id="admin-primary-action"
                    className="primary-button ux-btn-squish"
                    type="button"
                    onClick={() => requestStatusChange("resolved")}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    解决
                  </button>
                  <button
                    className="danger-button ux-btn-squish"
                    type="button"
                    onClick={() => requestStatusChange("dismissed")}
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    驳回
                  </button>
                </>
              )}
              {resource.data.status === "escalated" && (
                <button
                  id="admin-primary-action"
                  className="primary-button ux-btn-squish"
                  type="button"
                  onClick={() => requestStatusChange("resolved")}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  解决
                </button>
              )}
            </div>
            {message && (
              <div role="status" className="mt-4 text-sm text-neutral-600">
                {message}
              </div>
            )}
          </section>
        )}
      </DataState>

      <ConfirmDialog
        request={pendingAction?.dialog ?? null}
        busy={submitting}
        onCancel={() => setPendingAction(null)}
        onAbortInFlight={() => {
          abortRef.current?.abort();
          setSubmitting(false);
          setPendingAction(null);
        }}
        onConfirm={() => {
          if (pendingAction) {
            void executeStatusChange(pendingAction.status);
          }
        }}
      />
    </PageShell>
  );
}

function TaskPayload({ task }: { task: ModerationTaskRecord }) {
  const entries =
    task.type === "space_claim" ? spaceClaimPayloadEntries(task.payload) : genericPayloadEntries(task.payload);
  if (!entries.length) return null;

  return (
    <section className="section-divider mt-6">
      <h3 className="mb-3 text-sm font-semibold text-neutral-700">任务载荷</h3>
      <dl className="grid gap-3 text-sm md:grid-cols-2">
        {entries.map((entry) => (
          <div key={entry.label}>
            <dt className="text-neutral-500">{entry.label}</dt>
            <dd className="mt-1 break-words font-medium text-ink ux-tabular" data-tabular="true">
              {entry.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function spaceClaimPayloadEntries(payload: Record<string, unknown>) {
  return [
    { label: "空间 ID", value: stringValue(payload.spaceId) },
    { label: "空间标识", value: stringValue(payload.spaceSlug) },
    { label: "当前维护者", value: stringValue(payload.currentOwnerId) },
    { label: "候选维护者", value: stringValue(payload.candidateUserId) },
    { label: "最后活跃时间", value: formatPayloadDate(payload.lastActiveAt) },
  ].filter((entry) => entry.value !== "未提供");
}

function genericPayloadEntries(payload: Record<string, unknown>) {
  return Object.entries(payload).map(([key, value]) => ({
    label: key,
    value: formatPayloadValue(value),
  }));
}

function stringValue(value: unknown) {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number") return String(value);
  return "未提供";
}

function formatPayloadDate(value: unknown) {
  const raw = stringValue(value);
  if (raw === "未提供") return raw;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleString("zh-CN");
}

function formatPayloadValue(value: unknown) {
  if (value === null || value === undefined) return "未提供";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}
