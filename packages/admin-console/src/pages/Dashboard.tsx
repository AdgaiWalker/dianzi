import { useCallback, useMemo } from "react";
import { NavLink } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { AdminSummary } from "@dianzi/shared";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { useApiResource } from "../components/useApiResource";
import { getAdminSummary } from "../services/api";
import type { PageProps } from "../types";

export function Dashboard({ site, token }: PageProps) {
  const load = useCallback((signal?: AbortSignal) => getAdminSummary(site, token, signal), [site, token]);
  const resource = useApiResource(load);

  return (
    <PageShell
      title="总览"
      actions={
        <NavLink id="admin-primary-action" to="/review" className="primary-button ux-btn-squish">
          处理审核队列
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </NavLink>
      }
    >
      <DataState
        loading={resource.loading}
        error={resource.error}
        empty={!resource.data}
        emptyText="暂无后台总览数据"
        onRetry={resource.refresh}
        onCancel={resource.cancel}
      >
        {resource.data && <SummaryGrid summary={resource.data} />}
      </DataState>
    </PageShell>
  );
}

function SummaryGrid({ summary }: { summary: AdminSummary }) {
  const metrics = useMemo(
    () => [
      { label: "待审任务", value: summary.reviewPendingCount },
      { label: "审计日志", value: summary.auditLogCount },
      { label: "用户数量", value: summary.userCount },
      { label: "内容数量", value: summary.contentCount },
    ],
    [summary],
  );

  return (
    <div className="metric-strip">
      {metrics.map((item) => (
        <div className="metric-cell" key={item.label}>
          <div className="text-xs font-medium text-neutral-500">{item.label}</div>
          <div
            className="metric-val ux-tabular mt-2 text-3xl font-semibold text-ink"
            data-tabular="true"
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}
