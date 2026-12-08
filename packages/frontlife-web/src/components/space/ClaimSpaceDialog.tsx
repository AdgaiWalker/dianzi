import { useRef, useState } from 'react';
import { HandMetal, X } from 'lucide-react';
import { createImeEnterGuard, getErrorMessage } from '@dianzi/shared';
import LightDismissDialog from '@/components/LightDismissDialog';
import { spacesApi } from '@/services/api';

interface ClaimSpaceDialogProps {
  spaceId: string;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

export default function ClaimSpaceDialog({ spaceId, onClose, onSuccess }: ClaimSpaceDialogProps) {
  const [claimReason, setClaimReason] = useState('');
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimError, setClaimError] = useState('');
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const imeGuardRef = useRef(createImeEnterGuard());

  const submitClaim = async (event: React.FormEvent) => {
    event.preventDefault();
    if (claimSubmitting) return;
    if (!claimReason.trim()) {
      setClaimError('请说明认领理由。');
      reasonRef.current?.focus();
      return;
    }
    setClaimError('');
    setClaimSubmitting(true);
    try {
      await spacesApi.claimSpace(spaceId, claimReason.trim());
      setClaimReason('');
      onClose();
      onSuccess('认领申请已提交，请等待审核。');
    } catch (err) {
      setClaimError(getErrorMessage(err, '认领申请提交失败，请稍后重试。'));
    } finally {
      setClaimSubmitting(false);
    }
  };

  return (
    <LightDismissDialog open onClose={onClose} ariaLabelledBy="claim-space-title">
      <form noValidate onSubmit={submitClaim} className="ux-popover mx-auto w-full max-w-[420px] bg-white p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HandMetal size={18} className="text-sage" aria-hidden="true" />
            <h3 id="claim-space-title" className="text-lg font-semibold text-ink">
              申请认领空间
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭认领窗口"
            className="ux-btn-squish inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-bg-subtle hover:text-ink"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <p className="mb-3 text-sm text-ink-muted">
          该空间较久未更新，请说明你的认领理由与维护计划。
        </p>
        <label htmlFor="claim-space-reason" className="ux-visually-hidden">
          认领理由
        </label>
        <textarea
          ref={reasonRef}
          id="claim-space-reason"
          required
          value={claimReason}
          onChange={(e) => {
            setClaimReason(e.target.value);
            if (e.target.value.trim()) setClaimError('');
          }}
          onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
          onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
          aria-invalid={claimError ? 'true' : 'false'}
          aria-describedby={claimError ? 'claim-space-error' : undefined}
          placeholder="说明你的认领理由，比如你是该领域的负责人、有定期更新的计划等..."
          className="h-28 w-full resize-none rounded-xl bg-bg-subtle px-3 py-2 text-sm outline-none"
        />
        {claimError && (
          <div id="claim-space-error" role="status" className="missing-guidance mt-2 text-sm text-rose-custom">
            {claimError}
          </div>
        )}
        <div className="mt-4 flex gap-2">
          <button
            type="submit"
            aria-busy={claimSubmitting}
            className="ux-btn-squish inline-flex min-h-10 flex-1 items-center justify-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
          >
            {claimSubmitting ? '提交中...' : '提交申请'}
          </button>
          <button
            type="button"
            onClick={() => {
              setClaimReason('');
              setClaimError('');
              onClose();
            }}
            className="ux-btn-squish inline-flex min-h-10 items-center justify-center rounded-lg bg-bg-subtle px-4 text-sm font-medium text-ink-secondary hover:text-ink"
          >
            取消
          </button>
        </div>
      </form>
    </LightDismissDialog>
  );
}
