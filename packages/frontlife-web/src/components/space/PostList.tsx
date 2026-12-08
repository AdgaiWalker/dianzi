import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flag, LoaderCircle, MessageCircle, Pencil } from 'lucide-react';
import {
  bindDirtyInputGuard,
  clearUserDirty,
  createImeEnterGuard,
  getErrorMessage,
  isUserDirty,
  resolveFieldValue,
  UX_BACKGROUND_SYNC_EVENT,
} from '@dianzi/shared';
import { EmptyState } from '@/components/LoadingState';
import type { PostRecord } from '@/services/api';
import { postsApi, moderationApi } from '@/services/api';
import { POST_TAGS, tagLabel } from '@/constants/post';
import PostDetailModal from './PostDetailModal';

interface PostListProps {
  posts: PostRecord[];
  userId: string | null;
  token: string | null;
  userName: string | null;
  canPost: boolean;
  spaceId: string;
  onPostsChange: (posts: PostRecord[]) => void;
  onMessage: (msg: string) => void;
}

export default function PostList({
  posts,
  userId,
  token,
  userName,
  canPost,
  spaceId,
  onPostsChange,
  onMessage,
}: PostListProps) {
  const navigate = useNavigate();

  const [postContent, setPostContent] = useState('');
  const [postTag, setPostTag] = useState('share');
  const [postSubmitting, setPostSubmitting] = useState(false);
  const [postError, setPostError] = useState('');

  const [reportPostId, setReportPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostContent, setEditPostContent] = useState('');
  const [editPostSubmitting, setEditPostSubmitting] = useState(false);
  const [editPostError, setEditPostError] = useState('');

  const [activePost, setActivePost] = useState<PostRecord | null>(null);

  const postInputRef = useRef<HTMLTextAreaElement>(null);
  const postContentRef = useRef(postContent);
  const imeGuardRef = useRef(createImeEnterGuard());

  useEffect(() => {
    postContentRef.current = postContent;
  }, [postContent]);

  useEffect(() => {
    if (!token || !canPost) return;
    return bindDirtyInputGuard(postInputRef.current, (nextVal) => {
      postContentRef.current = nextVal;
      setPostContent(nextVal);
      if (nextVal.trim()) setPostError('');
    });
  }, [canPost, token]);

  useEffect(() => {
    const handleSync = () => {
      const el = postInputRef.current;
      if (!el) return;
      const next = resolveFieldValue({
        userValue: el.value,
        dirty: isUserDirty(el),
        incomingValue: postContentRef.current,
        fallback: '',
      });
      if (next !== postContentRef.current) {
        postContentRef.current = next;
        setPostContent(next);
      }
    };
    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
  }, []);

  const visiblePosts = posts.slice(0, 12);

  const publishPost = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!token) return navigate('/login');
    if (postSubmitting) return;
    if (!postContent.trim()) {
      setPostError('请先写点内容再发布。');
      postInputRef.current?.focus();
      return;
    }
    setPostError('');
    setPostSubmitting(true);
    try {
      const result = await postsApi.createPost({
        spaceId,
        content: postContent.trim(),
        tags: [postTag],
        authorName: userName ?? '张同学',
      });
      onPostsChange([result.post, ...posts]);
      setPostContent('');
      clearUserDirty(postInputRef.current);
      onMessage('已发布');
    } catch (err) {
      setPostError(getErrorMessage(err, '发布失败，请稍后重试'));
    } finally {
      setPostSubmitting(false);
    }
  };

  const submitPostReport = async (postId: string) => {
    if (!token) return navigate('/login');
    if (!reportReason.trim()) return;
    try {
      await moderationApi.reportContent({
        targetType: 'post',
        targetId: postId,
        reason: reportReason.trim(),
      });
      setReportPostId(null);
      setReportReason('');
      onMessage('举报已提交');
    } catch (err) {
      setPostError(getErrorMessage(err, '举报提交失败，请稍后重试。'));
    }
  };

  const startEditPost = (post: PostRecord) => {
    setEditingPostId(post.id);
    setEditPostContent(post.content);
    setEditPostError('');
  };

  const cancelEditPost = () => {
    setEditingPostId(null);
    setEditPostContent('');
    setEditPostError('');
  };

  const submitEditPost = async () => {
    if (!token || !editingPostId) return;
    if (!editPostContent.trim()) {
      setEditPostError('内容不能为空');
      return;
    }
    setEditPostError('');
    setEditPostSubmitting(true);
    try {
      const result = await postsApi.updatePost(editingPostId, {
        content: editPostContent.trim(),
      });
      onPostsChange(posts.map((p) => (p.id === editingPostId ? result.post : p)));
      if (activePost?.id === editingPostId) setActivePost(result.post);
      cancelEditPost();
      onMessage('帖子已更新');
    } catch (err) {
      setEditPostError(getErrorMessage(err, '更新失败，请稍后重试'));
    } finally {
      setEditPostSubmitting(false);
    }
  };

  const solvePost = async (post: PostRecord) => {
    if (!token) return navigate('/login');
    try {
      const result = await postsApi.markPostSolved(post.id);
      const updatedPost = { ...post, solved: result.post.solved ?? true };
      onPostsChange(posts.map((p) => (p.id === post.id ? updatedPost : p)));
      if (activePost?.id === post.id) setActivePost(updatedPost);
    } catch {
      // 静默失败，用户可重试
    }
  };

  const handlePostUpdate = (updatedPost: PostRecord) => {
    setActivePost(updatedPost);
    onPostsChange(posts.map((p) => (p.id === updatedPost.id ? updatedPost : p)));
  };

  return (
    <>
      <section id="updates" className="mt-7 border-t border-border-light pt-6 ux-hairline">
        <h2 className="mb-3 text-[15px] font-semibold text-ink-secondary">最新动态</h2>

        {token && canPost && (
          <form
            noValidate
            onSubmit={publishPost}
            className="ux-single-stroke ux-focus-shell mb-5 bg-bg-subtle p-3.5"
            data-ux-single-stroke="true"
          >
            <label htmlFor="space-post-input" className="ux-visually-hidden">
              空间动态内容
            </label>
            <textarea
              ref={postInputRef}
              id="space-post-input"
              required
              value={postContent}
              onChange={(e) => {
                postContentRef.current = e.target.value;
                setPostContent(e.target.value);
                if (e.target.value.trim()) setPostError('');
              }}
              onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
              onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && imeGuardRef.current.shouldBlockEnter(event)) {
                  event.preventDefault();
                }
              }}
              aria-invalid={postError ? 'true' : 'false'}
              aria-describedby={postError ? 'space-post-error' : undefined}
              placeholder="在这里说点什么..."
              className="h-20 w-full resize-none rounded-lg bg-white px-3 py-2 text-sm outline-none"
            />
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <select
                aria-label="帖子标签"
                value={postTag}
                onChange={(e) => setPostTag(e.target.value)}
                className="h-10 min-w-0 rounded-lg bg-white px-3 text-sm outline-none"
              >
                {POST_TAGS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                aria-busy={postSubmitting}
                className="ux-btn-squish inline-flex h-10 items-center justify-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
              >
                {postSubmitting && <LoaderCircle size={15} className="mr-1.5 animate-spin" aria-hidden="true" />}
                发布
              </button>
            </div>
            {postError && (
              <div id="space-post-error" role="status" className="missing-guidance mt-2 text-sm text-rose-custom">
                {postError}
              </div>
            )}
          </form>
        )}

        <div className="divide-y divide-border-light">
          {posts.length === 0 && <EmptyState title="暂无帖子" description="这个空间还没有同学动态。" />}
          {posts.length > visiblePosts.length && (
            <div className="ux-tabular py-2.5 text-xs text-ink-muted" data-tabular="true">
              共 {posts.length} 条动态，显示最近 {visiblePosts.length} 条
            </div>
          )}
          {visiblePosts.map((post) => (
            <div key={post.id} className="py-4">
              {editingPostId === post.id ? (
                <div className="space-y-3">
                  <textarea
                    value={editPostContent}
                    onChange={(e) => setEditPostContent(e.target.value)}
                    placeholder="帖子内容"
                    rows={4}
                    className="w-full resize-none rounded-lg bg-bg-subtle px-3 py-2 text-sm outline-none"
                  />
                  {editPostError && <div className="text-sm text-rose-custom">{editPostError}</div>}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={submitEditPost}
                      aria-busy={editPostSubmitting}
                      className="ux-btn-squish inline-flex h-9 items-center justify-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
                    >
                      {editPostSubmitting && <LoaderCircle size={15} className="mr-1.5 animate-spin" aria-hidden="true" />}
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditPost}
                      className="ux-btn-squish inline-flex h-9 items-center justify-center rounded-lg bg-bg-subtle px-4 text-sm font-medium text-ink-secondary hover:text-ink"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-ink-muted">
                    <span className="flex items-center gap-2">
                      <MessageCircle size={14} className="text-sage" aria-hidden="true" />
                      {post.author.name}
                    </span>
                    <div className="flex items-center gap-1">
                      {post.author.id === userId && (
                        <button
                          type="button"
                          onClick={() => startEditPost(post)}
                          className="ux-paint-transition inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-ink-faint hover:text-sage"
                          aria-label="编辑帖子"
                          title="编辑"
                        >
                          <Pencil size={13} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => (token ? setReportPostId(post.id) : navigate('/login'))}
                        className="ux-paint-transition inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-ink-faint hover:text-rose-custom"
                      >
                        <Flag size={13} aria-hidden="true" />
                        举报
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivePost(post)}
                    className="block w-full break-words py-1 text-left text-[15px] leading-7 text-ink"
                  >
                    {post.content}
                  </button>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
                    {post.tags.map((tag) => (
                      <span key={tag} className="rounded-md bg-bg-subtle px-2 py-0.5 text-ink-muted">
                        {tagLabel(tag)}
                      </span>
                    ))}
                    <span className="ux-tabular" data-tabular="true">
                      {post.replyCount} 条回复
                    </span>
                    {post.solved && <span className="text-sage">已解决</span>}
                    {token && post.tags.includes('help') && !post.solved && (
                      <button
                        type="button"
                        onClick={() => solvePost(post)}
                        className="ux-btn-squish inline-flex min-h-9 items-center rounded-lg px-2 text-sage hover:bg-sage-light"
                      >
                        标记解决了
                      </button>
                    )}
                  </div>
                  {reportPostId === post.id && (
                    <div className="mt-3 rounded-xl bg-bg-subtle p-3">
                      <input
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        placeholder="请说明举报原因"
                        className="h-9 w-full rounded-lg bg-white px-3 text-sm outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => submitPostReport(post.id)}
                        className="ux-btn-squish mt-2 inline-flex min-h-9 items-center rounded-lg bg-sage px-3 text-xs font-medium text-white"
                      >
                        提交举报
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      {activePost && (
        <PostDetailModal
          post={activePost}
          userId={userId}
          token={token}
          onClose={() => setActivePost(null)}
          onPostUpdate={handlePostUpdate}
        />
      )}
    </>
  );
}
