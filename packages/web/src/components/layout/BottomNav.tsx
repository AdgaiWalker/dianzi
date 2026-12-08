import { useLocation, useNavigate } from 'react-router-dom';
import { Home, Layers, Lightbulb, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useFrameworkConfig } from '@/store/useFrameworkStore';

export default function BottomNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const config = useFrameworkConfig();

  const navLabel = (id: string, fallback: string) =>
    config.navigation.find((item) => item.id === id)?.label ?? fallback;

  const items = [
    { id: 'home', label: navLabel('home', '首页'), icon: Home, path: '/' },
    { id: 'spaces', label: navLabel('spaces', config.labels.spaceLabel), icon: Layers, path: '/spaces' },
    ...(config.features.ideasEnabled
      ? [{ id: 'ideas', label: navLabel('ideas', config.labels.ideaLabel), icon: Lightbulb, path: '/ideas' }]
      : []),
    { id: 'me', label: navLabel('me', '我的'), icon: User, path: '/me' },
  ];

  const currentRoute =
    location.pathname === '/'
      ? 'home'
      : location.pathname.startsWith('/spaces') ||
          location.pathname.startsWith('/space/') ||
          location.pathname.startsWith('/entry/')
        ? 'spaces'
        : location.pathname.startsWith('/ideas')
          ? 'ideas'
          : location.pathname === '/me'
            ? 'me'
            : 'home';

  return (
    <nav
      aria-label="底部导航"
      className="fixed bottom-0 left-0 right-0 z-50 flex h-bottom-nav-h items-center justify-around border-t border-border-light bg-white/98 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl ux-hairline md:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = currentRoute === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.path)}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'ux-btn-squish flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-lg px-3 py-1',
              active ? 'text-sage' : 'text-ink-muted',
            )}
          >
            <Icon size={20} strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
            <span className={cn('text-[11px]', active && 'font-semibold')}>
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
