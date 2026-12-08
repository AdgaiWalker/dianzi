import { useCallback, useMemo, useRef, useState } from "react";
import { Ban, CheckCircle2 } from "lucide-react";
import { getErrorMessage, type AdminUserRecord, type IdentityUser, type PlatformRole } from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { Pagination } from "../components/Pagination";
import { useApiResource } from "../components/useApiResource";
import { shouldPreventImeEnter, useDirtyInput, useImeGuard } from "../lib/ux";
import { getAdminUsers, updateAdminUserRole, updateAdminUserStatus } from "../services/api";
import type { PageProps } from "../types";

const roles: Array<Exclude<PlatformRole, "visitor">> = ["user", "editor", "reviewer", "operator", "admin"];

type PendingUserMutation =
  | {
      kind: "role";
      user: AdminUserRecord;
      nextRole: Exclude<PlatformRole, "visitor">;
      dialog: ConfirmDialogRequest;
    }
  | {
      kind: "status";
      user: AdminUserRecord;
      nextDisabled: boolean;
      dialog: ConfirmDialogRequest;
    };

export function UsersPage({ site, token, currentUser }: PageProps & { currentUser: IdentityUser }) {
  const [message, setMessage] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pendingMutation, setPendingMutation] = useState<PendingUserMutation | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const filterRef = useRef<HTMLInputElement | null>(null);
  const imeGuard = useImeGuard();
  const pageSize = 20;

  const filterDirty = useDirtyInput(filterRef, {
    value: filterQuery,
    onChange: (nextVal) => {
      setFilterQuery(nextVal);
      setPage(1);
    },
    fallback: "",
  });

  const load = useCallback((signal?: AbortSignal) => getAdminUsers(site, token, signal), [site, token]);
  const resource = useApiResource(load);

  const items = useMemo(() => {
    const all = resource.data?.items ?? [];
    const q = filterQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.username.toLowerCase().includes(q) ||
        (item.name || "").toLowerCase().includes(q) ||
        (item.email || "").toLowerCase().includes(q),
    );
  }, [resource.data?.items, filterQuery]);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const requestRoleChange = (user: AdminUserRecord, nextRole: Exclude<PlatformRole, "visitor">) => {
    if (nextRole === user.role) return;
    setPendingMutation({
      kind: "role",
      user,
      nextRole,
      dialog: {
        title: "确认变更用户角色",
        impactScope: `将立即调整账号权限边界（${user.role} -> ${nextRole}），并写入审计日志。`,
        targetSummary: `用户 ${user.name || user.username}（${user.username} · ID ${user.id} · ${user.site}）`,
        confirmLabel: "确认变更",
        tone: nextRole === "admin" ? "danger" : "primary",
        actionName: "admin_user_role_change",
      },
    });
  };

  const requestStatusToggle = (user: AdminUserRecord) => {
    const nextDisabled = !user.disabled;
    setPendingMutation({
      kind: "status",
      user,
      nextDisabled,
      dialog: {
        title: nextDisabled ? "确认禁用用户账号" : "确认启用用户账号",
        impactScope: nextDisabled
          ? "禁用后该账号将立即失效现有登录会话，无法访问前台与后台接口。"
          : "启用后该账号将恢复对应工作区的正常登录与访问权限。",
        targetSummary: `用户 ${user.name || user.username}（${user.username} · ID ${user.id} · ${user.site}）`,
        confirmLabel: nextDisabled ? "确认禁用" : "确认启用",
        tone: nextDisabled ? "danger" : "primary",
        actionName: nextDisabled ? "admin_user_disable" : "admin_user_enable",
      },
    });
  };

  const executeMutation = async () => {
    if (!pendingMutation) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    setMessage(null);

    try {
      if (pendingMutation.kind === "role") {
        await updateAdminUserRole(
          site,
          token,
          pendingMutation.user.id,
          { role: pendingMutation.nextRole },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setMessage("用户角色已更新");
      } else {
        await updateAdminUserStatus(
          site,
          token,
          pendingMutation.user.id,
          { disabled: pendingMutation.nextDisabled },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setMessage(pendingMutation.nextDisabled ? "用户已禁用" : "用户已启用");
      }
      setPendingMutation(null);
      resource.refresh();
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessage(
        getErrorMessage(
          err,
          pendingMutation.kind === "role" ? "用户角色更新失败" : "用户状态更新失败",
        ),
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSubmitting(false);
      }
    }
  };

  return (
    <PageShell title="用户管理">
      {message && (
        <div role="status" className="notice-line">
          {message}
        </div>
      )}

      <div className="toolbar">
        <div className="w-full max-w-xs">
          <label htmlFor="admin-users-filter" className="visually-hidden">
            筛选用户名或邮箱
          </label>
          <input
            id="admin-users-filter"
            ref={filterRef}
            type="search"
            className="text-input mt-0 min-h-10"
            placeholder="筛选用户名、昵称或邮箱"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={filterQuery}
            onCompositionStart={imeGuard.onCompositionStart}
            onCompositionEnd={() => imeGuard.onCompositionEnd()}
            onKeyDown={(event) => {
              if (shouldPreventImeEnter(imeGuard, event)) event.preventDefault();
            }}
            onChange={(event) => {
              filterDirty.markDirty();
              setFilterQuery(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <DataState
        loading={resource.loading}
        error={resource.error}
        empty={items.length === 0}
        emptyText="暂无用户"
        onRetry={resource.refresh}
        onCancel={resource.cancel}
      >
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="用户列表">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">用户</th>
                <th scope="col">工作区</th>
                <th scope="col">状态</th>
                <th scope="col">角色</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((item) => {
                const pendingRole =
                  pendingMutation?.kind === "role" && pendingMutation.user.id === item.id
                    ? pendingMutation.nextRole
                    : item.role;
                return (
                  <tr key={item.id}>
                    <td>
                      <div className="font-medium text-ink">{item.name || item.username}</div>
                      <div className="text-xs text-neutral-500 ux-tabular" data-tabular="true">
                        {item.username} · {item.email || "无邮箱"} · ID {item.id}
                      </div>
                    </td>
                    <td className="text-sm text-neutral-600">{item.site}</td>
                    <td>
                      <span className={`text-xs font-semibold ${item.disabled ? "text-rust" : "text-teal"}`}>
                        {item.disabled ? "已禁用" : "正常"}
                      </span>
                    </td>
                    <td>
                      <select
                        className="select-input w-32"
                        aria-label={`变更 ${item.username} 的角色`}
                        value={pendingRole}
                        disabled={currentUser.role !== "admin"}
                        onChange={(event) =>
                          requestRoleChange(item, event.target.value as Exclude<PlatformRole, "visitor">)
                        }
                      >
                        {roles.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        className={`${item.disabled ? "ghost-button" : "danger-button"} ux-btn-squish`}
                        type="button"
                        disabled={currentUser.role !== "admin"}
                        onClick={() => requestStatusToggle(item)}
                      >
                        {item.disabled ? (
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Ban className="h-4 w-4" aria-hidden="true" />
                        )}
                        {item.disabled ? "启用" : "禁用"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={currentPage} total={items.length} pageSize={pageSize} onChange={setPage} />
      </DataState>

      <ConfirmDialog
        request={pendingMutation?.dialog ?? null}
        busy={submitting}
        onCancel={() => setPendingMutation(null)}
        onAbortInFlight={() => {
          abortRef.current?.abort();
          setSubmitting(false);
          setPendingMutation(null);
        }}
        onConfirm={() => void executeMutation()}
      />
    </PageShell>
  );
}
