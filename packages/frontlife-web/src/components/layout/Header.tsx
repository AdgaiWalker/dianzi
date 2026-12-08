import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import { Bell, PenLine, Search } from 'lucide-react';
import { getErrorMessage } from '@dianzi/shared';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';
import { useUIStore } from '@/store/useUIStore';
import { useUserStore } from '@/store/useUserStore';

const tabs = [
  { id: 'home', label: '首页', path: '/' },
  { id: 'explore', label: '探索', path: '/explore' },
  { id: 'me', label: '我的', path: '/me' },
];

export default function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const userName = useUserStore((s) => s.userName);
  const token = useUserStore((s) => s.token);
  const canPost = useUserStore((s) => s.permissions.canPost);
  const notifications = useUIStore((s) => s.notifications);
  const setNotifications = useUIStore((s) => s.setNotifications);
  const markNotificationRead = useUIStore((s) => s.markNotificationRead);
  const resetNotifications = useUIStore((s) => s.resetNotifications);
  const setShowSearch = useUIStore((s) => s.setShowSearch);
  const [open, setOpen] = useState(false);
  const [notificationError, setNotificationError] = useState('');

  const currentRoute =
    location.pathname === '/'
      ? 'home'
      : location.pathname.startsWith('/explore') || location.pathname.startsWith('/space')
        ? 'explore'
        : location.pathname === '/me'
          ? 'me'
          : 'home';

  const refreshNotifications = useCallback(() => {
    if (!token) {
      resetNotifications();
      setNotificationError('');
      return;
    }

    setNotificationError('');
    api
      .getNotifications()
      .then((result) => setNotifications(result.notifications))
      .catch((err) => {
        setNotificationError(getErrorMessage(err, '通知加载失败，请稍后重试。'));
      });
  }, [resetNotifications, setNotifications, token]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications]);

  const unreadCount = notifications.filter((item) => !item.isRead).length;

  return (
    <header className="fixed top-0 left-0 right-0 z-50 border-b border-border-light bg-white/95 backdrop-blur-xl ux-hairline">
      <nav aria-label="主导航" className="mx-auto flex h-nav-h max-w-content-max items-center justify-between px-4 sm:px-6">
        <Link
          to="/"
          className="ux-btn-squish inline-flex min-h-9 items-center gap-2 rounded-lg px-1"
        >
          <svg className="h-6 w-6 shrink-0" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <defs>
              <linearGradient id="header-orbit-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#C7C4E6" stopOpacity={0.1} />
                <stop offset="100%" stopColor="#C7C4E6" stopOpacity={1} />
              </linearGradient>
            </defs>
            <path d="M 38 42 C 45 15, 72 25, 72 72" stroke="url(#header-orbit-grad)" strokeWidth="4.5" strokeLinecap="round" />
            <circle cx="32" cy="50" r="12" fill="#111111" />
            <circle cx="72" cy="72" r="6" fill="#C7C4E6" />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight text-ink sm:text-xl">点子 DIANZI</span>
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {tabs.map((t) => (
            <Link
              key={t.id}
              to={t.path}
              aria-current={currentRoute === t.id ? 'page' : undefined}
              className={cn(
                'ux-paint-transition inline-flex min-h-9 items-center rounded-lg px-3.5 py-1.5 text-sm font-medium',
                currentRoute === t.id
                  ? 'bg-sage-light font-semibold text-sage'
                  : 'text-ink-muted hover:bg-bg-subtle hover:text-ink',
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            className="ux-btn-squish flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-bg-subtle hover:text-sage"
            aria-label="搜索"
          >
            <Search size={17} aria-hidden="true" />
          </button>
          {token && canPost && (
            <button
              type="button"
              onClick={() => navigate('/?write=1')}
              className="ux-btn-squish hidden min-h-9 items-center gap-1.5 rounded-lg bg-sage px-3 py-1.5 text-sm font-medium text-white hover:bg-sage-dark md:flex"
            >
              <PenLine size={15} aria-hidden="true" />
              写点什么
            </button>
          )}
          {token && (
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                aria-label={unreadCount > 0 ? `通知，${unreadCount} 条未读` : '通知'}
                className="ux-btn-squish relative flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-bg-subtle hover:text-sage"
              >
                <Bell size={17} aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    className="ux-tabular absolute -right-0.5 -top-0.5 rounded-full bg-rose-custom px-1.5 text-[10px] font-semibold text-white"
                    data-tabular="true"
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
              {open && (
                <div className="ux-popover absolute right-0 top-11 w-72 bg-white p-3">
                  {notificationError && (
                    <div className="rounded-lg bg-rose-light px-3 py-2 text-sm leading-6 text-rose-custom">
                      {notificationError}
                      <button
                        type="button"
                        onClick={refreshNotifications}
                        className="ux-btn-squish mt-2 block min-h-9 font-semibold"
                      >
                        重试
                      </button>
                    </div>
                  )}
                  {notifications.length === 0 && <div className="px-2 py-4 text-sm text-ink-muted">暂无通知</div>}
                  {notifications.slice(0, 5).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={async () => {
                        setNotificationError('');
                        try {
                          await api.markNotificationRead(item.id);
                          markNotificationRead(item.id);
                        } catch (err) {
                          setNotificationError(getErrorMessage(err, '通知标记已读失败，请稍后重试。'));
                        }
                      }}
                      className="ux-paint-transition block min-h-10 w-full rounded-lg px-3 py-2 text-left hover:bg-bg-subtle"
                    >
                      <div className="text-sm font-medium text-ink">{item.title}</div>
                      <div className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{item.content}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => navigate(token ? '/me' : '/login')}
            aria-label={token ? `${userName ?? '我的'}主页` : '登录'}
            className="ux-btn-squish flex h-9 w-9 items-center justify-center rounded-full bg-sage text-xs font-semibold text-white"
          >
            {userName?.[0] ?? '登'}
          </button>
        </div>
      </nav>
    </header>
  );
}
