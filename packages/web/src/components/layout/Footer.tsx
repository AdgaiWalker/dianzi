import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Scale, Shield } from 'lucide-react';
import UxCheckupDrawer from '@/components/UxCheckupDrawer';
import { useFrameworkConfig } from '@/store/useFrameworkStore';

export default function Footer() {
  const config = useFrameworkConfig();
  const [checkupOpen, setCheckupOpen] = useState(false);

  return (
    <footer className="mt-10 border-t border-border-light px-4 py-6 text-center text-xs text-ink-muted ux-hairline">
      <div className="mx-auto flex max-w-content-max flex-col items-center gap-3 sm:flex-row sm:justify-between sm:px-5">
        <span className="ux-tabular" data-tabular="true">
          &copy; {new Date().getFullYear()} {config.brand.name} · {config.brand.footerText}
        </span>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link
            to="/legal/terms"
            className="ux-paint-transition inline-flex min-h-9 items-center gap-1 rounded-lg px-2 hover:text-ink-secondary"
          >
            <Scale size={12} aria-hidden="true" />
            用户协议
          </Link>
          <Link
            to="/legal/privacy"
            className="ux-paint-transition inline-flex min-h-9 items-center gap-1 rounded-lg px-2 hover:text-ink-secondary"
          >
            <Shield size={12} aria-hidden="true" />
            隐私政策
          </Link>
          <button
            type="button"
            aria-expanded={checkupOpen}
            aria-controls="web-checkup-drawer"
            onClick={() => setCheckupOpen((value) => !value)}
            className="ux-btn-squish inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs text-ink-muted hover:bg-bg-subtle hover:text-sage"
          >
            <Activity size={12} aria-hidden="true" />
            体验体检
          </button>
        </div>
      </div>
      <UxCheckupDrawer open={checkupOpen} onClose={() => setCheckupOpen(false)} />
    </footer>
  );
}
