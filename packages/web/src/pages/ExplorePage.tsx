import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers, LoaderCircle, PlusCircle, Search } from 'lucide-react';
import { createImeEnterGuard, getErrorMessage } from '@dianzi/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/LoadingState';
import { api, type SpaceSummary } from '@/services/api';
import { useFrameworkConfig } from '@/store/useFrameworkStore';
import { useUserStore } from '@/store/useUserStore';

export default function ExplorePage() {
  const navigate = useNavigate();
  const config = useFrameworkConfig();
  const token = useUserStore((state) => state.token);
  const canCreateSpace = useUserStore((state) => state.permissions.canCreateSpace);

  const spaceLabel = config.labels.spaceLabel;
  const entryLabel = config.labels.entryLabel;
  const enabledCategories = useMemo(
    () => config.spaceCategories.filter((cat) => cat.enabled),
    [config.spaceCategories],
  );

  const [spaces, setSpaces] = useState<SpaceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [spaceTitle, setSpaceTitle] = useState('');
  const [spaceSlug, setSpaceSlug] = useState('');
  const [spaceCategory, setSpaceCategory] = useState(enabledCategories[0]?.slug ?? 'knowledge');
  const [spaceDescription, setSpaceDescription] = useState('');
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createMessage, setCreateMessage] = useState('');
  const [invalidField, setInvalidField] = useState<'title' | 'slug' | 'description' | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const slugRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const imeGuardRef = useRef(createImeEnterGuard());
  const filterImeGuardRef = useRef(createImeEnterGuard());

  useEffect(() => {
    if (enabledCategories.length > 0 && !enabledCategories.some((c) => c.slug === spaceCategory)) {
      setSpaceCategory(enabledCategories[0].slug);
    }
  }, [enabledCategories, spaceCategory]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .listSpaces()
      .then((result) => {
        if (!cancelled) setSpaces(result.spaces);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, `${spaceLabel}加载失败`));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey, spaceLabel]);

  const visibleSpaces = spaces
    .filter((space) => {
      const value = query.trim().toLowerCase();
      if (!value) return true;
      return `${space.title}\n${space.description}\n${space.maintainer.name}`
        .toLowerCase()
        .includes(value);
    })
    .sort((a, b) => b.recentActiveAt.localeCompare(a.recentActiveAt));

  const handleCreateImeKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (
      (event.key === 'Enter' || event.keyCode === 13) &&
      imeGuardRef.current.shouldBlockEnter(event)
    ) {
      event.preventDefault();
    }
  };

  const createSpace = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!token) return navigate('/login');
    if (createLoading) return;
    if (!spaceTitle.trim()) {
      setInvalidField('title');
      setCreateError(`请填写${spaceLabel}名称。`);
      titleRef.current?.focus();
      return;
    }
    if (!spaceSlug.trim()) {
      setInvalidField('slug');
      setCreateError(`请填写${spaceLabel}标识。`);
      slugRef.current?.focus();
      return;
    }
    if (!spaceDescription.trim()) {
      setInvalidField('description');
      setCreateError(`请填写${spaceLabel}说明。`);
      descRef.current?.focus();
      return;
    }

    setInvalidField(null);
    setCreateLoading(true);
    setCreateError('');
    setCreateMessage('');

    try {
      const result = await api.createSpace({
        title: spaceTitle.trim(),
        slug: normalizeSlug(spaceSlug),
        description: spaceDescription.trim(),
        category: spaceCategory,
      });
      setSpaces((current) => [result.space, ...current]);
      setCreateMessage(`${spaceLabel}已创建`);
      setCreateOpen(false);
      setSpaceTitle('');
      setSpaceSlug('');
      setSpaceDescription('');
      navigate(`/space/${result.space.id}`);
    } catch (err) {
      setCreateError(getErrorMessage(err, `${spaceLabel}创建失败，请稍后重试。`));
    } finally {
      setCreateLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-content-max px-4 py-8 sm:px-5">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div
            className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-sage-light text-sage"
            aria-hidden="true"
          >
            <Layers size={18} />
          </div>
          <h1 className="font-display text-[26px] font-bold text-ink">{spaceLabel}目录</h1>
        </div>
        {token && canCreateSpace && (
          <button
            type="button"
            aria-expanded={createOpen}
            onClick={() => setCreateOpen((value) => !value)}
            className="ux-btn-squish inline-flex min-h-10 items-center gap-2 rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
          >
            <PlusCircle size={16} aria-hidden="true" />
            {createOpen ? '收起' : `新建${spaceLabel}`}
          </button>
        )}
      </div>

      {token && canCreateSpace && createOpen && (
        <form
          id="web-space-create-form"
          noValidate
          onSubmit={createSpace}
          className="ux-single-stroke mb-6 grid gap-3 bg-bg-subtle p-4"
          data-ux-single-stroke="true"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              ref={titleRef}
              id="web-space-title"
              aria-label={`${spaceLabel}名称`}
              required
              value={spaceTitle}
              onChange={(event) => {
                setSpaceTitle(event.target.value);
                if (!spaceSlug.trim()) setSpaceSlug(normalizeSlug(event.target.value));
                if (invalidField === 'title' && event.target.value.trim()) {
                  setInvalidField(null);
                  setCreateError('');
                }
              }}
              onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
              onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
              onKeyDown={handleCreateImeKeyDown}
              aria-invalid={invalidField === 'title' ? 'true' : 'false'}
              aria-describedby={invalidField === 'title' ? 'web-space-create-error' : undefined}
              placeholder={`${spaceLabel}名称，例如：产品文档`}
              className="h-11 rounded-lg bg-white px-3 text-sm outline-none"
            />
            <input
              ref={slugRef}
              id="web-space-slug"
              aria-label={`${spaceLabel}标识`}
              required
              value={spaceSlug}
              onChange={(event) => {
                setSpaceSlug(normalizeSlug(event.target.value));
                if (invalidField === 'slug' && event.target.value.trim()) {
                  setInvalidField(null);
                  setCreateError('');
                }
              }}
              onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
              onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
              onKeyDown={handleCreateImeKeyDown}
              aria-invalid={invalidField === 'slug' ? 'true' : 'false'}
              aria-describedby={invalidField === 'slug' ? 'web-space-create-error' : undefined}
              placeholder={`${spaceLabel}标识，例如：product-docs`}
              className="h-11 rounded-lg bg-white px-3 text-sm outline-none"
            />
          </div>
          <select
            aria-label={`${spaceLabel}分类`}
            value={spaceCategory}
            onChange={(event) => setSpaceCategory(event.target.value)}
            className="h-11 rounded-lg bg-white px-3 text-sm outline-none"
          >
            {enabledCategories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
          <textarea
            ref={descRef}
            id="web-space-description"
            aria-label={`${spaceLabel}说明`}
            required
            value={spaceDescription}
            onChange={(event) => {
              setSpaceDescription(event.target.value);
              if (invalidField === 'description' && event.target.value.trim()) {
                setInvalidField(null);
                setCreateError('');
              }
            }}
            onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
            onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
            onKeyDown={handleCreateImeKeyDown}
            aria-invalid={invalidField === 'description' ? 'true' : 'false'}
            aria-describedby={invalidField === 'description' ? 'web-space-create-error' : undefined}
            placeholder={`说明这个${spaceLabel}覆盖的主题范围与协作目标`}
            className="h-24 resize-none rounded-lg bg-white px-3 py-2 text-sm leading-6 outline-none"
          />
          {createError && (
            <div
              id="web-space-create-error"
              role="status"
              className="missing-guidance text-sm text-rose-custom"
            >
              {createError}
            </div>
          )}
          <button
            type="submit"
            aria-busy={createLoading}
            className="ux-btn-squish inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark sm:w-fit"
          >
            {createLoading && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}
            创建{spaceLabel}
          </button>
        </form>
      )}
      {createMessage && !createOpen && (
        <div role="status" className="mb-4 text-sm text-sage">
          {createMessage}
        </div>
      )}

      <div
        className="ux-single-stroke ux-focus-shell mb-6 flex h-11 items-center gap-2.5 bg-bg-subtle px-3.5"
        data-ux-single-stroke="true"
      >
        <Search size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
        <label htmlFor="web-space-filter" className="ux-visually-hidden">
          筛选{spaceLabel}
        </label>
        <input
          id="web-space-filter"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onCompositionStart={() => filterImeGuardRef.current.onCompositionStart()}
          onCompositionEnd={() => filterImeGuardRef.current.onCompositionEnd()}
          onKeyDown={(event) => {
            if (
              (event.key === 'Enter' || event.keyCode === 13) &&
              filterImeGuardRef.current.shouldBlockEnter(event)
            ) {
              event.preventDefault();
            }
          }}
          placeholder={`筛选${spaceLabel}...`}
          className="h-full w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
        />
      </div>

      {loading && <LoadingState label={`正在加载${spaceLabel}...`} />}
      {!loading && error && (
        <ErrorState
          title={`${spaceLabel}加载失败`}
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      )}
      {!loading && !error && (
        <>
          {visibleSpaces.length === 0 && (
            <EmptyState
              title={query.trim() ? `暂无匹配${spaceLabel}` : `暂无${spaceLabel}`}
              description={
                query.trim()
                  ? `没有找到符合关键词的${spaceLabel}，可以换个关键词试试。`
                  : `当前工作区还没有可浏览的${spaceLabel}。`
              }
            />
          )}
          {visibleSpaces.length > 0 && (
            <div className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border-light pt-2 ux-hairline sm:grid-cols-2 lg:grid-cols-3">
              {visibleSpaces.map((space) => (
                <button
                  key={space.id}
                  type="button"
                  onClick={() => navigate(`/space/${space.id}`)}
                  className="ux-paint-transition min-w-0 border-b border-border-light py-4 text-left ux-hairline hover:bg-bg-subtle/60"
                >
                  <div className="break-words font-display text-[18px] font-bold text-ink">
                    {space.title}
                  </div>
                  <p className="mt-1.5 line-clamp-2 break-words text-sm leading-6 text-ink-muted">
                    {space.description}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-ink-faint">
                    <span className="ux-tabular" data-tabular="true">
                      {space.entryCount} 篇{entryLabel}
                    </span>
                    <span className="ux-tabular" data-tabular="true">
                      {space.helpfulCount} 人确认
                    </span>
                    <span className="ux-tabular" data-tabular="true">
                      {new Date(space.recentActiveAt).toLocaleDateString()} 活跃
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function normalizeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 40);
}
