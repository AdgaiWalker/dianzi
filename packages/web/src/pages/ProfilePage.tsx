import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Bell,
  Bookmark,
  Download,
  FileText,
  LoaderCircle,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { createImeEnterGuard, type AccountDeletionRequestRecord } from '@dianzi/shared';
import LightDismissDialog from '@/components/LightDismissDialog';
import { ErrorState, LoadingState } from '@/components/LoadingState';
import { webEpisodeLogger } from '@/services/uxGuard';
import { useFrameworkConfig } from '@/store/useFrameworkStore';
import { useUserStore } from '@/store/useUserStore';
import { useProfileActions } from './profile/useProfileActions';
import { useProfileData } from './profile/useProfileData';

export default function ProfilePage() {
  const navigate = useNavigate();
  const config = useFrameworkConfig();
  const token = useUserStore((state) => state.token);
  const permissions = useUserStore((state) => state.permissions);
  const {
    profile,
    notifications,
    verificationStatus,
    setVerificationStatus,
    loading,
    error,
    reload,
  } = useProfileData(token);
  const {
    notificationError,
    exportResult,
    exportLoading,
    exportError,
    deletionReason,
    setDeletionReason,
    deletionRequest,
    deletionLoading,
    deletionError,
    verifyDialogOpen,
    setVerifyDialogOpen,
    verifyValues,
    setVerifyField,
    verifySubmitting,
    verifyError,
    setVerifyError,
    exportData,
    requestDeletion,
    submitVerificationApplication,
    markNotificationAsRead,
    closeVerifyDialog,
  } = useProfileActions(setVerificationStatus);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [invalidVerifyKey, setInvalidVerifyKey] = useState<string | null>(null);
  const verifyFieldRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const verifyImeGuardRef = useRef(createImeEnterGuard());

  const spaceLabel = config.labels.spaceLabel;
  const entryLabel = config.labels.entryLabel;
  const memberLabel = config.labels.memberLabel;
  const verificationFields = config.verificationFields;

  const handleCloseVerifyDialog = () => {
    setInvalidVerifyKey(null);
    closeVerifyDialog();
  };

  const handleVerifySubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (verifySubmitting) return;
    for (const field of verificationFields) {
      const value = (verifyValues[field.key] ?? '').trim();
      if (field.required && !value) {
        setInvalidVerifyKey(field.key);
        setVerifyError(`请填写${field.label}。`);
        verifyFieldRefs.current[field.key]?.focus();
        return;
      }
    }
    setInvalidVerifyKey(null);
    await submitVerificationApplication(verificationFields);
  };

  const handleVerifyKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      (event.key === 'Enter' || event.keyCode === 13) &&
      verifyImeGuardRef.current.shouldBlockEnter(event)
    ) {
      event.preventDefault();
    }
  };

  const handleCancelDeleteDialog = () => {
    setDeleteDialogOpen(false);
    webEpisodeLogger.record({
      action: 'web_account_deletion',
      tier: 'L3',
      outcome: 'cancelled',
      durationMs: 0,
      triggers: ['l3_confirm_cancelled'],
    });
  };

  const handleConfirmDelete = async () => {
    if (deletionLoading) return;
    const startedAt = Date.now();
    await requestDeletion();
    setDeleteDialogOpen(false);
    webEpisodeLogger.record({
      action: 'web_account_deletion',
      tier: 'L3',
      outcome: 'completed',
      durationMs: Date.now() - startedAt,
    });
  };

  if (!token) {
    return (
      <div className="mx-auto max-w-[640px] px-4 py-12">
        <div className="stage-shell py-6 text-center">
          <h1 className="font-display text-[24px] font-bold text-ink">
            登录后查看我的{config.brand.shortName}
          </h1>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="ux-btn-squish mt-5 inline-flex min-h-10 items-center rounded-lg bg-sage px-5 text-sm font-semibold text-white hover:bg-sage-dark"
          >
            去登录
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[640px] px-4 py-6">
        <LoadingState label="正在加载个人页..." />
      </div>
    );
  }
  if (error || !profile) {
    return (
      <div className="mx-auto max-w-[640px] px-4 py-6">
        <ErrorState title="个人页加载失败" message={error} onRetry={reload} />
      </div>
    );
  }

  const unreadCount = notifications.filter((item) => !item.isRead).length;
  const visibleNotifications = notifications.slice(0, 12);
  const nextAbility = getNextAbility(
    permissions.canWrite,
    permissions.canCreateSpace,
    entryLabel,
    spaceLabel,
  );

  return (
    <div className="mx-auto max-w-[640px] px-4 py-6">
      <div className="mb-4 flex items-center justify-between border-b border-border-light pb-3 ux-hairline md:hidden">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Bell size={16} className="text-sage" aria-hidden="true" />
          通知
        </span>
        <span className="ux-tabular text-xs text-ink-muted" data-tabular="true">
          {unreadCount} 条未读
        </span>
      </div>

      <section className="stage-shell border-b border-border-light pb-6 text-center ux-hairline">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-sage text-2xl font-bold text-white">
          {profile.user.name[0]}
        </div>
        <h1 className="font-display text-[24px] font-bold text-ink">{profile.user.name}</h1>
        <div className="mt-1 flex items-center justify-center gap-2">
          <p className="text-sm text-ink-muted">{profile.user.organization}</p>
          {verificationStatus === 'verified' && (
            <span className="flex items-center gap-1 rounded-full bg-sage-light px-2 py-0.5 text-xs font-medium text-sage">
              <Award size={12} aria-hidden="true" />
              已核验
            </span>
          )}
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3 border-t border-border-light pt-5 ux-hairline">
          <Stat value={profile.stats.helpedCount} label="帮助了" />
          <Stat value={profile.stats.entryCount} label={`维护${entryLabel}`} />
          <Stat value={profile.stats.favoriteCount} label="收藏" />
        </div>
      </section>

      <Section title={`我的${spaceLabel}`} icon={<FileText size={17} aria-hidden="true" />}>
        {profile.spaces.length === 0 ? (
          <Empty text={`暂无维护${spaceLabel}`} />
        ) : (
          profile.spaces.map((space) => (
            <Row
              key={space.id}
              title={space.title}
              sub={`${space.entryCount} 篇${entryLabel}`}
              tabularSub
            />
          ))
        )}
      </Section>

      <Section title="下一步能力" icon={<Settings size={17} aria-hidden="true" />}>
        <Row title={nextAbility.title} sub={nextAbility.description} />
      </Section>

      <Section title="通知" icon={<Bell size={17} aria-hidden="true" />}>
        {notifications.length === 0 ? (
          <Empty text="暂无通知" />
        ) : (
          <>
            {notifications.length > visibleNotifications.length && (
              <div
                className="ux-tabular border-b border-border-light py-2 text-xs text-ink-muted ux-hairline"
                data-tabular="true"
              >
                共 {notifications.length} 条，显示最近 {visibleNotifications.length} 条
              </div>
            )}
            {visibleNotifications.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={async () => {
                  if (!item.isRead) {
                    await markNotificationAsRead(item.id);
                  }
                }}
                className="ux-paint-transition block w-full border-b border-border-light py-3.5 text-left ux-hairline last:border-b-0 hover:bg-bg-subtle/60"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-ink">{item.title}</div>
                    <div className="mt-0.5 text-xs leading-5 text-ink-muted">{item.content}</div>
                  </div>
                  {!item.isRead && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-sage" />}
                </div>
              </button>
            ))}
            {notificationError && <div className="py-3 text-sm text-rose-custom">{notificationError}</div>}
          </>
        )}
      </Section>

      <Section title="我的内容" icon={<FileText size={17} aria-hidden="true" />}>
        {profile.contents.length === 0 ? (
          <Empty text="暂无个人内容" />
        ) : (
          profile.contents
            .slice(0, 4)
            .map((item) => (
              <Row
                key={item.id}
                title={'title' in item ? item.title : item.content}
                sub={'helpfulCount' in item ? `${item.helpfulCount} 人确认` : ''}
                tabularSub
              />
            ))
        )}
      </Section>

      <Section title="我的收藏" icon={<Bookmark size={17} aria-hidden="true" />}>
        {profile.favorites.length === 0 ? (
          <Empty text="暂无收藏" />
        ) : (
          profile.favorites.map((item) => (
            <Row
              key={item.id}
              title={item.title}
              sub={item.targetType === 'entry' ? entryLabel : spaceLabel}
            />
          ))
        )}
      </Section>

      <Section title="设置" icon={<Settings size={17} aria-hidden="true" />}>
        <Row title="账号设置" sub="基础资料与登录状态" />
        {profile.canCreateSpace && (
          <Row title={`创建${spaceLabel}`} sub={`你已解锁创建${spaceLabel}能力`} />
        )}
        {config.features.verificationEnabled && verificationStatus === 'none' && (
          <ActionRow
            icon={<Award size={16} aria-hidden="true" />}
            title={`${memberLabel}核验`}
            sub="核验通过后可获得可信标识与更多协作权限"
            actionLabel="申请核验"
            onAction={() => setVerifyDialogOpen(true)}
          />
        )}
        {config.features.verificationEnabled && verificationStatus === 'pending' && (
          <Row title={`${memberLabel}核验`} sub="审核中，请耐心等待" />
        )}
        {config.features.verificationEnabled && verificationStatus === 'rejected' && (
          <ActionRow
            icon={<Award size={16} aria-hidden="true" />}
            title={`${memberLabel}核验`}
            sub="核验未通过，可补充信息重新申请"
            actionLabel="重新申请"
            onAction={() => setVerifyDialogOpen(true)}
          />
        )}
      </Section>

      <Section title="账号与数据" icon={<ShieldCheck size={17} aria-hidden="true" />}>
        <ActionRow
          icon={<Download size={16} aria-hidden="true" />}
          title="数据导出"
          sub={
            exportResult
              ? `已生成 ${formatDateTime(exportResult.exportedAt)}`
              : '导出账号、同意记录和内容互动数据'
          }
          actionLabel={exportLoading ? '导出中...' : '导出数据'}
          busy={exportLoading}
          onAction={exportData}
        />
        {exportError && <InlineError text={exportError} />}
        {exportResult && (
          <div className="border-b border-border-light py-3.5 ux-hairline">
            <div className="mb-2 text-xs font-semibold text-ink-muted">导出内容</div>
            <pre className="max-h-48 overflow-auto rounded-lg bg-bg-subtle p-3 text-xs leading-5 text-ink-secondary">
              {JSON.stringify(exportResult.payload, null, 2)}
            </pre>
          </div>
        )}

        <div className="py-3.5">
          <div className="flex items-start gap-2">
            <Trash2 size={16} className="mt-0.5 text-rose-custom" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-ink">注销账号</div>
              <div className="mt-0.5 text-xs leading-5 text-ink-muted">
                申请提交后由后台处理，处理完成后当前登录状态会失效。
              </div>
            </div>
          </div>
          <textarea
            value={deletionReason}
            onChange={(event) => setDeletionReason(event.target.value)}
            rows={3}
            className="mt-3 w-full resize-none rounded-lg bg-bg-subtle px-3 py-2 text-sm outline-none"
            placeholder="注销原因（可选）"
          />
          <button
            type="button"
            aria-busy={deletionLoading}
            onClick={() => {
              if (!deletionLoading) setDeleteDialogOpen(true);
            }}
            className="ux-btn-squish mt-3 inline-flex min-h-10 items-center rounded-lg bg-rose-custom px-4 text-sm font-semibold text-white"
          >
            {deletionLoading ? '提交中...' : '提交注销申请'}
          </button>
          {deletionError && (
            <div role="status" className="mt-3 text-sm text-rose-custom">
              {deletionError}
            </div>
          )}
          {deletionRequest && (
            <div role="status" className="mt-3 rounded-lg bg-sage-light px-3 py-2 text-sm text-sage">
              注销申请已提交，当前状态：
              {toDeletionStatusText(deletionRequest.status)}
            </div>
          )}
        </div>
      </Section>

      <LightDismissDialog
        open={deleteDialogOpen}
        onClose={handleCancelDeleteDialog}
        ariaLabelledBy="account-deletion-confirm-title"
      >
        <div className="ux-popover mx-auto w-full max-w-[420px] bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle size={18} className="text-rose-custom" aria-hidden="true" />
              <h3 id="account-deletion-confirm-title" className="text-lg font-semibold text-ink">
                确认提交注销申请
              </h3>
            </div>
            <button
              type="button"
              onClick={handleCancelDeleteDialog}
              aria-label="关闭注销确认窗口"
              className="ux-btn-squish inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-faint hover:bg-bg-subtle hover:text-ink"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="text-sm leading-6 text-ink-secondary">
            此操作属于高危不可逆请求（L3）。提交后进入后台处理，注销完成后你的账号、登录状态与关联个人数据将无法恢复；按 Esc 或点击取消将无损返回并保留当前填写内容。
          </p>
          {deletionReason.trim() && (
            <div className="mt-3 rounded-lg bg-bg-subtle px-3 py-2 text-xs leading-5 text-ink-muted">
              注销原因：{deletionReason.trim()}
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={handleCancelDeleteDialog}
              className="ux-btn-squish inline-flex min-h-10 items-center rounded-lg bg-bg-subtle px-4 text-sm font-medium text-ink-secondary hover:text-ink"
            >
              取消
            </button>
            <button
              type="button"
              aria-busy={deletionLoading}
              onClick={handleConfirmDelete}
              className="ux-btn-squish inline-flex min-h-10 items-center justify-center rounded-lg bg-rose-custom px-4 text-sm font-semibold text-white"
            >
              {deletionLoading && <LoaderCircle size={15} className="mr-1.5 animate-spin" aria-hidden="true" />}
              确认注销
            </button>
          </div>
        </div>
      </LightDismissDialog>

      <LightDismissDialog
        open={verifyDialogOpen}
        onClose={handleCloseVerifyDialog}
        ariaLabelledBy="member-verification-title"
      >
        <form
          id="web-verification-form"
          noValidate
          onSubmit={handleVerifySubmit}
          className="ux-popover mx-auto w-full max-w-[420px] bg-white p-5"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award size={20} className="text-sage" aria-hidden="true" />
              <h3 id="member-verification-title" className="text-lg font-semibold text-ink">
                申请{memberLabel}核验
              </h3>
            </div>
            <button
              type="button"
              onClick={handleCloseVerifyDialog}
              aria-label="关闭核验窗口"
              className="ux-btn-squish inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-faint hover:bg-bg-subtle hover:text-ink"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="mb-4 text-sm text-ink-muted">
            核验通过后，你将获得已核验标识并可解锁更多工作区协作权限。
          </p>
          <div className="space-y-3">
            {verificationFields.map((field) => {
              const inputId = `verify-field-${field.key}`;
              const isInvalid = invalidVerifyKey === field.key;
              return (
                <div key={field.key}>
                  <label
                    htmlFor={inputId}
                    className="mb-1.5 block text-sm font-medium text-ink-secondary"
                  >
                    {field.label}
                  </label>
                  <input
                    ref={(node) => {
                      verifyFieldRefs.current[field.key] = node;
                    }}
                    id={inputId}
                    name={field.key}
                    required={field.required}
                    value={verifyValues[field.key] ?? ''}
                    onChange={(event) => {
                      setVerifyField(field.key, event.target.value);
                      if (isInvalid && event.target.value.trim()) {
                        setInvalidVerifyKey(null);
                        setVerifyError('');
                      }
                    }}
                    onCompositionStart={() => verifyImeGuardRef.current.onCompositionStart()}
                    onCompositionEnd={() => verifyImeGuardRef.current.onCompositionEnd()}
                    onKeyDown={handleVerifyKeyDown}
                    aria-invalid={isInvalid ? 'true' : 'false'}
                    aria-describedby={isInvalid ? 'verification-form-error' : undefined}
                    placeholder={field.placeholder}
                    className="h-10 w-full rounded-lg bg-bg-subtle px-3 text-sm outline-none"
                  />
                </div>
              );
            })}
          </div>
          {verifyError && (
            <div
              id="verification-form-error"
              role="status"
              className="missing-guidance mt-3 text-sm text-rose-custom"
            >
              {verifyError}
            </div>
          )}
          <div className="mt-5 flex gap-2">
            <button
              type="submit"
              aria-busy={verifySubmitting}
              className="ux-btn-squish inline-flex min-h-10 flex-1 items-center justify-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
            >
              {verifySubmitting && <LoaderCircle size={15} className="mr-1.5 animate-spin" aria-hidden="true" />}
              提交申请
            </button>
            <button
              type="button"
              onClick={handleCloseVerifyDialog}
              className="ux-btn-squish inline-flex min-h-10 items-center rounded-lg bg-bg-subtle px-4 text-sm font-medium text-ink-secondary hover:text-ink"
            >
              取消
            </button>
          </div>
        </form>
      </LightDismissDialog>
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <div className="ux-tabular font-display text-[22px] font-bold text-ink" data-tabular="true">
        {value}
      </div>
      <div className="text-xs text-ink-muted">{label}</div>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-6 border-b border-border-light pb-4 ux-hairline last:border-b-0">
      <div className="mb-2 flex items-center gap-2 font-display text-[16px] font-bold text-ink">
        <span className="text-sage">{icon}</span>
        {title}
      </div>
      <div>{children}</div>
    </section>
  );
}

