import { useEffect, useId, useRef } from "react";
import { AlertTriangle, X } from "lucide-react";
import { adminEpisodeLogger } from "../lib/ux";

export interface ConfirmDialogRequest {
  title: string;
  impactScope: string;
  targetSummary?: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  actionName: string;
}

interface ConfirmDialogProps {
  request: ConfirmDialogRequest | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onAbortInFlight?: () => void;
}

export function ConfirmDialog({
  request,
  busy = false,
  onConfirm,
  onCancel,
  onAbortInFlight,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const openedAtRef = useRef<number>(0);
  const requestRef = useRef<ConfirmDialogRequest | null>(request);
  const onCancelRef = useRef(onCancel);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    requestRef.current = request;
  }, [request]);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (request) {
      openedAtRef.current = Date.now();
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
      }
      cancelBtnRef.current?.focus();
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close("");
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [request]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (event: Event) => {
      event.preventDefault();
      const active = requestRef.current;
      if (active) {
        adminEpisodeLogger.record({
          action: active.actionName,
          tier: "L3",
          outcome: "cancelled",
          durationMs: Math.max(0, Date.now() - openedAtRef.current),
          meta: { via: "escape" },
        });
      }
      if (typeof dialog.close === "function") {
        dialog.close("cancel");
      } else {
        dialog.removeAttribute("open");
      }
      dialog.returnValue = "";
      onCancelRef.current();
    };

    const handleClose = () => {
      const ret = dialog.returnValue;
      dialog.returnValue = "";
      if (ret === "cancel" || ret === "") {
        if (requestRef.current) {
          onCancelRef.current();
        }
      }
    };

    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("close", handleClose);
    return () => {
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("close", handleClose);
    };
  }, []);

  const handleCancelClick = () => {
    const dialog = dialogRef.current;
    if (request) {
      adminEpisodeLogger.record({
        action: request.actionName,
        tier: "L3",
        outcome: "cancelled",
        durationMs: Math.max(0, Date.now() - openedAtRef.current),
        meta: { via: "cancel_button" },
      });
    }
    if (busy && onAbortInFlight) {
      onAbortInFlight();
    }
    if (dialog && dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close("cancel");
      } else {
        dialog.removeAttribute("open");
      }
      dialog.returnValue = "";
    }
    onCancel();
  };

  const handleConfirmClick = () => {
    if (busy) return;
    if (request) {
      adminEpisodeLogger.record({
        action: request.actionName,
        tier: "L3",
        outcome: "completed",
        durationMs: Math.max(0, Date.now() - openedAtRef.current),
        meta: { via: "confirm_button" },
      });
    }
    onConfirm();
  };

  const isDanger = (request?.tone ?? "danger") === "danger";

  return (
    <dialog
      ref={dialogRef}
      className="admin-dialog ux-popover"
      aria-labelledby={titleId}
      aria-describedby={descId}
      data-ux-confirm-dialog="true"
    >
      {request && (
        <div className="flex flex-col">
          <div className="flex items-start justify-between gap-3 px-5 pt-5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className={`mt-0.5 h-5 w-5 shrink-0 ${isDanger ? "text-rust" : "text-teal"}`}
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  L3 高危操作确认
                </p>
                <h1 id={titleId} className="mt-1 text-base font-semibold text-ink">
                  {request.title}
                </h1>
              </div>
            </div>
            <button
              type="button"
              className="quiet-button ux-btn-squish"
              aria-label="关闭确认对话框"
              onClick={handleCancelClick}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div id={descId} className="space-y-3 px-5 py-4 text-sm text-neutral-700">
            <p className="leading-6">{request.impactScope}</p>
            {request.targetSummary && (
              <div className="border-l-2 border-neutral-300 bg-paper px-3 py-2 text-xs text-neutral-600 ux-tabular" data-tabular="true">
                {request.targetSummary}
              </div>
            )}
          </div>

          <form
            method="dialog"
            className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-paper/60 px-5 py-3"
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <button
              ref={cancelBtnRef}
              type="button"
              value="cancel"
              autoFocus
              className="quiet-button ux-btn-squish"
              onClick={handleCancelClick}
            >
              {busy && onAbortInFlight ? "中止并返回" : (request.cancelLabel ?? "取消")}
            </button>
            <button
              type="button"
              value="confirm"
              className={`${isDanger ? "danger-solid-button" : "primary-button"} ux-btn-squish`}
              aria-busy={busy}
              onClick={handleConfirmClick}
            >
              {busy ? "执行中" : request.confirmLabel}
            </button>
          </form>
        </div>
      )}
    </dialog>
  );
}
