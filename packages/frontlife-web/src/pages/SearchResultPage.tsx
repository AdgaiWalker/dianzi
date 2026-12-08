import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  CircleHelp,
  ExternalLink,
  MessageCircle,
  PenLine,
  Search,
  Sparkles,
  Square,
} from 'lucide-react';
import { getErrorMessage, shouldAutoScrollBottom } from '@dianzi/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/LoadingState';
import { api, type SearchResponse } from '@/services/api';
import { trackCampusEvent } from '@/services/analyticsService';
import { buildFrontlifeAiPrompt, frontlifeEpisodeLogger } from '@/services/uxGuard';
import { useUserStore } from '@/store/useUserStore';

type SearchMode = 'exact' | 'partial' | 'empty';

export default function SearchResultPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q')?.trim() ?? '';
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState('');
  const [aiOpen, setAiOpen] = useState(false);
  const [aiAnswer, setAiAnswer] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiCancelled, setAiCancelled] = useState(false);
  const [helpPermissionHint, setHelpPermissionHint] = useState('');
  const token = useUserStore((state) => state.token);
  const canPost = useUserStore((state) => state.permissions.canPost);

  const aiAbortRef = useRef<AbortController | null>(null);
  const aiScrollRef = useRef<HTMLDivElement>(null);
  const lastUserScrollRef = useRef(-1);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setAiAnswer('');
    setAiOpen(false);
    setAiCancelled(false);
    setHelpPermissionHint('');

    api
      .search(query)
      .then((result) => {
        if (!cancelled) setSearchResult(result);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, '搜索失败'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [query, reloadKey]);

  const result = useMemo(() => {
    const articles = searchResult?.articles ?? [];
    const posts = searchResult?.posts ?? [];
    const spaces = searchResult?.spaces ?? [];
    if (articles.length > 0) return { mode: 'exact' as SearchMode, articles, posts, spaces };
    if (posts.length > 0 || spaces.length > 0) return { mode: 'partial' as SearchMode, articles, posts, spaces };
    return { mode: 'empty' as SearchMode, articles, posts, spaces };
  }, [searchResult]);

  useEffect(() => {
    if (!query || loading || error) return;
    api
      .recordSearchLog({
        query,
        resultCount: result.articles.length + result.posts.length + result.spaces.length,
        usedAi: result.mode === 'empty',
      })
      .catch(() => undefined);
    if (result.mode === 'empty') {
      setAiOpen(true);
    }
  }, [error, loading, query, result.articles.length, result.mode, result.posts.length, result.spaces.length]);

  useEffect(() => {
    if (!aiOpen || !query) return;
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiCancelled(false);

    async function run() {
      setAiLoading(true);
      const startedAt = Date.now();
      try {
        await api.searchAiStream(
          query,
          (delta) => {
            if (!controller.signal.aborted) {
              setAiAnswer((current) => current + delta);
            }
          },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          frontlifeEpisodeLogger.record({
            action: 'frontlife_ai_search_fallback',
            tier: 'L2',
            outcome: 'fallback_used',
            durationMs: Date.now() - startedAt,
          });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setAiAnswer(getErrorMessage(err, 'AI 回答生成失败'));
        }
      } finally {
        if (!controller.signal.aborted) {
          setAiLoading(false);
        }
      }
    }

    run();

    return () => {
      controller.abort();
      aiAbortRef.current = null;
    };
  }, [aiOpen, query]);

  useEffect(() => {
    const el = aiScrollRef.current;
    if (!el || !aiAnswer) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (
      shouldAutoScrollBottom({
        scrollHeight: el.scrollHeight,
        scrollTop: el.scrollTop,
        clientHeight: el.clientHeight,
        now,
        lastUserScrollTime: lastUserScrollRef.current,
      })
    ) {
      el.scrollTop = el.scrollHeight;
    }
  }, [aiAnswer]);

  const cancelAiGeneration = () => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiLoading(false);
    setAiCancelled(true);
    frontlifeEpisodeLogger.record({
      action: 'frontlife_ai_search_fallback',
      tier: 'L2',
      outcome: 'cancelled',
      durationMs: 0,
      triggers: ['user_abort_ai'],
    });
  };

  const guardedSearchPrompt = useMemo(
    () =>
      buildFrontlifeAiPrompt({
        stage: 'search_result_ai_fallback',
        context: {
          query,
          localMatches: result.articles.length + result.posts.length + result.spaces.length,
        },
        instruction: `基于校园知识库语境补充回答「${query}」，并提醒同学核对本地最新信息。`,
      }),
    [query, result.articles.length, result.posts.length, result.spaces.length],
  );

  const openHelpComposer = () => {
    if (!token) {
      navigate('/login');
      return;
    }
    if (!canPost) {
      setHelpPermissionHint('当前账号暂未开放发帖能力。');
      return;
    }

    navigate(`/?write=1&tag=help&q=${encodeURIComponent(query)}`);
  };

  if (!query) {
    return (
      <div className="mx-auto max-w-reader-max px-5 py-8">
        <ErrorState message="请先输入搜索关键词。" onBack={() => navigate('/')} backLabel="返回首页" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-reader-max overflow-x-hidden px-4 py-8 sm:px-5">
      <div className="mb-6">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-sage-light text-sage" aria-hidden="true">
          <Search size={18} />
        </div>
        <h1 className="break-words font-display text-[26px] font-bold leading-tight text-ink">搜索：{query}</h1>
      </div>

      {loading && <LoadingState label="正在搜索本地内容..." />}
      {!loading && error && (
        <ErrorState
          title="搜索失败"
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
          onBack={() => navigate('/')}
          backLabel="返回首页"
        />
      )}
      {!loading && !error && (
        <div className="space-y-6">
          {result.mode === 'empty' && (
            <div className="space-y-4">
              <EmptyState
                title="暂无本地结果"
                description="没有找到已确认文章、空间或同学动态。AI 只能给参考建议，不会替校园事实作断言。"
              />
              <div className="rounded-xl bg-sage-light p-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-sage" aria-hidden="true">
                    <CircleHelp size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-sage-dark">把这个问题发给同学和维护者</div>
                    <p className="mt-1 break-words text-sm leading-6 text-ink-muted">
                      会预填为“我想问：{query}”，并作为求助帖进入生活流。
                    </p>
                    <button
                      type="button"
                      onClick={openHelpComposer}
                      className="ux-btn-squish mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
                    >
                      <PenLine size={15} aria-hidden="true" />
                      {token ? '发起求助' : '登录后发起求助'}
                    </button>
                    {(helpPermissionHint || (token && !canPost)) && (
                      <div className="mt-2 text-xs leading-5 text-ink-muted" role="status">
                        {helpPermissionHint || '当前账号暂未开放发帖能力。'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {(result.articles.length > 0 || result.posts.length > 0 || result.spaces.length > 0) && (
            <div>
              <div className="mb-2 text-sm font-semibold text-ink-secondary">
                {result.mode === 'exact' ? '找到直接匹配' : '找到相关内容'}
              </div>
              <div className="divide-y divide-border-light border-y border-border-light ux-hairline">
                {result.articles.map((article) => (
                  <Link
                    key={article.id}
                    to={`/article/${article.id}`}
                    className="ux-paint-transition block py-4 hover:bg-bg-subtle/60"
                  >
                    <div className="ux-tabular mb-1.5 flex items-center gap-2 text-xs text-ink-muted" data-tabular="true">
                      <BookOpen size={14} className="text-sage" aria-hidden="true" />
                      {article.helpfulCount} 人确认
                    </div>
                    <div className="break-words font-display text-[18px] font-bold leading-6 text-ink">{article.title}</div>
                    <p className="mt-1.5 break-words text-sm leading-6 text-ink-muted md:line-clamp-2">{article.summary}</p>
                  </Link>
                ))}
                {result.posts.map((post) => (
                  <Link
                    key={post.id}
                    to={`/space/${post.spaceId}`}
                    className="ux-paint-transition block py-4 hover:bg-bg-subtle/60"
                  >
                    <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-muted">
                      <MessageCircle size={14} className="text-sage" aria-hidden="true" />
                      {post.author.name}
                    </div>
                    <p className="break-words text-[15px] leading-7 text-ink">{post.content}</p>
                  </Link>
                ))}
                {result.spaces.map((space) => (
                  <Link
                    key={space.id}
                    to={`/space/${space.id}`}
                    className="ux-paint-transition block py-4 hover:bg-bg-subtle/60"
                  >
                    <div className="ux-tabular mb-1.5 flex items-center gap-2 text-xs text-ink-muted" data-tabular="true">
                      <BookOpen size={14} className="text-sage" aria-hidden="true" />
                      {space.articleCount} 篇文章
                    </div>
                    <div className="break-words font-display text-[18px] font-bold leading-6 text-ink">{space.title}</div>
                    <p className="mt-1.5 break-words text-sm leading-6 text-ink-muted md:line-clamp-2">{space.description}</p>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-border-light pt-5 ux-hairline">
            <button
              type="button"
              aria-expanded={aiOpen}
              onClick={() => setAiOpen((value) => !value)}
              className="ux-paint-transition flex min-h-10 w-full items-center justify-between rounded-lg px-2 text-left hover:bg-bg-subtle"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-ink-secondary">
                <Sparkles size={15} className="text-sage" aria-hidden="true" />
                由 AI 生成，仅供参考
              </span>
              <ChevronDown size={16} className={aiOpen ? 'rotate-180 text-sage' : 'text-ink-faint'} aria-hidden="true" />
            </button>

            {aiOpen && (
              <div className="mt-3 space-y-3">
                <div
                  ref={aiScrollRef}
                  onWheel={() => {
                    lastUserScrollRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
                  }}
                  onTouchMove={() => {
                    lastUserScrollRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
                  }}
                  className="max-h-72 min-h-20 overflow-y-auto break-words rounded-xl bg-bg-subtle p-4 text-sm leading-7 text-ink-secondary"
                >
                  {aiAnswer}
                  {aiLoading && <span className="ml-1 text-sage">...</span>}
                  {aiCancelled && !aiAnswer && <span className="text-ink-muted">已取消 AI 生成，可直接手动发起求助。</span>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {aiLoading && (
                    <button
                      type="button"
                      onClick={cancelAiGeneration}
                      className="ux-btn-squish inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-bg-subtle px-3 text-xs font-medium text-ink-secondary hover:text-rose-custom"
                    >
                      <Square size={12} aria-hidden="true" />
                      停止生成
                    </button>
                  )}
                  {result.mode === 'empty' && (
                    <button
                      type="button"
                      onClick={openHelpComposer}
                      className="ux-btn-squish inline-flex min-h-9 items-center gap-2 rounded-lg bg-bg-subtle px-3 text-xs font-medium text-ink-secondary hover:text-sage"
                    >
                      <PenLine size={14} aria-hidden="true" />
                      我知道准确信息，来补充
                    </button>
                  )}
                </div>

                <details className="text-xs text-ink-muted">
                  <summary className="inline-flex min-h-9 cursor-pointer items-center px-1 hover:text-ink">
                    查看脱敏 AI 提示词
                  </summary>
                  <pre
                    id="ai-prompt-text"
                    data-ai-prompt="true"
                    className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg bg-bg-subtle p-3 text-xs leading-5 text-ink-secondary"
                  >
                    {guardedSearchPrompt}
                  </pre>
                </details>

                <a
                  href="https://xyzidea.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackCampusEvent('campus_to_compass_click', { source: 'search_ai_card', query })}
                  className="ux-paint-transition inline-flex min-h-9 items-center gap-1 text-xs text-ink-faint hover:text-sage"
                >
                  想了解更多 AI 工具？
                  <ExternalLink size={10} aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
