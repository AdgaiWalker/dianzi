import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Copy, Download, RefreshCw, Trash2, X } from "lucide-react";
import { adminEpisodeLogger, buildAdminDiagnosticPrompt, triggerBackgroundSync } from "../lib/ux";

interface CheckupDrawerProps {
  open: boolean;
  site: string;
  route: string;
  lastError?: string | null;
  onClose: () => void;
}

export function CheckupDrawer({ open, site, route, lastError, onClose }: CheckupDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const [refreshTick, setRefreshTick] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
      }
      closeBtnRef.current?.focus();
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close("");
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onCloseRef.current();
    };

    dialog.addEventListener("close", handleClose);
    return () => {
      dialog.removeEventListener("close", handleClose);
    };
  }, []);

  const report = useMemo(() => {
    void open;
    void refreshTick;
    return adminEpisodeLogger.buildChineseCheckup();
  }, [open, refreshTick]);

  const diagnosticPrompt = useMemo(() => {
    void open;
    void refreshTick;
    return buildAdminDiagnosticPrompt({ site, route, lastError });
  }, [open, refreshTick, site, route, lastError]);

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(report.text);
      setStatusMessage("中文体检单已复制");
    } catch (err) {
      console.error("复制体检单失败:", err);
      setStatusMessage("剪贴板不可用，请手动复制");
    }
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticPrompt);
      setStatusMessage("脱敏排障指令已复制");
    } catch (err) {
      console.error("复制排障指令失败:", err);
      setStatusMessage("剪贴板不可用，请手动复制");
    }
  };

  const exportJsonl = () => {
    const content = adminEpisodeLogger.exportJsonl();
    const blob = new Blob([content], { type: "application/x-ndjson;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `admin-ux-episodes-${site}.jsonl`;
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage("已导出脱敏 JSONL 日志");
  };

  const handleSmoothRefresh = () => {
    triggerBackgroundSync({ source: "checkup_drawer" });
    setRefreshTick((tick) => tick + 1);
    setStatusMessage("已触发平滑刷新（手改脏输入已锁定）");
  };

  const handleClear = () => {
    adminEpisodeLogger.clear();
    setRefreshTick((tick) => tick + 1);
    setStatusMessage("本地回合日志已清空");
  };

  return (
    <dialog
      id="admin-checkup-drawer"
      ref={dialogRef}
      className="admin-dialog admin-dialog--wide ux-popover"
      aria-labelledby={titleId}
    >
      <div className="flex flex-col overflow-y-auto">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h1 id={titleId} className="text-base font-semibold text-ink">
            后台体验体检与脱敏日志
          </h1>
          <button
            ref={closeBtnRef}
            type="button"
            className="quiet-button ux-btn-squish"
            aria-label="关闭体检抽屉"
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4 text-sm">
          <div>
            <div className="font-medium text-ink">{report.headline}</div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="border-t border-line pt-2">
                <div className="text-xs text-neutral-500">脱敏回合</div>
                <div className="mt-1 text-lg font-semibold text-ink ux-tabular" data-tabular="true">
                  {report.totalEpisodes}
                </div>
              </div>
              <div className="border-t border-line pt-2">
                <div className="text-xs text-neutral-500">闭环达标率</div>
                <div className="mt-1 text-lg font-semibold text-teal ux-tabular" data-tabular="true">
                  {Math.round(report.successRate * 100)}%
                </div>
              </div>
              <div className="border-t border-line pt-2">
                <div className="text-xs text-neutral-500">风险确认</div>
                <div className="mt-1 text-lg font-semibold text-ink ux-tabular" data-tabular="true">
                  {report.highRiskCount}
                </div>
              </div>
              <div className="border-t border-line pt-2">
                <div className="text-xs text-neutral-500">取消或摩擦</div>
                <div className="mt-1 text-lg font-semibold text-ink ux-tabular" data-tabular="true">
                  {report.abandonedCount + report.frictionCount}
                </div>
              </div>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-neutral-600">
              {report.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {report.suggestions.length > 0 && (
              <div className="mt-3 border-l-2 border-teal bg-teal/5 px-3 py-2 text-xs text-neutral-700">
                {report.suggestions.map((item) => (
                  <p key={item}>{item}</p>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-line pt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-neutral-700">脱敏 AI 排障指令（L4 零明文护栏）</span>
              <button type="button" className="quiet-button ux-btn-squish" onClick={() => void copyPrompt()}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                复制指令
              </button>
            </div>
            <pre
              id="admin-ai-prompt"
              data-ai-prompt="true"
              className="max-h-40 overflow-auto rounded-lg bg-paper p-3 text-xs leading-5 text-neutral-700 whitespace-pre-wrap"
            >
              {diagnosticPrompt}
            </pre>
          </div>

          {statusMessage && (
            <div role="status" className="text-xs font-medium text-teal">
              {statusMessage}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper/60 px-5 py-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="quiet-button ux-btn-squish" onClick={() => void copyReport()}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              复制体检单
            </button>
            <button type="button" className="quiet-button ux-btn-squish" onClick={exportJsonl}>
              <Download className="h-4 w-4" aria-hidden="true" />
              导出 JSONL
            </button>
            <button type="button" className="quiet-button ux-btn-squish" onClick={handleSmoothRefresh}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              平滑刷新
            </button>
            <button type="button" className="quiet-button ux-btn-squish" onClick={handleClear}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              清空记录
            </button>
          </div>
          <button type="button" className="primary-button ux-btn-squish" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </dialog>
  );
}
