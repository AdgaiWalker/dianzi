import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Download, FilePlus2, XCircle } from "lucide-react";
import {
  ALL_WORKSPACES_ID,
  DEFAULT_WORKSPACE_ID,
  getErrorMessage,
  type LegalDocumentRecord,
  type LegalDocumentType,
  type WorkspaceId,
} from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { Pagination } from "../components/Pagination";
import { useApiResource } from "../components/useApiResource";
import { shouldPreventImeEnter, useDirtyInput, useImeGuard } from "../lib/ux";
import type { DeletionRequest } from "../services/api";
import {
  createLegalDocument,
  exportUserDataForAdmin,
  getDeletionRequests,
  getLegalDocuments,
  processDeletionRequest,
  updateLegalDocumentStatus,
} from "../services/api";
import type { PageProps } from "../types";

type PendingComplianceAction =
  | {
      kind: "deletion";
      item: DeletionRequest;
      action: "approve" | "reject";
      dialog: ConfirmDialogRequest;
    }
  | {
      kind: "export";
      userId: string;
      dialog: ConfirmDialogRequest;
    }
  | {
      kind: "legal_create";
      payload: {
        site: WorkspaceId;
        type: LegalDocumentType;
        version: string;
        title: string;
        content: string;
      };
      onSuccess: () => void;
      dialog: ConfirmDialogRequest;
    }
  | {
      kind: "legal_status";
      document: LegalDocumentRecord;
      nextStatus: "published" | "archived";
      dialog: ConfirmDialogRequest;
    };