function Row({ title, sub, tabularSub = false }: { title: string; sub?: string; tabularSub?: boolean }) {
  return (
    <div className="border-b border-border-light py-3 ux-hairline last:border-b-0">
      <div className="text-sm font-medium text-ink">{title}</div>
      {sub && (
        <div
          className={tabularSub ? 'ux-tabular mt-0.5 text-xs text-ink-muted' : 'mt-0.5 text-xs text-ink-muted'}
          data-tabular={tabularSub ? 'true' : undefined}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

function ActionRow({
  icon,
  title,
  sub,
  actionLabel,
  busy,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string;
  actionLabel: string;
  busy?: boolean;
  onAction: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border-light py-3.5 ux-hairline">
      <div className="flex min-w-0 items-start gap-2">
        <span className="mt-0.5 text-sage">{icon}</span>
        <div className="min-w-0">
          <div className="text-sm font-medium text-ink">{title}</div>
          {sub && <div className="mt-0.5 text-xs leading-5 text-ink-muted">{sub}</div>}
        </div>
      </div>
      <button
        type="button"
        aria-busy={busy}
        onClick={() => {
          if (!busy) onAction();
        }}
        className="ux-btn-squish inline-flex min-h-9 shrink-0 items-center rounded-lg bg-bg-subtle px-3 text-sm font-semibold text-ink-secondary hover:text-sage"
      >
        {actionLabel}
      </button>
    </div>
  );
}

function InlineError({ text }: { text: string }) {
  return (
    <div role="status" className="border-b border-border-light py-3 text-sm text-rose-custom ux-hairline">
      {text}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="py-4 text-sm text-ink-muted">{text}</div>;
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function toDeletionStatusText(status: AccountDeletionRequestRecord['status']) {
  const map: Record<AccountDeletionRequestRecord['status'], string> = {
    pending: '待处理',
    in_review: '审核中',
    processing: '处理中',
    completed: '已完成',
    rejected: '已驳回',
  };

  return map[status];
}

function getNextAbility(
  canWrite: boolean,
  canCreateSpace: boolean,
  entryLabel: string,
  spaceLabel: string,
) {
  if (!canWrite) {
    return {
      title: '继续参与讨论与回应',
      description: `持续贡献高质量讨论与有效解答后，可解锁${entryLabel}维护能力。`,
    };
  }

  if (!canCreateSpace) {
    return {
      title: `继续沉淀${entryLabel}`,
      description: `持续维护高质量${entryLabel}后，可解锁创建${spaceLabel}能力。`,
    };
  }

  return {
    title: `维护${spaceLabel}与${entryLabel}体系`,
    description: `你已具备创建${spaceLabel}权限，下一步是将高频问题整理为稳定${entryLabel}。`,
  };
}
