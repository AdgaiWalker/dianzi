import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, HandMetal } from 'lucide-react';
import { getErrorMessage } from '@dianzi/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/LoadingState';
import { spacesApi, postsApi, type ArticleSummary, type PostRecord, type SpaceSummary } from '@/services/api';
import { useUserStore } from '@/store/useUserStore';
import ArticleTree from '@/components/space/ArticleTree';
import AIWritingPanel from '@/components/space/AIWritingPanel';
import PostList from '@/components/space/PostList';
import ClaimSpaceDialog from '@/components/space/ClaimSpaceDialog';

export default function SpacePage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const permissions = useUserStore((state) => state.permissions);
  const userName = useUserStore((state) => state.userName);
  const userId = useUserStore((state) => state.userId);
  const token = useUserStore((state) => state.token);

  const [space, setSpace] = useState<SpaceSummary | null>(null);
  const [articles, setArticles] = useState<ArticleSummary[]>([]);
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [message, setMessage] = useState('');
  const [claimDialogOpen, setClaimDialogOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    Promise.all([spacesApi.getSpace(id), postsApi.getSpacePosts(id)])
      .then(([spaceResult, postsResult]) => {
        if (cancelled) return;
        setSpace(spaceResult.space);
        setArticles(spaceResult.articles);
        setPosts(postsResult.posts);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, '空间加载失败'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  useEffect(() => {
    if (searchParams.get('posted') === '1') {
      setMessage('帖子已发布，已回到对应空间。');
    }
  }, [searchParams]);

  const isSpaceInactive = space ? new Date(space.recentActiveAt) < new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) : false;
  const parentArticles = articles.filter((a) => !a.parentId);

  return (
    <div className="mx-auto max-w-content-max overflow-x-hidden px-4 py-6 sm:px-5 sm:py-8">
      {loading && <LoadingState label="正在加载空间..." />}
      {!loading && error && (
        <ErrorState title="空间加载失败" message={error} onRetry={() => setReloadKey((v) => v + 1)} />
      )}
      {!loading && !error && space && (
        <div className="lg:grid lg:grid-cols-[210px_minmax(0,1fr)_180px] lg:gap-6 xl:grid-cols-[220px_minmax(0,1fr)_200px] xl:gap-8">
          <ArticleTree articles={articles} />

          <div className="min-w-0">
            <header className="stage-shell border-b border-border-light pb-5 ux-hairline">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-sage-light text-sage" aria-hidden="true">
                <BookOpen size={18} />
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h1 className="break-words font-display text-[28px] font-bold leading-tight text-ink">{space.title}</h1>
                  <p className="mt-2 text-sm leading-7 text-ink-muted">{space.description}</p>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-ink-faint">
                    <span className="ux-tabular" data-tabular="true">{space.articleCount} 篇文章</span>
                    <span className="ux-tabular" data-tabular="true">{space.helpfulCount} 人确认</span>
                    <span>{space.maintainer.name} 维护</span>
                    {isSpaceInactive && <span className="text-amber-custom">较久未更新</span>}
                  </div>
                </div>
                {isSpaceInactive && token && (
                  <button
                    type="button"
                    onClick={() => setClaimDialogOpen(true)}
                    className="ux-btn-squish flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-sage-light px-3 text-sm font-medium text-sage hover:bg-sage hover:text-white"
                  >
                    <HandMetal size={14} aria-hidden="true" />
                    申请认领
                  </button>
                )}
              </div>
            </header>

            <section id="knowledge" className="mt-6">
              <AIWritingPanel
                spaceId={space.id}
                spaceTitle={space.title}
                token={token}
                userName={userName}
                canWrite={permissions.canWrite}
                onArticlePublished={(article) => setArticles((prev) => [article, ...prev])}
              />
              <div className="divide-y divide-border-light">
                {parentArticles.length === 0 && (
                  <EmptyState title="暂无文章" description="这个空间还没有知识文章。等编辑补充后会在这里形成知识体系。" />
                )}
                {parentArticles.map((article) => {
                  const children = articles.filter((c) => c.parentId === article.id);
                  return (
                    <div key={article.id} className="py-4">
                      <Link to={`/article/${article.id}`} className="ux-paint-transition flex min-h-9 items-center py-1 hover:text-sage">
                        <div className="break-words font-display text-[18px] font-bold leading-6 text-ink">{article.title}</div>
                      </Link>
                      <p className="mt-1 break-words text-sm leading-6 text-ink-muted md:line-clamp-2">{article.summary}</p>
                      <div className="ux-tabular mt-2 text-xs text-ink-faint" data-tabular="true">
                        {article.helpfulCount} 人确认有帮助
                      </div>
                      {children.length > 0 && (
                        <div className="mt-3 space-y-1.5 border-l-2 border-sage-light pl-3">
                          {children.map((child) => (
                            <Link
                              key={child.id}
                              to={`/article/${child.id}`}
                              className="ux-paint-transition flex min-h-9 items-center rounded-lg bg-bg-subtle px-3 py-2 text-sm text-ink-secondary hover:text-sage"
                            >
                              {child.title}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <PostList
              posts={posts}
              userId={userId}
              token={token}
              userName={userName}
              canPost={permissions.canPost}
              spaceId={space.id}
              onPostsChange={setPosts}
              onMessage={setMessage}
            />
          </div>

          <aside className="sticky top-[72px] hidden h-fit border-l border-border-light pl-4 ux-hairline lg:block">
            <div className="mb-3 text-xs font-semibold tracking-wider text-ink-muted">目录</div>
            <a href="#knowledge" className="ux-paint-transition block min-h-9 rounded-lg px-2 py-2 text-sm text-ink-secondary hover:bg-bg-subtle hover:text-sage">
              知识体系
            </a>
            <a href="#updates" className="ux-paint-transition block min-h-9 rounded-lg px-2 py-2 text-sm text-ink-secondary hover:bg-bg-subtle hover:text-sage">
              最新动态
            </a>
          </aside>
        </div>
      )}
      {message && (
        <div role="status" className="mt-3 text-sm text-sage">
          {message}
        </div>
      )}

      {claimDialogOpen && space && (
        <ClaimSpaceDialog
          spaceId={space.id}
          onClose={() => setClaimDialogOpen(false)}
          onSuccess={(msg) => {
            setMessage(msg);
            setClaimDialogOpen(false);
          }}
        />
      )}
    </div>
  );
}
