import { useCallback, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { getErrorMessage, type PaymentOrderRecord, type QuotaRecord } from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { useApiResource } from "../components/useApiResource";
import type { PageProps } from "../types";
import { confirmPaymentOrder, getBillingOverview } from "../services/api";

interface PendingOrderConfirm {
  order: PaymentOrderRecord;
  dialog: ConfirmDialogRequest;
}

export function BillingPage({ site, token }: PageProps) {
  const load = useCallback((signal?: AbortSignal) => getBillingOverview(site, token, signal), [site, token]);
  const resource = useApiResource(load);
  const quotas = resource.data?.quotas ?? [];
  const orders = resource.data?.orders ?? [];
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingOrderConfirm | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const requestConfirmOrder = (order: PaymentOrderRecord) => {
    setPendingConfirm({
      order,
      dialog: {
        title: "确认手动支付订单入账",
        impactScope: "确认后将立即向目标用户发放 AI 额度并标记订单已入账，操作不可撤销。",
        targetSummary: `订单 #${order.id} · 用户 ${order.userId} · 金额 ${(order.amountCents / 100).toFixed(2)} ${order.currency} · 额度 ${order.credits} 点`,
        confirmLabel: "确认入账",
        tone: "danger",
        actionName: "billing_confirm_order",
      },
    });
  };

  const executeConfirmOrder = async () => {
    if (!pendingConfirm) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const orderId = pendingConfirm.order.id;
    setProcessingOrderId(orderId);
    setActionError(null);
    setActionNotice(null);
    try {
      await confirmPaymentOrder(site, token, orderId, controller.signal);
      if (controller.signal.aborted) return;
      setPendingConfirm(null);
      setActionNotice(`订单 ${orderId} 已确认入账`);
      resource.refresh();
    } catch (err) {
      if (controller.signal.aborted) return;
      setActionError(getErrorMessage(err, "订单确认失败，请稍后重试"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setProcessingOrderId(null);
      }
    }
  };

  return (
    <PageShell title="支付管理">
      <DataState
        loading={resource.loading}
        error={resource.error}
        empty={!resource.data}
        emptyText="暂无额度与订单数据"
        onRetry={resource.refresh}
        onCancel={resource.cancel}
      >
        {actionNotice && (
          <div role="status" className="notice-line">
            {actionNotice}
          </div>
        )}
        {actionError && (
          <div role="alert" className="error-line">
            {actionError}
          </div>
        )}
        <div className="grid gap-8 xl:grid-cols-2">
          <section className="detail-panel">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-ink">AI 额度</h2>
              <span className="ux-tabular text-xs text-neutral-500" data-tabular="true">
                {quotas.length} 条
              </span>
            </div>
            {quotas.length === 0 ? (
              <div className="text-sm text-neutral-500">暂无额度记录</div>
            ) : (
              <div className="table-list">
                {quotas.map((quota) => (
                  <QuotaRow key={quota.id} quota={quota} />
                ))}
              </div>
            )}
          </section>

          <section className="detail-panel">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-ink">手动支付订单</h2>
              <span className="ux-tabular text-xs text-neutral-500" data-tabular="true">
                {orders.length} 条
              </span>
            </div>
            {orders.length === 0 ? (
              <div className="text-sm text-neutral-500">暂无订单</div>
            ) : (
              <div className="table-list">
                {orders.map((order) => (
                  <PaymentOrderRow
                    key={order.id}
                    order={order}
                    confirming={processingOrderId === order.id}
                    onConfirm={() => requestConfirmOrder(order)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </DataState>

      <ConfirmDialog
        request={pendingConfirm?.dialog ?? null}
        busy={processingOrderId !== null}
        onCancel={() => setPendingConfirm(null)}
        onAbortInFlight={() => {
          abortRef.current?.abort();
          setProcessingOrderId(null);
          setPendingConfirm(null);
        }}
        onConfirm={() => void executeConfirmOrder()}
      />
    </PageShell>
  );
}

function QuotaRow({ quota }: { quota: QuotaRecord }) {
  return (
    <div className="table-row">
      <div>
        <div className="font-medium text-ink ux-tabular" data-tabular="true">
          用户 {quota.userId}
        </div>
        <div className="log-time ux-tabular mt-0.5 text-xs text-neutral-500" data-tabular="true">
          {quota.site} · 更新于 {new Date(quota.updatedAt).toLocaleString("zh-CN")}
        </div>
      </div>
      <span className="metric-val ux-tabular text-sm font-semibold text-teal" data-tabular="true">
        {quota.aiCreditsRemaining} 点
      </span>
    </div>
  );
}

function PaymentOrderRow({
  order,
  confirming,
  onConfirm,
}: {
  order: PaymentOrderRecord;
  confirming: boolean;
  onConfirm: () => void;
}) {
  return (
    <div className="table-row">
      <div>
        <div className="font-medium text-ink ux-tabular" data-tabular="true">
          订单 {order.id} · {order.status}
        </div>
        <div className="mt-0.5 text-xs text-neutral-500 ux-tabular" data-tabular="true">
          用户 {order.userId} · {order.site} · {order.provider} · {order.credits} 点
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="metric-val ux-tabular text-sm text-neutral-600" data-tabular="true">
          {(order.amountCents / 100).toFixed(2)} {order.currency}
        </span>
        {order.status === "pending" && (
          <button
            className="primary-button ux-btn-squish"
            type="button"
            aria-busy={confirming}
            onClick={onConfirm}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {confirming ? "确认中" : "确认支付"}
          </button>
        )}
      </div>
    </div>
  );
}
