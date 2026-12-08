import type { CSSProperties } from 'react';

export default function FeedSkeleton({ index = 0 }: { index?: number }) {
  const step = (offset: number): CSSProperties =>
    ({ '--ux-skel-i': index * 3 + offset }) as CSSProperties;

  return (
    <div className="border-b border-border-light py-5 ux-hairline" aria-hidden="true">
      <div className="mb-3 flex items-center gap-2.5">
        <div className="ux-skeleton h-5 w-5 rounded-full" data-motion="wave" style={step(0)} />
        <div className="ux-skeleton h-3.5 w-24" data-motion="wave" style={step(0)} />
      </div>
      <div className="ux-skeleton mb-2.5 h-5 w-3/4" data-motion="wave" style={step(1)} />
      <div className="ux-skeleton mb-2 h-4 w-full" data-motion="wave" style={step(2)} />
      <div className="ux-skeleton h-4 w-2/3" data-motion="wave" style={step(2)} />
    </div>
  );
}

export function FeedSkeletonList({ count = 3 }: { count?: number }) {
  return (
    <div role="status" aria-label="正在加载内容">
      {Array.from({ length: count }).map((_, i) => (
        <FeedSkeleton key={i} index={i} />
      ))}
    </div>
  );
}
