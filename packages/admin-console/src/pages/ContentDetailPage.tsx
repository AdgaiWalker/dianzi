import { useCallback, useRef, useState } from "react";
import { NavLink, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Play, XCircle } from "lucide-react";
import { getErrorMessage, type AdminEntryDetail } from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { useApiResource } from "../components/useApiResource";
import type { PageProps } from "../types";
import {
  getAdminEntryDetail,
  getDirectoryContentDetail,
  submitDirectoryContent,
  updateDirectoryContentStatus,
} from "../services/api";

import { ContentEditor } from "./ContentEditor";

type ContentSource = "entry" | "directory";

interface PendingStatusAction {
  nextStatus: string;
  dialog: ConfirmDialogRequest;
}

function formatPayloadValue(value: unknown) {
  if (value === null || value === undefined) return "未提供";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function ContentDetailPage({ site, token, frameworkConfig }: PageProps) {
  const { id = "" } = useParams();
  const [searchParams] = useSearchParams();
  const source = searchParams.get("source") as ContentSource | null;
  const [message, setMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingStatusAction | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const entryLabel = frameworkConfig?.labels.entryLabel ?? "条目";
  const directoryLabel = frameworkConfig?.labels.directoryLabel ?? "目录";
  const spaceLabel = frameworkConfig?.labels.spaceLabel ?? "空间";

  const directoryLoad = useCallback(
    async (signal?: AbortSignal) => {
      if (source === "directory") {
        return getDirectoryContentDetail(site, token, id, signal);
      }
      return null;
    },
    [site, token, id, source],
  );
  const directoryResource = useApiResource(directoryLoad);

  const entryLoad = useCallback(
    async (signal?: AbortSignal) => {
      if (source === "entry") {
        return getAdminEntryDetail(site, token, id, signal);
      }
      return null;
    },
    [site, token, id, source],
  );
  const entryResource = useApiResource(entryLoad);

  const isDirectory = source === "directory";
  const isEntry = source === "entry";
  const directoryDetail = directoryResource.data;
  const entryDetail: AdminEntryDetail | null | undefined = entryResource.data;
  const directoryRecord = directoryDetail?.record;

  const requestStatusChange = (newStatus: string) => {
    const title = directoryRecord?.title ?? `内容 #${id}`;
    const isDestructive = newStatus === "rejected" || newStatus === "archived";
    const labels: Record<string, { title: string; scope: string; confirm: string }> = {
      published: {
        title: "确认发布内容",
        scope: "发布后该内容将立即对外可见并写入审计日志。",
        confirm: "确认发布",
      },
      rejected: {
        title: "确认驳回内容",
        scope: "驳回后内容将退回不可发布状态，需重新编辑审核。",
        confirm: "确认驳回",
      },
      archived: {
        title: "确认归档内容",
        scope: "归档后内容将从前台下线并保留历史版本。",
        confirm: "确认归档",
      },
    };
    const meta = labels[newStatus] ?? {
      title: "确认变更内容状态",
      scope: `内容状态将变更为 ${newStatus}。`,
      confirm: "确认变更",
    };

    setPendingAction({
      nextStatus: newStatus,
      dialog: {
        title: meta.title,
        impactScope: meta.scope,
        targetSummary: `${title}（ID ${id}）`,
        confirmLabel: meta.confirm,
        tone: isDestructive ? "danger" : "primary",
        actionName: `content_status_${newStatus}`,
      },
    });
  };

  const executeStatusChange = async () => {
    if (!pendingAction) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    setMessage(null);
    try {
      await updateDirectoryContentStatus(site, token, id, pendingAction.nextStatus, controller.signal);
      if (controller.signal.aborted) return;
      setMessage("内容状态已更新");
      setPendingAction(null);
      directoryResource.refresh();
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessage(getErrorMessage(err, "状态更新失败"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSubmitting(false);
      }
    }
  };

  const submitForReview = async () => {
    setMessage(null);
    try {
      await submitDirectoryContent(site, token, id);
      setMessage("内容已提交审核");
      directoryResource.refresh();
    } catch (err) {
      setMessage(getErrorMessage(err, "提交审核失败"));
    }
  };

  const metaEntries = directoryRecord?.metadata ? Object.entries(directoryRecord.metadata) : [];

  return (
    <PageShell
      title="内容详情"
      actions={
        <NavLink to="/content" className="quiet-button ux-btn-squish">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          返回列表
        </NavLink>
      }
    >
      {!isDirectory && !isEntry && (
        <section className="detail-panel">
          <p className="text-sm text-neutral-500">内容详情暂不支持查看。</p>
        </section>
      )}

      {isDirectory && (
        <DataState
          loading={directoryResource.loading}
          error={directoryResource.error}
          empty={!directoryDetail}
          emptyText="内容不存在"
          onRetry={directoryResource.refresh}
          onCancel={directoryResource.cancel}
        >
          {directoryDetail && directoryRecord && (
            <section className="detail-panel">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-lg font-semibold text-ink">{directoryRecord.title}</h2>
                <span className="status-text">{directoryRecord.status}</span>
              </div>
              <dl className="detail-grid mt-4">
                <div>
                  <dt>来源</dt>
                  <dd>{directoryLabel}内容</dd>
                </div>
                <div>
                  <dt>类型</dt>
                  <dd>{directoryRecord.contentType}</dd>
                </div>
                <div>
                  <dt>Slug</dt>
                  <dd>{directoryRecord.slug}</dd>
                </div>
                <div>
                  <dt>分类</dt>
                  <dd>{directoryRecord.category || "无"}</dd>
                </div>
                <div>
                  <dt>作者</dt>
                  <dd className="ux-tabular" data-tabular="true">
                    {directoryRecord.ownerId || "未知"}
                  </dd>
                </div>
                <div>
                  <dt>创建时间</dt>
                  <dd className="log-time ux-tabular" data-tabular="true">
                    {directoryRecord.createdAt ? new Date(directoryRecord.createdAt).toLocaleString("zh-CN") : "未知"}
                  </dd>
                </div>
                <div>
                  <dt>更新时间</dt>
                  <dd className="log-time ux-tabular" data-tabular="true">
                    {directoryRecord.updatedAt ? new Date(directoryRecord.updatedAt).toLocaleString("zh-CN") : "未知"}
                  </dd>
                </div>
              </dl>

              {directoryRecord.summary && (
                <div className="mt-5">
                  <h3 className="mb-1 text-sm font-semibold text-neutral-700">摘要</h3>
                  <p className="text-sm text-neutral-600">{directoryRecord.summary}</p>
                </div>
              )}

              {directoryRecord.body && (
                <div className="mt-5">
                  <h3 className="mb-1 text-sm font-semibold text-neutral-700">正文</h3>
                  <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-sm text-neutral-600">
                    {directoryRecord.body}
                  </div>
                </div>
              )}

              {directoryRecord.status !== "published" && (
                <div className="mt-5">
                  <ContentEditor
                    mode="edit"
                    site={site}
                    token={token}
                    frameworkConfig={frameworkConfig}
                    record={directoryRecord}
                    onSaved={directoryResource.refresh}
                  />
                </div>
              )}

              {metaEntries.length > 0 && (
                <div className="section-divider mt-5">
                  <h3 className="mb-2 text-sm font-semibold text-neutral-700">元数据</h3>
                  <dl className="grid gap-2 text-sm md:grid-cols-2">
                    {metaEntries.map(([key, value]) => (
                      <div key={key}>
                        <dt className="text-neutral-500">{key}</dt>
                        <dd className="mt-0.5 break-words font-medium">{formatPayloadValue(value)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {directoryDetail.versions.length > 0 && (
                <div className="section-divider mt-5">
                  <h3 className="mb-2 text-sm font-semibold text-neutral-700">版本历史</h3>
                  <div className="table-list">
                    {directoryDetail.versions.map((v) => (
                      <div className="table-row" key={v.id}>
                        <div>
                          <div className="font-medium ux-tabular" data-tabular="true">
                            版本 {v.version}
                          </div>
                          <div className="text-sm text-neutral-500 ux-tabular" data-tabular="true">
                            编辑者 {v.editorId ?? "系统"} · ID {v.id}
                          </div>
                        </div>
                        <span className="log-time ux-tabular text-xs text-neutral-500" data-tabular="true">
                          {new Date(v.createdAt).toLocaleString("zh-CN")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="action-row mt-6">
                {directoryRecord.status === "draft" && (
                  <button
                    className="ghost-button ux-btn-squish"
                    type="button"
                    onClick={() => void submitForReview()}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    提交审核
                  </button>
                )}
                {(directoryRecord.status === "pending" || directoryRecord.status === "draft") && (
                  <button
                    id="admin-primary-action"
                    className="primary-button ux-btn-squish"
                    type="button"
                    onClick={() => requestStatusChange("published")}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    发布
                  </button>
                )}
                {directoryRecord.status === "pending" && (
                  <button
                    className="danger-button ux-btn-squish"
                    type="button"
                    onClick={() => requestStatusChange("rejected")}
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    驳回
                  </button>
                )}
                {directoryRecord.status === "published" && (
                  <button
                    className="danger-button ux-btn-squish"
                    type="button"
                    onClick={() => requestStatusChange("archived")}
                  >
                    归档
                  </button>
                )}
                {directoryRecord.status === "rejected" && (
                  <button
                    id="admin-primary-action"
                    className="primary-button ux-btn-squish"
                    type="button"
                    onClick={() => requestStatusChange("published")}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    重新发布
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
      )}

      {isEntry && (
        <DataState
          loading={entryResource.loading}
          error={entryResource.error}
          empty={!entryDetail}
          emptyText="内容不存在"
          onRetry={entryResource.refresh}
          onCancel={entryResource.cancel}
        >
          {entryDetail && (
            <section className="detail-panel">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-lg font-semibold text-ink">{entryDetail.title}</h2>
                <span className="status-text">{entryDetail.status}</span>
              </div>
              <dl className="detail-grid mt-4">
                <div>
                  <dt>来源</dt>
                  <dd>知识{entryLabel}</dd>
                </div>
                <div>
                  <dt>所属{spaceLabel}</dt>
                  <dd>
                    {entryDetail.spaceTitle} ({entryDetail.spaceSlug})
                  </dd>
                </div>
                <div>
                  <dt>作者</dt>
                  <dd className="ux-tabular" data-tabular="true">
                    {entryDetail.authorId}
                  </dd>
                </div>
                <div>
                  <dt>帮助数 / 变化反馈</dt>
                  <dd className="metric-val ux-tabular" data-tabular="true">
                    {entryDetail.helpfulCount} / {entryDetail.changedCount}
                  </dd>
                </div>
                <div>
                  <dt>状态</dt>
                  <dd>{entryDetail.status}</dd>
                </div>
                <div>
                  <dt>创建时间</dt>
                  <dd className="log-time ux-tabular" data-tabular="true">
                    {new Date(entryDetail.createdAt).toLocaleString("zh-CN")}
                  </dd>
                </div>
                <div>
                  <dt>更新时间</dt>
                  <dd className="log-time ux-tabular" data-tabular="true">
                    {new Date(entryDetail.updatedAt).toLocaleString("zh-CN")}
                  </dd>
                </div>
              </dl>

              <div className="mt-5">
                <h3 className="mb-1 text-sm font-semibold text-neutral-700">正文</h3>
                <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-sm text-neutral-600">
                  {entryDetail.content}
                </div>
              </div>
            </section>
          )}
        </DataState>
      )}

      <ConfirmDialog
        request={pendingAction?.dialog ?? null}
        busy={submitting}
        onCancel={() => setPendingAction(null)}
        onAbortInFlight={() => {
          abortRef.current?.abort();
          setSubmitting(false);
          setPendingAction(null);
        }}
        onConfirm={() => void executeStatusChange()}
      />
    </PageShell>
  );
}
