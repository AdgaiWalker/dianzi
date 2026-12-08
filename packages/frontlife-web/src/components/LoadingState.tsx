import type { CSSProperties, ReactNode } from 'react';
import { AlertTriangle, Inbox, LoaderCircle } from 'lucide-react';

export function LoadingState({ label = '加载中...' }: { label?: string }) {
  const step = (index: number): CSSProperties => ({ '--ux-skel-i': index }) as CSSProperties;

  return (
    <div className="border-y border-border-light py-6 ux-hairline" role="status" aria-live="polite">
      <div className="flex items-center gap-2.5 text-sm text-ink-muted">
        <LoaderCircle size={16} className="animate-spin text-sage" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div className="mt-4 space-y-3" aria-hidden="true">
        <div className="ux-skeleton h-4 w-3/5" data-motion="wave" style={step(0)} />
        <div className="ux-skeleton h-4 w-4/5" data-motion="wave" style={step(1)} />
        <div className="ux-skeleton h-4 w-2/5" data-motion="wave" style={step(2)} />
      </div>
    </div>
  );
}

export function ErrorState({
  title = '加载失败',
  message = '加载失败，请稍后重试。',
  onRetry,
  retryLabel = '重试',
  onBack,
  backLabel = '返回',
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  onBack?: () => void;
  backLabel?: string;
}) {
  return (
    <div className="rounded-xl bg-rose-light p-5 text-rose-custom" role="status" aria-live="polite">
      <div className="flex items-start gap-3">
        <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <div className="break-words font-display text-[18px] font-bold">{title}</div>
          <p className="mt-1.5 break-words text-sm leading-6">{message}</p>
        </div>
      </div>
      {(onRetry || onBack) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="ux-btn-squish inline-flex min-h-10 items-center justify-center rounded-lg bg-rose-custom px-4 py-2 text-sm font-semibold text-white"
            >
              {retryLabel}
            </button>
          )}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="ux-btn-squish inline-flex min-h-10 items-center justify-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-rose-custom"
            >
              {backLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function EmptyState({
  title = '暂无内容',
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="border-y border-border-light py-8 text-center ux-hairline">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-bg-subtle text-ink-muted" aria-hidden="true">
        <Inbox size={18} />
      </div>
      <div className="mt-3 font-display text-[17px] font-bold text-ink">{title}</div>
      {description && <p className="mx-auto mt-1.5 max-w-[440px] text-sm leading-6 text-ink-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
