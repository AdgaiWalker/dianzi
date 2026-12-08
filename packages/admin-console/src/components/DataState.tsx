import { AlertTriangle, Inbox, RefreshCw, X } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

interface DataStateProps {
  loading: boolean;
  error: string | null;
  empty: boolean;
  emptyText: string;
  onRetry: () => void;
  onCancel?: () => void;
  children: ReactNode;
}

export function DataState({
  loading,
  error,
  empty,
  emptyText,
  onRetry,
  onCancel,
  children,
}: DataStateProps) {
  if (loading) {
    return (
      <div className="section-divider space-y-3" aria-busy="true" aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-neutral-500">正在同步数据</span>
          {onCancel && (
            <button type="button" className="quiet-button ux-btn-squish" onClick={onCancel}>
              <X className="h-4 w-4" aria-hidden="true" />
              取消加载
            </button>
          )}
        </div>
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="ux-skeleton h-12 w-full"
            data-motion="wave"
            style={{ "--ux-skel-i": index } as CSSProperties}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="section-divider flex flex-wrap items-center justify-between gap-4 py-6" role="status">
        <div className="flex items-start gap-2.5 text-sm text-rust">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <div className="font-medium">{error}</div>
            <div className="mt-1 text-xs text-neutral-600">本地状态与已编辑内容保持安全，可直接重试。</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="primary-button ux-btn-squish" type="button" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            重试
          </button>
          <button
            className="ghost-button ux-btn-squish"
            type="button"
            onClick={() => window.location.reload()}
          >
            刷新页面
          </button>
        </div>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="state-block">
        <Inbox className="h-5 w-5 text-teal" aria-hidden="true" />
        <span>{emptyText}</span>
      </div>
    );
  }

  return <>{children}</>;
}
