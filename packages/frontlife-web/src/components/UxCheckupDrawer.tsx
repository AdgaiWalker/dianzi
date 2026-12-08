import { useState } from 'react';
import { Activity, Check, Copy, Download, RotateCw, X } from 'lucide-react';
import { frontlifeEpisodeLogger } from '@/services/uxGuard';

interface UxCheckupDrawerProps {
  open: boolean;
  onClose: () => void;
}

export default function UxCheckupDrawer({ open, onClose }: UxCheckupDrawerProps) {
  const [copied, setCopied] = useState<'report' | 'jsonl' | null>(null);
  const report = frontlifeEpisodeLogger.buildChineseCheckup();
  const jsonl = frontlifeEpisodeLogger.exportJsonl();

  const copyText = async (kind: 'report' | 'jsonl', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };

  return (
    <aside
      id="frontlife-checkup-drawer"
      hidden={!open}
      aria-label="交互体检与降级面板"
      className="mx-auto mt-4 max-w-content-max border-t border-border-light pt-4 text-left ux-hairline"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Activity size={15} className="text-sage" aria-hidden="true" />
          <span>交互体检单</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭体检面板"
          className="ux-btn-squish inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-bg-subtle hover:text-ink"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <p className="mt-2 text-sm text-ink-secondary">{report.headline}</p>
      <ul className="mt-2 space-y-1 text-xs leading-6 text-ink-muted">
        {report.lines.map((line) => (
          <li key={line} className="ux-tabular" data-tabular="true">
            {line}
          </li>
        ))}
      </ul>

      {report.suggestions.length > 0 && (
        <div className="mt-3 border-t border-border-light pt-2.5 text-xs leading-6 text-ink-secondary ux-hairline">
          {report.suggestions.map((item) => (
            <div key={item}>{item}</div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => copyText('report', report.text)}
          className="ux-btn-squish inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-bg-subtle px-3 text-xs font-medium text-ink-secondary hover:text-sage"
        >
          {copied === 'report' ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied === 'report' ? '已复制体检单' : '复制体检单'}
        </button>
        <button
          type="button"
          onClick={() => copyText('jsonl', jsonl || '{}')}
          className="ux-btn-squish inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-bg-subtle px-3 text-xs font-medium text-ink-secondary hover:text-sage"
        >
          {copied === 'jsonl' ? <Check size={13} aria-hidden="true" /> : <Download size={13} aria-hidden="true" />}
          {copied === 'jsonl' ? '已复制 JSONL' : '导出脱敏 JSONL'}
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="ux-btn-squish inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-medium text-white hover:bg-sage-dark"
        >
          <RotateCw size={13} aria-hidden="true" />
          平滑刷新
        </button>
      </div>
    </aside>
  );
}