export function CompliancePage({ site, token, frameworkConfig }: PageProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | DeletionRequest["status"]>("all");
  const [exportUserId, setExportUserId] = useState("");
  const [exportUserIdError, setExportUserIdError] = useState<string | null>(null);
  const [exportPayload, setExportPayload] = useState<Record<string, unknown> | null>(null);
  const [exportDownloadUrl, setExportDownloadUrl] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pendingAction, setPendingAction] = useState<PendingComplianceAction | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const exportUserRef = useRef<HTMLInputElement | null>(null);
  const imeGuard = useImeGuard();
  const pageSize = 20;

  const exportUserDirty = useDirtyInput(exportUserRef, {
    value: exportUserId,
    onChange: (nextVal) => {
      setExportUserId(nextVal);
      if (nextVal.trim()) setExportUserIdError(null);
    },
    fallback: "",
  });

  const load = useCallback((signal?: AbortSignal) => getDeletionRequests(site, token, signal), [site, token]);
  const resource = useApiResource(load);
  const rawItems = resource.data?.items;

  const documentsLoad = useCallback((signal?: AbortSignal) => getLegalDocuments(site, token, signal), [site, token]);
  const documentsResource = useApiResource(documentsLoad);
  const documents = documentsResource.data?.items ?? [];

  const filtered = useMemo(() => {
    const all = rawItems ?? [];
    if (statusFilter === "all") return all;
    return all.filter((item) => item.status === statusFilter);
  }, [rawItems, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const requestDeletionProcess = (item: DeletionRequest, action: "approve" | "reject") => {
    const isApprove = action === "approve";
    setPendingAction({
      kind: "deletion",
      item,
      action,
      dialog: {
        title: isApprove ? "确认批准账号注销申请" : "确认驳回账号注销申请",
        impactScope: isApprove
          ? "批准后将标记该账号注销完成并触发不可逆数据处理流程，同时写入审计日志。"
          : "驳回后该注销申请将关闭并通知记录审计状态。",
        targetSummary: `申请 #${item.id} · 用户 ${item.userId} · 工作区 ${item.site}`,
        confirmLabel: isApprove ? "确认批准" : "确认驳回",
        tone: isApprove ? "danger" : "primary",
        actionName: isApprove ? "compliance_deletion_approve" : "compliance_deletion_reject",
      },
    });
  };

  const requestExport = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = (exportUserRef.current?.value ?? exportUserId).trim();
    if (!trimmed) {
      setExportUserIdError("请输入要导出的用户 ID");
      exportUserRef.current?.focus();
      return;
    }
    setExportUserIdError(null);
    setPendingAction({
      kind: "export",
      userId: trimmed,
      dialog: {
        title: "确认导出用户隐私数据",
        impactScope: "将拉取目标用户的个人合规数据包并写入管理员导出审计记录。",
        targetSummary: `目标用户 ID ${trimmed} · 工作区 ${site}`,
        confirmLabel: "确认导出",
        tone: "danger",
        actionName: "compliance_data_export",
      },
    });
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    setActionMessage(null);

    try {
      if (pendingAction.kind === "deletion") {
        await processDeletionRequest(
          site,
          token,
          pendingAction.item.id,
          pendingAction.action === "approve" ? "completed" : "rejected",
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setActionMessage(pendingAction.action === "approve" ? "注销申请已批准" : "注销申请已驳回");
        setPendingAction(null);
        resource.refresh();
      } else if (pendingAction.kind === "export") {
        setExportPayload(null);
        if (exportDownloadUrl) URL.revokeObjectURL(exportDownloadUrl);
        setExportDownloadUrl(null);
        const result = await exportUserDataForAdmin(site, token, pendingAction.userId, controller.signal);
        if (controller.signal.aborted) return;
        setExportPayload(result.payload);
        const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
        setExportDownloadUrl(URL.createObjectURL(blob));
        setActionMessage("数据导出已生成");
        setPendingAction(null);
      } else if (pendingAction.kind === "legal_create") {
        await createLegalDocument(
          site,
          token,
          { ...pendingAction.payload, status: "published" },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        pendingAction.onSuccess();
        setActionMessage("法律文档已发布");
        setPendingAction(null);
        documentsResource.refresh();
      } else if (pendingAction.kind === "legal_status") {
        await updateLegalDocumentStatus(
          site,
          token,
          pendingAction.document.id,
          pendingAction.nextStatus,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setActionMessage(pendingAction.nextStatus === "published" ? "法律文档已发布" : "法律文档已归档");
        setPendingAction(null);
        documentsResource.refresh();
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setActionMessage(getErrorMessage(err, "合规操作执行失败"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSubmitting(false);
      }
    }
  };

  return (
    <PageShell title="合规处理">
      {actionMessage && (
        <div role="status" className="notice-line">
          {actionMessage}
        </div>
      )}

      <div className="mb-8 grid gap-8 xl:grid-cols-2">
        <section className="detail-panel">
          <h2 className="mb-3 font-semibold text-ink">数据导出</h2>
          <form className="flex flex-wrap items-start gap-3" noValidate onSubmit={requestExport}>
            <div className="min-w-0 flex-1">
              <label htmlFor="admin-compliance-export-user" className="block text-sm font-medium text-neutral-700">
                用户 ID
              </label>
              <input
                id="admin-compliance-export-user"
                ref={exportUserRef}
                required
                className="text-input"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={exportUserId}
                aria-invalid={exportUserIdError ? "true" : "false"}
                aria-describedby={exportUserIdError ? "admin-compliance-export-error" : undefined}
                onCompositionStart={imeGuard.onCompositionStart}
                onCompositionEnd={() => imeGuard.onCompositionEnd()}
                onKeyDown={(event) => {
                  if (shouldPreventImeEnter(imeGuard, event)) event.preventDefault();
                }}
                onChange={(event) => {
                  exportUserDirty.markDirty();
                  setExportUserId(event.target.value);
                  if (event.target.value.trim()) setExportUserIdError(null);
                }}
              />
              {exportUserIdError && (
                <p id="admin-compliance-export-error" className="error-msg" role="alert">
                  {exportUserIdError}
                </p>
              )}
            </div>
            <button id="admin-primary-action" className="primary-button ux-btn-squish mt-6" type="submit">
              <Download className="h-4 w-4" aria-hidden="true" />
              导出
            </button>
          </form>

          {exportPayload && (
            <>
              {exportDownloadUrl && (
                <a
                  className="ghost-button ux-btn-squish mt-4 inline-flex"
                  href={exportDownloadUrl}
                  download={`user-${exportUserId || "export"}.json`}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  下载导出文件
                </a>
              )}
              <pre className="mt-4 max-h-72 overflow-auto rounded-lg bg-white p-3 text-xs text-neutral-700">
                {JSON.stringify(exportPayload, null, 2)}
              </pre>
            </>
          )}
        </section>

        <LegalDocumentsPanel
          site={site}
          defaultWorkspaceId={frameworkConfig?.workspaces[0]?.id ?? DEFAULT_WORKSPACE_ID}
          documents={documents}
          onRequestCreate={(payload, onSuccess) => {
            setPendingAction({
              kind: "legal_create",
              payload,
              onSuccess,
              dialog: {
                title: "确认发布法律文档版本",
                impactScope: "发布后该版本将立即作为对应工作区的生效合规条款对外展示。",
                targetSummary: `${payload.title}（${payload.type} · v${payload.version} · 工作区 ${payload.site}）`,
                confirmLabel: "确认发布",
                tone: "primary",
                actionName: "compliance_legal_publish",
              },
            });
          }}
          onRequestStatus={(document, nextStatus) => {
            const isArchive = nextStatus === "archived";
            setPendingAction({
              kind: "legal_status",
              document,
              nextStatus,
              dialog: {
                title: isArchive ? "确认归档法律文档" : "确认重新发布法律文档",
                impactScope: isArchive
                  ? "归档后该版本将从工作区生效协议中下线。"
                  : "发布后该版本将恢复为对外生效法律文档。",
                targetSummary: `${document.title}（${document.type} · ${document.version}）`,
                confirmLabel: isArchive ? "确认归档" : "确认发布",
                tone: isArchive ? "danger" : "primary",
                actionName: isArchive ? "compliance_legal_archive" : "compliance_legal_republish",
              },
            });
          }}
        />
      </div>

      <div className="toolbar">
        <select
          className="select-input"
          aria-label="按注销申请状态筛选"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as typeof statusFilter);
            setPage(1);
          }}
        >
          <option value="all">全部状态</option>
          <option value="pending">待处理</option>
          <option value="in_review">复核中</option>
          <option value="processing">处理中</option>
          <option value="completed">已完成</option>
          <option value="rejected">已驳回</option>
        </select>
      </div>

      <DataState
        loading={resource.loading}
        error={resource.error}
        empty={filtered.length === 0}
        emptyText="暂无注销申请"
        onRetry={resource.refresh}
        onCancel={resource.cancel}
      >
        <div className="table-list">
          {paged.map((item) => (
            <div className="table-row" key={item.id}>
              <div>
                <div className="font-medium text-ink ux-tabular" data-tabular="true">
                  用户 {item.userId}
                </div>
                <div className="mt-0.5 text-sm text-neutral-500">
                  {item.reason || "未填写原因"} · {item.site} ·{" "}
                  <span className={deletionStatusClass(item.status)}>{deletionStatusLabel(item.status)}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="log-time ux-tabular text-xs text-neutral-500" data-tabular="true">
                  {new Date(item.requestedAt).toLocaleString("zh-CN")}
                </span>
                {item.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      className="danger-button ux-btn-squish"
                      type="button"
                      onClick={() => requestDeletionProcess(item, "approve")}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      批准
                    </button>
                    <button
                      className="ghost-button ux-btn-squish"
                      type="button"
                      onClick={() => requestDeletionProcess(item, "reject")}
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      驳回
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        <Pagination page={currentPage} total={filtered.length} pageSize={pageSize} onChange={setPage} />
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
        onConfirm={() => void executePendingAction()}
      />
    </PageShell>
  );
}

function LegalDocumentsPanel({
  site,
  defaultWorkspaceId,
  documents,
  onRequestCreate,
  onRequestStatus,
}: {
  site: PageProps["site"];
  defaultWorkspaceId: WorkspaceId;
  documents: LegalDocumentRecord[];
  onRequestCreate: (
    payload: { site: WorkspaceId; type: LegalDocumentType; version: string; title: string; content: string },
    onSuccess: () => void,
  ) => void;
  onRequestStatus: (document: LegalDocumentRecord, nextStatus: "published" | "archived") => void;
}) {
  const [type, setType] = useState<LegalDocumentType>("terms");
  const [version, setVersion] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const targetSite: WorkspaceId = site === ALL_WORKSPACES_ID ? defaultWorkspaceId : site;
  const versionRef = useRef<HTMLInputElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const contentRef = useRef<HTMLTextAreaElement | null>(null);

  const versionDirty = useDirtyInput(versionRef, {
    value: version,
    onChange: (nextVal) => {
      setVersion(nextVal);
      if (nextVal.trim()) setFormError(null);
    },
    fallback: "",
  });

  const titleDirty = useDirtyInput(titleRef, {
    value: title,
    onChange: (nextVal) => {
      setTitle(nextVal);
      if (nextVal.trim()) setFormError(null);
    },
    fallback: "",
  });

  const contentDirty = useDirtyInput(contentRef, {
    value: content,
    onChange: (nextVal) => {
      setContent(nextVal);
      if (nextVal.trim()) setFormError(null);
    },
    fallback: "",
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const currentVersion = (versionRef.current?.value ?? version).trim();
    const currentTitle = (titleRef.current?.value ?? title).trim();
    const currentContent = (contentRef.current?.value ?? content).trim();

    if (!currentVersion) {
      setFormError("请输入法律文档版本号");
      versionRef.current?.focus();
      return;
    }
    if (!currentTitle) {
      setFormError("请输入法律文档标题");
      titleRef.current?.focus();
      return;
    }
    if (!currentContent) {
      setFormError("请输入法律文档正文");
      contentRef.current?.focus();
      return;
    }

    setFormError(null);
    onRequestCreate(
      { site: targetSite, type, version: currentVersion, title: currentTitle, content: currentContent },
      () => {
        setVersion("");
        setTitle("");
        setContent("");
        versionDirty.resetDirty();
        titleDirty.resetDirty();
        contentDirty.resetDirty();
      },
    );
  };

  return (
    <section className="detail-panel">
      <h2 className="mb-3 font-semibold text-ink">法律文档</h2>
      <form className="grid gap-3" noValidate onSubmit={handleSubmit}>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="field-label mb-0">
            类型
            <select
              className="select-input mt-1.5 w-full"
              value={type}
              onChange={(event) => setType(event.target.value as LegalDocumentType)}
            >
              <option value="terms">用户协议</option>
              <option value="privacy">隐私政策</option>
            </select>
          </label>
          <label className="field-label mb-0">
            版本
            <input
              ref={versionRef}
              required
              className="text-input"
              value={version}
              aria-invalid={formError && !version.trim() ? "true" : "false"}
              aria-describedby={formError ? "admin-legal-doc-error" : undefined}
              onChange={(event) => {
                versionDirty.markDirty();
                setVersion(event.target.value);
              }}
            />
          </label>
        </div>
        <label className="field-label mb-0">
          标题
          <input
            ref={titleRef}
            required
            className="text-input"
            value={title}
            aria-invalid={formError && !title.trim() ? "true" : "false"}
            aria-describedby={formError ? "admin-legal-doc-error" : undefined}
            onChange={(event) => {
              titleDirty.markDirty();
              setTitle(event.target.value);
            }}
          />
        </label>
        <label className="field-label mb-0">
          正文
          <textarea
            ref={contentRef}
            required
            className="json-editor mt-1.5 min-h-28 font-sans"
            value={content}
            aria-invalid={formError && !content.trim() ? "true" : "false"}
            aria-describedby={formError ? "admin-legal-doc-error" : undefined}
            onChange={(event) => {
              contentDirty.markDirty();
              setContent(event.target.value);
            }}
          />
        </label>
        {formError && (
          <p id="admin-legal-doc-error" className="error-msg" role="alert">
            {formError}
          </p>
        )}
        <button className="primary-button ux-btn-squish justify-self-start" type="submit">
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          发布版本
        </button>
      </form>

      <div className="table-list mt-5">
        {documents.length === 0 ? (
          <div className="px-2 py-3 text-sm text-neutral-500">暂无法律文档</div>
        ) : (
          documents.slice(0, 5).map((document) => (
            <div className="table-row" key={document.id}>
              <div>
                <div className="font-medium text-ink">{document.title}</div>
                <div className="text-sm text-neutral-500 ux-tabular" data-tabular="true">
                  {document.type} · {document.version} · {document.status}
                </div>
              </div>
              <button
                className={`${document.status === "archived" ? "ghost-button" : "danger-button"} ux-btn-squish`}
                type="button"
                onClick={() =>
                  onRequestStatus(document, document.status === "archived" ? "published" : "archived")
                }
              >
                {document.status === "archived" ? "发布" : "归档"}
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function deletionStatusLabel(status: DeletionRequest["status"]) {
  const labels: Record<DeletionRequest["status"], string> = {
    pending: "待处理",
    in_review: "复核中",
    processing: "处理中",
    completed: "已完成",
    rejected: "已驳回",
  };
  return labels[status];
}

function deletionStatusClass(status: DeletionRequest["status"]) {
  if (status === "completed") return "font-semibold text-teal";
  if (status === "rejected") return "font-semibold text-rust";
  return "font-semibold text-neutral-700";
}
