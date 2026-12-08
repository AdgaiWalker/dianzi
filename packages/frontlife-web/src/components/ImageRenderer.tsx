import { useState } from 'react';
import { X, ZoomIn } from 'lucide-react';
import LightDismissDialog from '@/components/LightDismissDialog';

interface ImageRendererProps {
  src?: string;
  alt?: string;
}

export default function ImageRenderer({ src, alt }: ImageRendererProps) {
  const [open, setOpen] = useState(false);

  if (!src) return null;

  return (
    <>
      <figure className="group relative my-5 overflow-hidden rounded-lg border border-border-light ux-hairline">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={alt ? `查看大图：${alt}` : '查看大图'}
          className="block w-full cursor-zoom-in text-left"
        >
          <img
            src={src}
            alt={alt || ''}
            loading="lazy"
            className="w-full transition-transform duration-200 group-hover:scale-[1.02]"
          />
          <span className="ux-paint-transition pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/5">
            <ZoomIn
              size={20}
              aria-hidden="true"
              className="opacity-0 text-white drop-shadow transition-opacity duration-200 group-hover:opacity-100"
            />
          </span>
        </button>
        {alt && (
          <figcaption className="border-t border-border-light bg-bg-subtle px-4 py-2 text-center text-[12px] text-ink-muted ux-hairline">
            {alt}
          </figcaption>
        )}
      </figure>

      <LightDismissDialog open={open} onClose={() => setOpen(false)} ariaLabel={alt || '图片预览'}>
        <div className="relative flex flex-col items-center">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="关闭图片预览"
            className="ux-btn-squish mb-3 self-end inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink"
          >
            <X size={18} aria-hidden="true" />
          </button>
          <img
            src={src}
            alt={alt || ''}
            className="max-h-[82vh] max-w-[90vw] rounded-lg"
          />
        </div>
      </LightDismissDialog>
    </>
  );
}
