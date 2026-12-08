import { useCallback, useMemo, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { Archive, FilePlus2 } from "lucide-react";
import { getErrorMessage, type AdminContentRecord } from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { Pagination } from "../components/Pagination";
import { useApiResource } from "../components/useApiResource";
import { getAdminContent, getCompassContent, updateCompassContentStatus } from "../services/api";
import type { PageProps } from "../types";

import { ContentEditor } from "./ContentEditor";

type ContentSource = "campus" | "compass";

interface ContentItem extends AdminContentRecord {
  _source: ContentSource;
}

interface PendingContentStatus {
  item: ContentItem;
  nextStatus: string;
  dialog: ConfirmDialogRequest;
}

export function ContentPage({ site, token }: PageProps) {
  const [filterType, setFilterType] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingContentStatus | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const pageSize = 20;

  const load = useCallback((signal?: AbortSignal) => getAdminContent(site, token, signal), [site, token]);
  const resource = useApiResource(load);
  const rawItems = resource.data?.items;

  const compassLoad = useCallback((signal?: AbortSignal) => getCompassContent(site, token, signal), [site, token]);
  const compassResource = useApiResource(compassLoad);
  const rawCompassItems = compassResource.data?.items;

  const allItems: ContentItem[] = useMemo(
    () => [
      ...(rawItems ?? []).map((item: AdminContentRecord) => ({ ...item, _source: "campus" as ContentSource })),
      ...(rawCompassItems ?? []).map((item: AdminContentRecord) => ({ ...item, _source: "compass" as ContentSource })),
    ],
    [rawItems, rawCompassItems],
  );

  const filtered = useMemo(() => {
    return allItems.filter((item) => {
      if (filterType !== "all" && item.type !== filterType) return false;
      if (filterStatus !== "all" && item.status !== filterStatus) return false;
      return true;
    });
  }, [allItems, filterType, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const requestArchive = (item: ContentItem) => {
    setPendingAction({
      item,
      nextStatus: "archived",
      dialog: {
        title: "确认归档全球站内容",
        impactScope: "归档后该内容将从前台展示列表下线并写入审计日志。",
        targetSummary: `${item.title}（ID ${item.id} · 当前状态 ${item.status}）`,
        confirmLabel: "确认归档",
        tone: "danger",
        actionName: "content_archive",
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
      await updateCompassContentStatus(
        site,
        token,
        pendingAction.item.id,
        pendingAction.nextStatus,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setMessage("内容状态已更新");
      setPendingAction(null);
      compassResource.refresh();
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessage(getErrorMessage(err, "内容状态更新失败"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSubmitting(false);
      }
    }
  };

  return (
    <PageShell
      title="内容管理"
      actions={
        <button
          id="admin-primary-action"
          className="primary-button ux-btn-squish"
          type="button"
          onClick={() => setShowCreate((value) => !value)}
        >
          <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          {showCreate ? "收起新建" : "新建内容"}
        </button>
      }
    >
      {message && (
        <div role="status" className="notice-line">
          {message}
        </div>
      )}

      <div className="toolbar">
        <select
          className="select-input"
          aria-label="按内容类型筛选"
          value={filterType}
          onChange={(e) => {
            setFilterType(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">全部类型</option>
          <option value="tool">工具</option>
          <option value="topic">专题</option>
          <option value="article">文章</option>
          <option value="news">资讯</option>
        </select>
        <select
          className="select-input"
          aria-label="按内容状态筛选"
          value={filterStatus}
          onChange={(e) => {
            setFilterStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">全部状态</option>
          <option value="published">已发布</option>
          <option value="draft">草稿</option>
          <option value="pending">待审核</option>
          <option value="rejected">已驳回</option>
          <option value="archived">已归档</option>
        </select>
      </div>

      {showCreate && (
        <ContentEditor
          mode="create"
          site={site}
          token={token}
          onSaved={() => {
            setShowCreate(false);
            compassResource.refresh();
          }}
        />
      )}

      <DataState
        loading={resource.loading || compassResource.loading}
        error={resource.error || compassResource.error}
        empty={filtered.length === 0}
        emptyText="暂无内容"
        onRetry={() => {
          resource.refresh();
          compassResource.refresh();
        }}
        onCancel={() => {
          resource.cancel();
          compassResource.cancel();
        }}
      >
        <div className="table-list">
          {paged.map((item) => (
            <div key={`${item._source}-${item.id}`} className="table-row">
              <NavLink to={`/content/${item.id}?source=${item._source}`} className="min-w-0 flex-1">
                <div className="font-medium text-ink">
                  <span className="mr-2 text-xs font-semibold text-teal">
                    {item._source === "campus" ? "校园" : "全球"}
                  </span>
                  {item.title}
                </div>
                <div className="mt-0.5 text-sm text-neutral-500 ux-tabular" data-tabular="true">
                  {item.type} · {item.status} · 作者 {item.authorId}
                </div>
              </NavLink>
              <div className="flex flex-wrap items-center gap-3">
                <span className="log-time ux-tabular text-xs text-neutral-500" data-tabular="true">
                  {new Date(item.createdAt).toLocaleString("zh-CN")}
                </span>
                {item._source === "compass" && item.status === "published" && (
                  <button
                    type="button"
                    className="danger-button ux-btn-squish"
                    onClick={() => requestArchive(item)}
                  >
                    <Archive className="h-4 w-4" aria-hidden="true" />
                    归档
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        {totalPages > 1 && <Pagination page={currentPage} total={filtered.length} pageSize={pageSize} onChange={setPage} />}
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
        onConfirm={() => void executeStatusChange()}
      />
    </PageShell>
  );
}
