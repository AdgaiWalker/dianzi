import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import {
  bindDirtyInputGuard,
  clearUserDirty,
  createImeEnterGuard,
  isUserDirty,
  resolveFieldValue,
  UX_BACKGROUND_SYNC_EVENT,
} from '@dianzi/shared';
import LightDismissDialog from '@/components/LightDismissDialog';
import { useFrameworkConfig } from '@/store/useFrameworkStore';
import { useUIStore } from '@/store/useUIStore';
import { useSearchStore } from '@/store/useSearchStore';

export default function SearchOverlay() {
  const navigate = useNavigate();
  const config = useFrameworkConfig();
  const showSearch = useUIStore((state) => state.showSearch);
  const setShowSearch = useUIStore((state) => state.setShowSearch);
  const recentQueries = useSearchStore((state) => state.recentQueries);
  const addRecentQuery = useSearchStore((state) => state.addRecentQuery);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const queryRef = useRef('');
  const inputRef = useRef<HTMLInputElement>(null);
  const imeGuardRef = useRef(createImeEnterGuard());

  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  useEffect(() => {
    if (showSearch && inputRef.current) {
      inputRef.current.focus();
    }
  }, [showSearch]);

  useEffect(() => {
    if (!showSearch) return;
    return bindDirtyInputGuard(inputRef.current, (nextVal) => {
      queryRef.current = nextVal;
      setQuery(nextVal);
      if (nextVal.trim()) setError('');
    });
  }, [showSearch]);

  useEffect(() => {
    if (!showSearch) return;
    const handleBackgroundSync = () => {
      const el = inputRef.current;
      if (!el) return;
      const next = resolveFieldValue({
        userValue: el.value,
        dirty: isUserDirty(el),
        incomingValue: queryRef.current,
        fallback: '',
      });
      if (next !== queryRef.current) {
        queryRef.current = next;
        setQuery(next);
      }
    };
    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleBackgroundSync);
    return () => window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleBackgroundSync);
  }, [showSearch]);

  const handleClose = () => {
    setShowSearch(false);
    setError('');
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = (inputRef.current?.value ?? query).trim();
    if (!value) {
      setError('请输入关键词后再搜索。');
      inputRef.current?.focus();
      return;
    }

    setError('');
    addRecentQuery(value);
    clearUserDirty(inputRef.current);
    setShowSearch(false);
    setQuery('');
    navigate(`/search?q=${encodeURIComponent(value)}`);
  };

  const handleRecentClick = (recentQuery: string) => {
    addRecentQuery(recentQuery);
    setShowSearch(false);
    setError('');
    navigate(`/search?q=${encodeURIComponent(recentQuery)}`);
  };

  return (
    <LightDismissDialog open={showSearch} onClose={handleClose} ariaLabel="检索内容">
      <div className="ux-popover overflow-hidden bg-white">
        <form noValidate onSubmit={handleSubmit} className="p-3">
          <div
            className="ux-single-stroke ux-focus-shell flex items-center gap-2.5 bg-bg-subtle px-3 py-1.5"
            data-ux-single-stroke="true"
          >
            <Search size={18} className="shrink-0 text-ink-muted" aria-hidden="true" />
            <label htmlFor="overlay-search-input" className="ux-visually-hidden">
              检索内容
            </label>
            <input
              ref={inputRef}
              id="overlay-search-input"
              name="q"
              type="search"
              required
              value={query}
              onChange={(event) => {
                const next = event.target.value;
                queryRef.current = next;
                setQuery(next);
                if (next.trim()) setError('');
              }}
              onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
              onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && imeGuardRef.current.shouldBlockEnter(event)) {
                  event.preventDefault();
                }
              }}
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby={error ? 'overlay-search-error' : undefined}
              placeholder={config.labels.searchPlaceholder}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-faint"
            />
            <button
              type="submit"
              className="ux-btn-squish inline-flex min-h-9 items-center rounded-lg bg-sage px-3 text-sm font-medium text-white hover:bg-sage-dark"
            >
              搜索
            </button>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                handleClose();
              }}
              className="ux-btn-squish flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-white hover:text-ink"
              aria-label="关闭搜索"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          {error && (
            <div id="overlay-search-error" className="missing-guidance mt-2 px-1 text-xs text-rose-custom" role="status">
              {error}
            </div>
          )}
        </form>

        {!query && recentQueries.length > 0 && (
          <div className="max-h-[320px] overflow-y-auto border-t border-border-light px-4 py-3 ux-hairline">
            <p className="mb-2 text-xs font-semibold text-ink-faint">最近搜索</p>
            <div className="space-y-1">
              {recentQueries.slice(0, 8).map((recentQuery) => (
                <button
                  key={recentQuery}
                  type="button"
                  onClick={() => handleRecentClick(recentQuery)}
                  className="ux-paint-transition flex min-h-9 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-ink-secondary hover:bg-sage-light hover:text-sage"
                >
                  <Search size={14} className="text-ink-faint" aria-hidden="true" />
                  <span className="flex-1 truncate">{recentQuery}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {query && (
          <div className="max-h-[320px] overflow-y-auto border-t border-border-light px-4 py-3 ux-hairline">
            <button
              type="button"
              onClick={() => {
                const value = query.trim();
                if (!value) return;
                handleRecentClick(value);
                setQuery('');
              }}
              className="ux-paint-transition flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-ink-secondary hover:bg-sage-light hover:text-sage"
            >
              <Search size={14} className="text-ink-muted" aria-hidden="true" />
              <span className="flex-1 truncate">
                搜索 <span className="font-semibold text-sage">&ldquo;{query}&rdquo;</span>
              </span>
            </button>
          </div>
        )}
      </div>
    </LightDismissDialog>
  );
}
