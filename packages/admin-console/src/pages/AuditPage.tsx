import { useCallback, useMemo, useState } from "react";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { Pagination } from "../components/Pagination";
import { useApiResource } from "../components/useApiResource";
import type { PageProps } from "../types";
import { getAuditLogs } from "../services/api";

export function AuditPage({ site, token }: PageProps) {
  const [filterAction, setFilterAction] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const load = useCallback((signal?: AbortSignal) => getAuditLogs(site, token, signal), [site, token]);
  const resource = useApiResource(load);
  const rawItems = resource.data?.items;

  const actionTypes = useMemo(() => [...new Set((rawItems ?? []).map((item) => item.action))], [rawItems]);

  const filtered = useMemo(() => {
    const all = rawItems ?? [];
    if (filterAction === "all") return all;
    return all.filter((item) => item.action === filterAction);
  }, [rawItems, filterAction]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <PageShell title="审计日志">
      <div className="toolbar">
        <select
          className="select-input"
          aria-label="按审计操作筛选"
          value={filterAction}
          onChange={(e) => {
            setFilterAction(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">全部操作</option>
          {actionTypes.map((action) => (
            <option key={action} value={action}>
              {action}
            </option>
          ))}
        </select>
      </div>
      <DataState
        loading={resource.loading}
        error={resource.error}
        empty={filtered.length === 0}
        emptyText="暂无审计日志"
        onRetry={resource.refresh}
        onCancel={resource.cancel}
      >
        <div className="table-list">
          {paged.map((item) => {
            const expanded = expandedId === item.id;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  className="table-row w-full cursor-pointer text-left"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? null : item.id)}
                >
                  <div>
                    <div className="font-medium text-ink">{item.action}</div>
                    <div className="mt-0.5 text-sm text-neutral-500 ux-tabular" data-tabular="true">
                      {item.targetType}/{item.targetId}
                      {item.actorId && <span className="ml-2">操作者 {item.actorId}</span>}
                    </div>
                  </div>
                  <span className="log-time ux-tabular text-xs text-neutral-500" data-tabular="true">
                    {new Date(item.createdAt).toLocaleString("zh-CN")}
                  </span>
                </button>
                {expanded && (
                  <div className="border-b border-line bg-white/70 px-4 py-3 text-sm">
                    {!item.before && !item.after && <div className="text-neutral-500">无变更记录</div>}
                    {item.before && (
                      <div className="mb-2">
                        <div className="mb-1 text-xs font-medium text-neutral-700">变更前</div>
                        <pre className="overflow-x-auto rounded-lg bg-paper p-3 text-xs text-neutral-600">
                          {JSON.stringify(item.before, null, 2)}
                        </pre>
                      </div>
                    )}
                    {item.after && (
                      <div>
                        <div className="mb-1 text-xs font-medium text-neutral-700">变更后</div>
                        <pre className="overflow-x-auto rounded-lg bg-paper p-3 text-xs text-neutral-600">
                          {JSON.stringify(item.after, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <Pagination page={currentPage} total={filtered.length} pageSize={pageSize} onChange={setPage} />
      </DataState>
    </PageShell>
  );
}
