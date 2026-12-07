import { useLocation, useNavigate } from 'react-router-dom';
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
    <nav className="fixed top-0 left-0 right-0 z-50 flex h-nav-h items-center justify-between border-b border-border-light bg-white/95 px-6 backdrop-blur-xl">
      {/* Brand */}
      <button
        onClick={() => navigate('/')}
        className="flex items-center gap-2"
      >
        <svg className="w-6 h-6 shrink-0" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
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
        <span className="font-display text-xl font-bold text-ink tracking-tight">点子 DIANZI</span>
      </button>

      {/* Desktop Tabs */}
      <div className="hidden items-center gap-0.5 md:flex">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => navigate(t.path)}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all duration-200',
              currentRoute === t.id
                ? 'bg-sage-light font-semibold text-sage'
                : 'text-ink-muted hover:bg-bg-subtle hover:text-ink'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Right */}
      <div className="flex items-center gap-2.5">
        <button
          onClick={() => setShowSearch(true)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-bg-subtle hover:text-sage"
          aria-label="搜索"
        >
          <Search size={17} />
        </button>
        {token && canPost && (
          <button
            onClick={() => navigate('/?write=1')}
            className="hidden items-center gap-1.5 rounded-lg bg-sage px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-sage-dark md:flex"
          >
            <PenLine size={15} />
            写点什么
          </button>
        )}
        {token && (
        <div className="relative hidden md:block">
          <button
            onClick={() => setOpen((value) => !value)}
            aria-label={unreadCount > 0 ? `通知，${unreadCount} 条未读` : '通知'}
            className="relative flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-bg-subtle hover:text-sage"
          >
            <Bell size={17} />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-rose-custom px-1.5 text-[10px] font-semibold text-white">
                {unreadCount}
              </span>
            )}
          </button>
          {open && (
            <div className="absolute right-0 top-10 w-72 rounded-2xl border border-border-light bg-white p-3 shadow-lg">
              {notificationError && (
                <div className="rounded-xl bg-rose-light px-3 py-2 text-sm leading-6 text-rose-custom">
                  {notificationError}
                  <button onClick={refreshNotifications} className="mt-2 block font-semibold">
                    重试
                  </button>
                </div>
              )}
              {notifications.length === 0 && <div className="px-2 py-4 text-sm text-ink-muted">暂无通知</div>}
              {notifications.slice(0, 5).map((item) => (
                <button
                  key={item.id}
                  onClick={async () => {
                    setNotificationError('');
                    try {
                      await api.markNotificationRead(item.id);
                      markNotificationRead(item.id);
                    } catch (err) {
                      setNotificationError(getErrorMessage(err, '通知标记已读失败，请稍后重试。'));
                    }
                  }}
                  className="block w-full rounded-xl px-3 py-2 text-left hover:bg-bg-subtle"
                >
                  <div className="text-sm font-medium text-ink">{item.title}</div>
                  <div className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{item.content}</div>
                </button>
              ))}
            </div>
          )}
        </div>
        )}
        <div
          onClick={() => navigate(token ? '/me' : '/login')}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-xs font-semibold text-white"
          style={{ background: '#5B7553' }}
        >
          {userName?.[0] ?? '登'}
        </div>
      </div>
    </nav>
  );
}
