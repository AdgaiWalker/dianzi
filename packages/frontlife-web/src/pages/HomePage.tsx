import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BookOpen, MessageCircle, PenLine, Search, Sparkles } from 'lucide-react';
import {
  bindDirtyInputGuard,
  clearUserDirty,
  createImeEnterGuard,
  isUserDirty,
  resolveFieldValue,
  UX_BACKGROUND_SYNC_EVENT,
  type FrontlifeFeedItem,
} from '@dianzi/shared';
import { POST_TAGS, type PostTag } from '@/constants/post';
import { useInfiniteFeed } from '@/hooks/useInfiniteFeed';
import { api } from '@/services/api';
import { buildFrontlifeAiPrompt, frontlifeEpisodeLogger } from '@/services/uxGuard';
import { useSearchStore } from '@/store/useSearchStore';
import { useUserStore } from '@/store/useUserStore';
import FeedSkeleton, { FeedSkeletonList } from '@/components/FeedSkeleton';
import { EmptyState, ErrorState } from '@/components/LoadingState';
import { useHomeComposer } from './home/useHomeComposer';

const PAGE_SIZE = 6;
const QUICK_EXAMPLES = ['食堂几点关门', '新生报到清单', '二食堂麻辣烫'];

export default function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const canPost = useUserStore((state) => state.permissions.canPost);
  const userName = useUserStore((state) => state.userName);
  const addRecentQuery = useSearchStore((state) => state.addRecentQuery);

  const [query, setQuery] = useState('');
  const [searchError, setSearchError] = useState('');
  const queryRef = useRef('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchImeGuardRef = useRef(createImeEnterGuard());

  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const composerImeGuardRef = useRef(createImeEnterGuard());
  const postContentRef = useRef('');

  const {
    writeOpen,
    setWriteOpen,
    postContent,
    setPostContent,
    postSpaceId,
    setPostSpaceId,
    postTag,
    setPostTag,
    spaces,
    spacesError,
    postError,
    submitting,
    homeSpaces,
    loadSpaces,
    publishPost,
  } = useHomeComposer({
    searchParams,
    canPost,
    userName,
    onPosted: (spaceId) => navigate(`/space/${spaceId}?posted=1`),
  });

  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  useEffect(() => {
    postContentRef.current = postContent;
  }, [postContent]);

  useEffect(() => {
    return bindDirtyInputGuard(searchInputRef.current, (nextVal) => {
      queryRef.current = nextVal;
      setQuery(nextVal);
      if (nextVal.trim()) {
        setSearchError('');
      }
    });
  }, []);

  useEffect(() => {
    return bindDirtyInputGuard(composerInputRef.current, (nextVal) => {
      postContentRef.current = nextVal;
      setPostContent(nextVal);
    });
  }, [canPost, setPostContent]);

  useEffect(() => {
    const handleBackgroundSync = () => {
      const searchEl = searchInputRef.current;
      if (searchEl) {
        const resolvedSearch = resolveFieldValue({
          userValue: searchEl.value,
          dirty: isUserDirty(searchEl),
          incomingValue: queryRef.current,
          fallback: '',
        });
        if (resolvedSearch !== queryRef.current) {
          queryRef.current = resolvedSearch;
          setQuery(resolvedSearch);
        }
      }

      const composerEl = composerInputRef.current;
      if (composerEl) {
        const resolvedPost = resolveFieldValue({
          userValue: composerEl.value,
          dirty: isUserDirty(composerEl),
          incomingValue: postContentRef.current,
          fallback: '',
        });
        if (resolvedPost !== postContentRef.current) {
          postContentRef.current = resolvedPost;
          setPostContent(resolvedPost);
        }
      }
    };

    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleBackgroundSync);
    return () => window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleBackgroundSync);
  }, [setPostContent]);

  const fetchData = useCallback(async (page: number) => {
    const result = await api.getFeed(page, PAGE_SIZE);
    return { items: result.items, hasMore: result.hasMore };
  }, []);

  const { items, initialLoading, loading, hasMore, error: feedError, retry: retryFeed, loaderRef } = useInfiniteFeed<FrontlifeFeedItem>({
    fetchData,
  });

  const guardedHomePrompt = useMemo(
    () =>
      buildFrontlifeAiPrompt({
        stage: 'home_search_fallback',
        context: {
          query: query.trim() || '待输入校园问题',
          localSpaces: homeSpaces.length,
        },
        instruction: '优先基于本地已确认校园知识库回答问题；若无本地匹配，给出谨慎参考并提醒同学核对实际时间地点。',
      }),
    [homeSpaces.length, query],
  );

  const runSearch = (rawValue: string) => {
    const value = rawValue.trim();
    if (!value) {
      setSearchError('请先输入想问的校园问题，或点选下方示例：');
      searchInputRef.current?.focus();
      frontlifeEpisodeLogger.record({
        action: 'frontlife_primary_search',
        tier: 'L1',
        outcome: 'recovered',
        durationMs: 0,
        defaultAttempt: 'direct_search',
        triggers: ['empty_search_guidance'],
      });
      return;
    }

    setSearchError('');
    addRecentQuery(value);
    clearUserDirty(searchInputRef.current);
    frontlifeEpisodeLogger.record({
      action: 'frontlife_primary_search',
      tier: 'L1',
      outcome: 'direct_hit',
      durationMs: 0,
      defaultAttempt: 'direct_search',
      meta: { queryLength: value.length },
    });
    navigate(`/search?q=${encodeURIComponent(value)}`);
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    runSearch(searchInputRef.current?.value ?? query);
  };

  const handleComposerSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await publishPost();
    if (!ok && !postContent.trim()) {
      composerInputRef.current?.focus();
      return;
    }
    if (ok) {
      clearUserDirty(composerInputRef.current);
    }
  };

  return (
    <div className="mx-auto max-w-content-max overflow-x-hidden px-4 pb-28 pt-8 md:px-5 md:pt-14">
      <section className="frontlife-stage stage-shell mx-auto max-w-reader-max">
        <p className="text-xs font-semibold tracking-[0.2em] text-sage">DIANZI · 点子校园</p>
        <h1 className="mt-3 font-display text-[32px] font-bold leading-tight text-ink md:text-[44px]">
          问清楚，再出门。
        </h1>

        <div role="search" className="mt-6">
          <form id="frontlife-search-form" noValidate onSubmit={handleSearchSubmit}>
            <label htmlFor="frontlife-search-input" className="ux-visually-hidden">
              搜索校园问题
            </label>
            <div
              className="ux-single-stroke ux-focus-shell flex h-13 min-w-0 items-center gap-2 bg-bg-subtle px-3 sm:gap-3 sm:px-3.5"
              data-ux-single-stroke="true"
            >
              <Search size={18} className="shrink-0 text-ink-faint" aria-hidden="true" />
              <input
                ref={searchInputRef}
                id="frontlife-search-input"
                name="q"
                type="search"
                required
                value={query}
                onChange={(event) => {
                  const next = event.target.value;
                  queryRef.current = next;
                  setQuery(next);
                  if (next.trim()) setSearchError('');
                }}
                onCompositionStart={() => searchImeGuardRef.current.onCompositionStart()}
                onCompositionEnd={() => searchImeGuardRef.current.onCompositionEnd()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && searchImeGuardRef.current.shouldBlockEnter(event)) {
                    event.preventDefault();
                  }
                }}
                placeholder="问食堂、报到、选课或二手信息"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                aria-invalid={searchError ? 'true' : 'false'}
                aria-describedby={searchError ? 'frontlife-onboarding-hint' : undefined}
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-faint"
              />
              <button
                id="frontlife-search-submit"
                type="submit"
                className="ux-btn-squish inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg bg-sage px-3.5 text-sm font-semibold text-white hover:bg-sage-dark sm:px-4"
              >
                搜索
              </button>
            </div>

            <div
              id="frontlife-onboarding-hint"
              hidden={!searchError}
              role="status"
              aria-live="polite"
              className="missing-guidance mt-3 flex flex-wrap items-center gap-2 text-xs text-rose-custom"
            >
              <span>{searchError}</span>
              {QUICK_EXAMPLES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    queryRef.current = sample;
                    setQuery(sample);
                    setSearchError('');
                    runSearch(sample);
                  }}
                  className="ux-btn-squish inline-flex min-h-9 items-center rounded-lg bg-bg-subtle px-2.5 text-xs font-medium text-ink-secondary hover:text-sage"
                >
                  {sample}
                </button>
              ))}
            </div>
          </form>
        </div>

        <pre id="ai-prompt-text" data-ai-prompt="true" hidden>
          {guardedHomePrompt}
        </pre>

        {canPost && (
          <div className="mt-4">
            <button
              type="button"
              aria-expanded={writeOpen}
              aria-controls="frontlife-composer-form"
              onClick={() => setWriteOpen((value) => !value)}
              className="ux-btn-squish inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ink-secondary hover:bg-bg-subtle hover:text-sage"
            >
              <PenLine size={15} aria-hidden="true" />
              写点什么
            </button>

            <form
              id="frontlife-composer-form"
              noValidate
              hidden={!writeOpen}
              onSubmit={handleComposerSubmit}
              className="mt-2.5"
            >
              <div
                className="ux-single-stroke ux-focus-shell space-y-3 bg-bg-subtle p-3.5"
                data-ux-single-stroke="true"
              >
                <label htmlFor="frontlife-composer-input" className="ux-visually-hidden">
                  动态内容
                </label>
                <textarea
                  ref={composerInputRef}
                  id="frontlife-composer-input"
                  name="content"
                  required
                  value={postContent}
                  onChange={(event) => {
                    postContentRef.current = event.target.value;
                    setPostContent(event.target.value);
                  }}
                  onCompositionStart={() => composerImeGuardRef.current.onCompositionStart()}
                  onCompositionEnd={() => composerImeGuardRef.current.onCompositionEnd()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && composerImeGuardRef.current.shouldBlockEnter(event)) {
                      event.preventDefault();
                    }
                  }}
                  aria-invalid={postError ? 'true' : 'false'}
                  aria-describedby={postError ? 'frontlife-composer-error' : undefined}
                  placeholder="分享、求助、二手、活动，都可以先写在这里。"
                  className="h-24 w-full resize-none rounded-lg bg-white px-3 py-2 text-sm text-ink outline-none"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label="选择空间"
                    value={postSpaceId}
                    onChange={(event) => setPostSpaceId(event.target.value)}
                    disabled={spaces.length === 0}
                    className="h-10 rounded-lg bg-white px-3 text-sm text-ink outline-none"
                  >
                    {spaces.map((space) => (
                      <option key={space.id} value={space.id}>
                        {space.title}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="选择标签"
                    value={postTag}
                    onChange={(event) => setPostTag(event.target.value as PostTag)}
                    className="h-10 rounded-lg bg-white px-3 text-sm text-ink outline-none"
                  >
                    {POST_TAGS.map((tag) => (
                      <option key={tag.value} value={tag.value}>
                        {tag.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    className="ux-btn-squish inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark sm:w-auto"
                  >
                    {submitting ? '发布中...' : '发布'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWriteOpen(false)}
                    className="ux-btn-squish inline-flex min-h-10 items-center justify-center rounded-lg px-3 text-sm text-ink-muted hover:text-ink"
                  >
                    收起
                  </button>
                </div>
                {spacesError && (
                  <div className="rounded-lg bg-rose-light px-3 py-2 text-sm text-rose-custom" role="status">
                    {spacesError}
                  </div>
                )}
                {postError && (
                  <div
                    id="frontlife-composer-error"
                    className="missing-guidance rounded-lg bg-rose-light px-3 py-2 text-sm text-rose-custom"
                    role="status"
                    aria-live="polite"
                  >
                    {postError}
                  </div>
                )}
              </div>
            </form>
          </div>
        )}
      </section>

      <section className="mx-auto mt-10 max-w-reader-max border-t border-border-light pt-6 ux-hairline" aria-label="校园空间">
        {spacesError && <ErrorState title="空间加载失败" message={spacesError} onRetry={loadSpaces} />}
        {!spacesError && spaces.length === 0 && (
          <EmptyState title="暂无空间" description="当前还没有可浏览的校园空间。" />
        )}
        {!spacesError && homeSpaces.length > 0 && (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            {homeSpaces.map((space) => (
              <button
                key={space.id}
                type="button"
                onClick={() => navigate(`/space/${space.id}`)}
                className="ux-btn-squish min-h-[96px] rounded-xl px-3 py-3 text-left hover:bg-bg-subtle"
              >
                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-sage-light text-sage" aria-hidden="true">
                  <BookOpen size={16} />
                </div>
                <div className="break-words font-display text-[15px] font-bold leading-6 text-ink">{space.title}</div>
                <div className="ux-tabular mt-0.5 text-xs leading-5 text-ink-muted" data-tabular="true">
                  {space.helpfulCount} 人确认
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto mt-8 max-w-reader-max border-t border-border-light pt-6 ux-hairline" aria-label="生活流">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-ink-secondary">生活流</h2>
          <button
            type="button"
            onClick={() => navigate('/explore')}
            className="ux-btn-squish inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-medium text-sage hover:bg-sage-light"
          >
            看全部空间
          </button>
        </div>

        {initialLoading && <FeedSkeletonList count={3} />}
        {!initialLoading && feedError && (
          <ErrorState title="生活流加载失败" message={feedError} onRetry={retryFeed} />
        )}
        {!initialLoading && !feedError && items.length === 0 && (
          <EmptyState title="暂无生活流内容" description="当前还没有文章、动态或 AI 回答记录。" />
        )}
        {!initialLoading && !feedError && items.length > 0 && (
          <div className="divide-y divide-border-light">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.type === 'article') navigate(`/article/${item.articleId}`);
                  if (item.type === 'post') navigate(`/space/${item.spaceId}`);
                  if (item.type === 'changed') navigate(`/article/${item.articleId}`);
                  if (item.type === 'ai') navigate(`/search?q=${encodeURIComponent(item.query)}`);
                }}
                className="ux-paint-transition block w-full py-4 text-left hover:bg-bg-subtle/60"
              >
                <FeedRow item={item} />
              </button>
            ))}
          </div>
        )}
        {loading && !initialLoading && <FeedSkeleton />}
        {!initialLoading && !hasMore && items.length > 0 && (
          <div className="py-8 text-center text-xs text-ink-faint">已经到底了</div>
        )}
        <div ref={loaderRef} className="h-4" />
      </section>
    </div>
  );
}

function FeedRow({ item }: { item: FrontlifeFeedItem }) {
  if (item.type === 'article') {
    return (
      <>
        <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-muted">
          <BookOpen size={14} className="text-sage" aria-hidden="true" />
          {item.actorName} 更新了文章
        </div>
        <div className="break-words font-display text-[17px] font-bold leading-6 text-ink">{item.title}</div>
        <div className="ux-tabular mt-1 text-xs text-ink-faint" data-tabular="true">
          {item.helpfulCount} 人确认有帮助
        </div>
      </>
    );
  }

  if (item.type === 'post') {
    return (
      <>
        <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-muted">
          <MessageCircle size={14} className="text-sage" aria-hidden="true" />
          {item.actorName}
        </div>
        <div className="break-words text-[16px] font-medium leading-7 text-ink">{item.content}</div>
      </>
    );
  }

  if (item.type === 'changed') {
    return (
      <>
        <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-muted">
          <AlertTriangle size={14} className="text-amber-custom" aria-hidden="true" />
          {item.actorName}
        </div>
        <div className="break-words font-display text-[17px] font-bold leading-6 text-ink">{item.title}</div>
        <div className="mt-1 break-words text-sm text-ink-muted">{item.note}</div>
      </>
    );
  }

  return (
    <>
      <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-muted">
        <Sparkles size={14} className="text-sage" aria-hidden="true" />
        AI 回答 · {item.query}
      </div>
      <div className="break-words text-sm leading-6 text-ink-muted">由 AI 生成，仅供参考。{item.answer}</div>
    </>
  );
}
