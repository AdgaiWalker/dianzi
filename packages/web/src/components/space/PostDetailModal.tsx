import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { createImeEnterGuard, getErrorMessage } from '@dianzi/shared';
import { isSolvablePostTag } from '@/constants/post';
import LightDismissDialog from '@/components/LightDismissDialog';
import type { PostRecord } from '@/services/api';
import { postsApi } from '@/services/api';
import { useFrameworkConfig } from '@/store/useFrameworkStore';

interface PostDetailModalProps {
  post: PostRecord;
  userId: string | null;
  token: string | null;
  onClose: () => void;
  onPostUpdate: (post: PostRecord) => void;
}

export default function PostDetailModal({
  post,
  userId: _userId,
  token,
  onClose,
  onPostUpdate,
}: PostDetailModalProps) {
  const navigate = useNavigate();
  const config = useFrameworkConfig();
  const [replyContent, setReplyContent] = useState('');
  const [replyError, setReplyError] = useState('');
  const replyInputRef = useRef<HTMLInputElement>(null);
  const imeGuardRef = useRef(createImeEnterGuard());

  const submitReply = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!token) return navigate('/login');
    if (!replyContent.trim()) {
      setReplyError('请输入回复内容。');
      replyInputRef.current?.focus();
      return;
    }
    setReplyError('');
    try {
      const result = await postsApi.replyToPost(post.id, replyContent.trim());
      const updatedPost: PostRecord = {
        ...post,
        replies: [result.reply, ...(post.replies ?? [])],
        replyCount: post.replyCount + 1,
      };
      onPostUpdate(updatedPost);
      setReplyContent('');
    } catch (err) {
      setReplyError(getErrorMessage(err, '回复失败，请稍后重试'));
    }
  };

  const solvePost = async () => {
    if (!token) return navigate('/login');
    try {
      const result = await postsApi.markPostSolved(post.id);
      onPostUpdate({ ...post, solved: result.post.solved ?? true });
    } catch {
      // 静默失败，用户可重试
    }
  };

  return (
    <LightDismissDialog open onClose={onClose} ariaLabel="帖子详情与回复">
      <div className="ux-popover max-h-[82vh] w-full overflow-y-auto bg-white p-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-xs text-ink-muted">{post.author.name}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭帖子详情"
            className="ux-btn-squish inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-bg-subtle hover:text-ink"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <p className="break-words text-[17px] font-medium leading-8 text-ink">{post.content}</p>
        <div className="mt-5 border-t border-border-light pt-4 ux-hairline">
          {token && post.tags.some((t) => isSolvablePostTag(t, config.postTags)) && !post.solved && (
            <button
              type="button"
              onClick={solvePost}
              className="ux-btn-squish mb-3 inline-flex min-h-9 items-center rounded-lg bg-sage-light px-3 text-xs font-medium text-sage"
            >
              标记已解决
            </button>
          )}
          <div className="mb-3 text-sm font-semibold text-ink-secondary">回复</div>
          <div className="space-y-2.5">
            {(post.replies ?? []).map((reply) => (
              <div key={reply.id} className="rounded-xl bg-bg-subtle p-3">
                <div className="text-xs text-ink-muted">{reply.author.name}</div>
                <div className="mt-1 break-words text-sm leading-6 text-ink">{reply.content}</div>
                <div className="ux-tabular mt-1 text-xs text-ink-faint" data-tabular="true">
                  {reply.starCount} 星标
                </div>
              </div>
            ))}
          </div>
          {replyError && (
            <div id="post-reply-error" role="status" className="missing-guidance mt-3 text-sm text-rose-custom">
              {replyError}
            </div>
          )}
          {token ? (
            <form noValidate onSubmit={submitReply} className="mt-4">
              <div
                className="ux-single-stroke ux-focus-shell flex flex-col gap-2 bg-bg-subtle p-2 sm:flex-row sm:items-center"
                data-ux-single-stroke="true"
              >
                <input
                  ref={replyInputRef}
                  required
                  value={replyContent}
                  onChange={(e) => {
                    setReplyContent(e.target.value);
                    if (e.target.value.trim()) setReplyError('');
                  }}
                  onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
                  onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && imeGuardRef.current.shouldBlockEnter(event)) {
                      event.preventDefault();
                    }
                  }}
                  aria-label="回复内容"
                  aria-invalid={replyError ? 'true' : 'false'}
                  aria-describedby={replyError ? 'post-reply-error' : undefined}
                  placeholder="写回复..."
                  className="h-10 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
                />
                <button
                  type="submit"
                  className="ux-btn-squish inline-flex min-h-10 items-center justify-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
                >
                  回复
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="ux-btn-squish mt-4 inline-flex min-h-10 items-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
            >
              登录后回复
            </button>
          )}
        </div>
      </div>
    </LightDismissDialog>
  );
}
