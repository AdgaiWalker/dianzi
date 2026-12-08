import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { EntrySummary } from '@/services/api';
import { useFrameworkConfig } from '@/store/useFrameworkStore';
import { groupEntries } from '@/utils/article';

interface ArticleTreeProps {
  entries: EntrySummary[];
}

export default function ArticleTree({ entries }: ArticleTreeProps) {
  const config = useFrameworkConfig();
  const { parents, childrenByParent } = useMemo(() => groupEntries(entries), [entries]);
  const entryLabel = config.labels.entryLabel;

  return (
    <aside className="sticky top-[72px] hidden max-h-[calc(100vh-88px)] overflow-y-auto border-r border-border-light pr-4 ux-hairline lg:block">
      <div className="mb-3 text-xs font-semibold tracking-wider text-ink-muted">{entryLabel}树</div>
      <div className="space-y-1.5">
        {parents.length === 0 && (
          <div className="rounded-lg bg-bg-subtle px-3 py-2 text-sm text-ink-muted">暂无{entryLabel}</div>
        )}
        {parents.map((entry) => {
          const children = childrenByParent.get(entry.id) ?? [];
          return (
            <div key={entry.id}>
              <Link
                to={`/entry/${entry.id}`}
                className="ux-paint-transition block min-h-9 rounded-lg px-2.5 py-2 text-sm leading-5 text-ink-secondary hover:bg-bg-subtle hover:text-sage"
              >
                {entry.title}
              </Link>
              {children.length > 0 && (
                <div className="ml-3 mt-1 space-y-1 border-l border-sage-light pl-2">
                  {children.map((child) => (
                    <Link
                      key={child.id}
                      to={`/entry/${child.id}`}
                      className="ux-paint-transition block min-h-9 rounded-md px-2 py-1.5 text-xs text-ink-muted hover:bg-bg-subtle hover:text-sage"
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
    </aside>
  );
}
