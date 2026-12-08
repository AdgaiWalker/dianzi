import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  CircleHelp,
  MessageCircle,
  PenLine,
  Search,
  Sparkles,
  Square,
} from 'lucide-react';
import { getErrorMessage, shouldAutoScrollBottom } from '@dianzi/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/LoadingState';
import { getDefaultPostTagId } from '@/constants/post';
import { api, type SearchResponse } from '@/services/api';
import { buildWebAiPrompt, webEpisodeLogger } from '@/services/uxGuard';
import { useFrameworkConfig } from '@/store/useFrameworkStore';
import { useUserStore } from '@/store/useUserStore';

type SearchMode = 'exact' | 'partial' | 'empty';

export default function SearchResultPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const config = useFrameworkConfig();
  const query = searchParams.get('q')?.trim() ?? '';
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState('');
  const [aiOpen, setAiOpen] = useState(false);
  const [aiAnswer, setAiAnswer] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiCancelled, setAiCancelled] = useState(false);
  const [permissionHint, setPermissionHint] = useState('');
  const token = useUserStore((state) => state.token);
  const canPost = useUserStore((state) => state.permissions.canPost);

  const aiAbortRef = useRef<AbortController | null>(null);
  const aiScrollRef = useRef<HTMLDivElement>(null);
  const lastUserScrollRef = useRef(-1);

  const entryLabel = config.labels.entryLabel;
  const spaceLabel = config.labels.spaceLabel;
  const feedLabel = config.labels.feedLabel;
  const memberLabel = config.labels.memberLabel;
  const aiAssistEnabled = config.features.aiAssistEnabled;
  const primaryQuestionTag = getDefaultPostTagId(config.postTags);

  useEffect(() => {
    if (!query) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    setAiAnswer('');
    setAiOpen(false);
    setAiCancelled(false);
    setPermissionHint('');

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
    const entries = searchResult?.entries ?? [];
    const posts = searchResult?.posts ?? [];
    const spaces = searchResult?.spaces ?? [];
    if (entries.length > 0) return { mode: 'exact' as SearchMode, entries, posts, spaces };
    if (posts.length > 0 || spaces.length > 0) {
      return { mode: 'partial' as SearchMode, entries, posts, spaces };
    }
    return { mode: 'empty' as SearchMode, entries, posts, spaces };
  }, [searchResult]);

  useEffect(() => {
    if (!query || loading || error) return;
    api
      .recordSearchLog({
        query,
        resultCount: result.entries.length + result.posts.length + result.spaces.length,
        usedAi: aiAssistEnabled && result.mode === 'empty',
      })
      .catch(() => undefined);
    if (aiAssistEnabled && result.mode === 'empty') {
      setAiOpen(true);
    }
  }, [
    aiAssistEnabled,
    error,
    loading,
    query,
    result.entries.length,
    result.mode,
    result.posts.length,
    result.spaces.length,
  ]);

  useEffect(() => {
    if (!aiAssistEnabled || !aiOpen || !query) return;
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
          webEpisodeLogger.record({
            action: 'web_ai_search_fallback',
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
  }, [aiAssistEnabled, aiOpen, query]);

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
    webEpisodeLogger.record({
      action: 'web_ai_search_fallback',
      tier: 'L2',
      outcome: 'cancelled',
      durationMs: 0,
      triggers: ['user_abort_ai'],
    });
  };

  const guardedSearchPrompt = useMemo(
    () =>
      buildWebAiPrompt({
        stage: 'search_result_ai_fallback',
        context: {
          brand: config.brand.name,
          query,
          localMatches: result.entries.length + result.posts.length + result.spaces.length,
        },
        instruction: `基于当前工作区知识语境补充回答「${query}」，并提醒${memberLabel}核对本地最新${entryLabel}。`,
      }),
    [
      config.brand.name,
      entryLabel,
      memberLabel,
      query,
      result.entries.length,
      result.posts.length,
      result.spaces.length,
    ],
  );

  const openQuestionComposer = () => {
    if (!token) {
      navigate('/login');
      return;
    }
    if (!canPost) {
      setPermissionHint('当前账号暂未开放发布能力。');
      return;
    }

    navigate(`/?write=1&tag=${encodeURIComponent(primaryQuestionTag)}&q=${encodeURIComponent(query)}`);
  };

  if (!query) {
    return (
      <div className="mx-auto max-w-reader-max px-5 py-8">
        <ErrorState
          message="请先输入检索关键词。"
          onBack={() => navigate('/')}
          backLabel="返回首页"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-reader-max overflow-x-hidden px-4 py-8 sm:px-5">
      <div className="mb-6">
        <div
          className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-sage-light text-sage"
          aria-hidden="true"
        >
          <Search size={18} />
        </div>
        <h1 className="break-words font-display text-[26px] font-bold leading-tight text-ink">
          检索：{query}
        </h1>
      </div>

      {loading && <LoadingState label="正在检索本地内容..." />}
      {!loading && error && (
        <ErrorState
          title="检索失败"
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
                description={`没有找到已确认${entryLabel}、${spaceLabel}或${memberLabel}${feedLabel}。AI 仅提供参考建议，不会替本地事实作断言。`}
              />
              {config.features.discussionsEnabled && (
                <div className="rounded-xl bg-sage-light p-4">
                  <div className="flex items-start gap-3">
                    <div
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-sage"
                      aria-hidden="true"
                    >
                      <CircleHelp size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-sage-dark">
                        将这个问题提交给{memberLabel}与维护者
                      </div>
                      <p className="mt-1 break-words text-sm leading-6 text-ink-muted">
                        将预填为“我想问：{query}”，并发布到{feedLabel}等待协作回应。
                      </p>
                      <button
                        type="button"
                        onClick={openQuestionComposer}
                        className="ux-btn-squish mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
                      >
                        <PenLine size={15} aria-hidden="true" />
                        {token ? '发起提问' : '登录后发起提问'}
                      </button>
                      {(permissionHint || (token && !canPost)) && (
                        <div className="mt-2 text-xs leading-5 text-ink-muted" role="status">
                          {permissionHint || '当前账号暂未开放发布能力。'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {(result.entries.length > 0 || result.posts.length > 0 || result.spaces.length > 0) && (
            <div>
              <div className="mb-2 text-sm font-semibold text-ink-secondary">
                {result.mode === 'exact' ? '找到直接匹配' : '找到相关内容'}
              </div>
              <div className="divide-y divide-border-light border-y border-border-light ux-hairline">
                {result.entries.map((entry) => (
                  <Link
                    key={entry.id}
                    to={`/entry/${entry.id}`}
                    className="ux-paint-transition block py-4 hover:bg-bg-subtle/60"
                  >
                    <div
                      className="ux-tabular mb-1.5 flex items-center gap-2 text-xs text-ink-muted"
                      data-tabular="true"
                    >
                      <BookOpen size={14} className="text-sage" aria-hidden="true" />
                      {entry.helpfulCount} 人确认
                    </div>
                    <div className="break-words font-display text-[18px] font-bold leading-6 text-ink">
                      {entry.title}
                    </div>
                    <p className="mt-1.5 break-words text-sm leading-6 text-ink-muted md:line-clamp-2">
                      {entry.summary}
                    </p>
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
                    <div
                      className="ux-tabular mb-1.5 flex items-center gap-2 text-xs text-ink-muted"
                      data-tabular="true"
                    >
                      <BookOpen size={14} className="text-sage" aria-hidden="true" />
                      {space.entryCount} 篇{entryLabel}
                    </div>
                    <div className="break-words font-display text-[18px] font-bold leading-6 text-ink">
                      {space.title}
                    </div>
                    <p className="mt-1.5 break-words text-sm leading-6 text-ink-muted md:line-clamp-2">
                      {space.description}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {aiAssistEnabled && (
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
                <ChevronDown
                  size={16}
                  className={aiOpen ? 'rotate-180 text-sage' : 'text-ink-faint'}
                  aria-hidden="true"
                />
              </button>

              {aiOpen && (
                <div className="mt-3 space-y-3">
                  <div
                    ref={aiScrollRef}
                    onWheel={() => {
                      lastUserScrollRef.current =
                        typeof performance !== 'undefined' ? performance.now() : Date.now();
                    }}
                    onTouchMove={() => {
                      lastUserScrollRef.current =
                        typeof performance !== 'undefined' ? performance.now() : Date.now();
                    }}
                    className="max-h-72 min-h-20 overflow-y-auto break-words rounded-xl bg-bg-subtle p-4 text-sm leading-7 text-ink-secondary"
                  >
                    {aiAnswer}
                    {aiLoading && <span className="ml-1 text-sage">...</span>}
                    {aiCancelled && !aiAnswer && (
                      <span className="text-ink-muted">已取消 AI 生成，可直接手动发起提问。</span>
                    )}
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
                    {result.mode === 'empty' && config.features.discussionsEnabled && (
                      <button
                        type="button"
                        onClick={openQuestionComposer}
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
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
