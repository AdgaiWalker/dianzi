import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  bindDirtyInputGuard,
  createImeEnterGuard,
  getErrorMessage,
  isUserDirty,
  resolveFieldValue,
  UX_BACKGROUND_SYNC_EVENT,
  type LegalDocumentRecord,
} from '@dianzi/shared';
import { ArrowLeft, CheckCircle, FileText, Lock, Mail, User } from 'lucide-react';
import { api } from '@/services/api';
import {
  consumeSessionReason,
  SESSION_EXPIRED_MESSAGE,
  SESSION_EXPIRED_REASON,
} from '@/services/authSession';
import { webEpisodeLogger } from '@/services/uxGuard';
import { useFrameworkConfig } from '@/store/useFrameworkStore';
import { useUIStore } from '@/store/useUIStore';
import { useUserStore } from '@/store/useUserStore';
import { cn } from '@/lib/utils';

type Mode = 'login' | 'register' | 'reset-request' | 'reset-confirm';

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const config = useFrameworkConfig();
  const setToken = useUserStore((state) => state.setToken);
  const setIdentityUser = useUserStore((state) => state.setIdentityUser);
  const setPermissions = useUserStore((state) => state.setPermissions);
  const clearSessionExpired = useUIStore((state) => state.clearSessionExpired);
  const [mode, setMode] = useState<Mode>(() => {
    const resetToken = searchParams.get('token');
    return resetToken ? 'reset-confirm' : 'login';
  });
  const [username, setUsername] = useState('member');
  const [email, setEmail] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [password, setPassword] = useState('password');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [legalDocuments, setLegalDocuments] = useState<LegalDocumentRecord[]>([]);
  const [legalLoading, setLegalLoading] = useState(false);
  const [legalError, setLegalError] = useState('');
  const [error, setError] = useState('');
  const [invalidField, setInvalidField] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const resetEmailRef = useRef<HTMLInputElement>(null);
  const newPasswordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const usernameValRef = useRef(username);
  const imeGuardRef = useRef(createImeEnterGuard());

  useEffect(() => {
    usernameValRef.current = username;
  }, [username]);

  useEffect(() => {
    return bindDirtyInputGuard(usernameRef.current, (nextVal) => {
      usernameValRef.current = nextVal;
      setUsername(nextVal);
    });
  }, [mode]);

  useEffect(() => {
    const handleSync = () => {
      const el = usernameRef.current;
      if (!el) return;
      const next = resolveFieldValue({
        userValue: el.value,
        dirty: isUserDirty(el),
        incomingValue: usernameValRef.current,
        fallback: 'member',
      });
      if (next !== usernameValRef.current) {
        usernameValRef.current = next;
        setUsername(next);
      }
    };
    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
  }, []);

  useEffect(() => {
    const persistedReason = consumeSessionReason();
    const reason = searchParams.get('reason') || persistedReason;
    if (reason === SESSION_EXPIRED_REASON) {
      setError(SESSION_EXPIRED_MESSAGE);
      clearSessionExpired();
    }
  }, [clearSessionExpired, searchParams]);

  useEffect(() => {
    if (mode !== 'register' || legalDocuments.length > 0) return;

    let active = true;
    setLegalLoading(true);
    setLegalError('');

    api
      .listLegalDocuments()
      .then((result) => {
        if (active) setLegalDocuments(result.items);
      })
      .catch((err) => {
        if (active) setLegalError(getErrorMessage(err, '协议加载失败，请稍后重试。'));
      })
      .finally(() => {
        if (active) setLegalLoading(false);
      });

    return () => {
      active = false;
    };
  }, [legalDocuments.length, mode]);

  const flagMissing = (fieldId: string, msg: string, el: HTMLInputElement | null) => {
    setInvalidField(fieldId);
    setError(msg);
    el?.focus();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setInvalidField(null);
    setSuccessMessage('');

    if (mode === 'reset-request') {
      if (!resetEmail.trim()) {
        flagMissing('web-reset-email', '请输入邮箱。', resetEmailRef.current);
        return;
      }
      setSubmitting(true);
      try {
        await api.requestPasswordReset({ email: resetEmail.trim() });
        setSuccessMessage('如果该账号存在，重置链接已发送到邮箱。请查收邮件。');
      } catch (err) {
        setError(getErrorMessage(err, '请求失败，请稍后重试。'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'reset-confirm') {
      const resetToken = searchParams.get('token');
      if (!resetToken) {
        setError('重置链接无效。');
        return;
      }
      if (!newPassword || newPassword.length < 6) {
        flagMissing('web-new-password', '新密码至少需要 6 个字符。', newPasswordRef.current);
        return;
      }
      if (newPassword !== confirmPassword) {
        flagMissing('web-confirm-password', '两次输入的密码不一致。', confirmPasswordRef.current);
        return;
      }
      setSubmitting(true);
      try {
        await api.confirmPasswordReset({ token: resetToken, password: newPassword });
        setSuccessMessage('密码重置成功。请使用新密码登录。');
        setTimeout(() => {
          setMode('login');
          setSuccessMessage('');
        }, 2000);
      } catch (err) {
        setError(getErrorMessage(err, '重置失败，请稍后重试。'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!username.trim()) {
      flagMissing('web-username', '请输入用户名。', usernameRef.current);
      return;
    }

    if (!password) {
      flagMissing('web-password', '请输入密码。', passwordRef.current);
      return;
    }

    const latestConsentVersion = getLatestConsentVersion(legalDocuments);
    if (mode === 'register' && !consentAccepted) {
      setError('请先阅读并同意用户协议和隐私政策。');
      return;
    }

    if (mode === 'register' && !latestConsentVersion) {
      setError('协议版本暂时不可用，请稍后重试。');
      return;
    }

    setSubmitting(true);
    const startedAt = Date.now();

    try {
      const result =
        mode === 'login'
          ? await api.login({ account: username, password })
          : await api.register({
              username,
              email: email.trim() || undefined,
              password,
              consentVersion: latestConsentVersion ?? undefined,
            });

      setToken(result.token);
      const identity = await api.getIdentityMe();
      setIdentityUser(identity.user);
      const permissions = await api.getPermissions();
      setPermissions(permissions);
      clearSessionExpired();
      webEpisodeLogger.record({
        action: `web_${mode}`,
        tier: 'L2',
        outcome: 'completed',
        durationMs: Date.now() - startedAt,
      });
      navigate('/me');
    } catch (err) {
      webEpisodeLogger.record({
        action: `web_${mode}`,
        tier: 'L2',
        outcome: 'abandoned',
        durationMs: Date.now() - startedAt,
      });
      setError(getErrorMessage(err, '登录失败'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleImeKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && imeGuardRef.current.shouldBlockEnter(event)) {
      event.preventDefault();
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-var(--nav-h))] max-w-[420px] items-center px-5 py-10">
      <form id="web-login-form" noValidate onSubmit={submit} className="stage-shell w-full">
        <div className="mb-7">
          <p className="text-xs font-semibold tracking-[0.2em] text-sage">{config.brand.name}</p>
          <h1 className="mt-2 font-display text-[28px] font-bold text-ink">
            {mode === 'login'
              ? `登录 ${config.brand.shortName}`
              : mode === 'register'
                ? `注册 ${config.brand.shortName}`
                : mode === 'reset-request'
                  ? '找回密码'
                  : '重置密码'}
          </h1>
        </div>

        {mode === 'reset-request' && (
          <label className="mb-4 block" htmlFor="web-reset-email">
            <span className="mb-1.5 block text-sm font-medium text-ink-secondary">邮箱</span>
            <div
              className="ux-single-stroke ux-focus-shell flex h-11 items-center gap-2 bg-bg-subtle px-3"
              data-ux-single-stroke="true"
            >
              <Mail size={16} className="text-ink-muted" aria-hidden="true" />
              <input
                ref={resetEmailRef}
                id="web-reset-email"
                name="email"
                type="email"
                required
                value={resetEmail}
                onChange={(event) => {
                  setResetEmail(event.target.value);
                  if (invalidField === 'web-reset-email') setInvalidField(null);
                }}
                onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
                onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
                onKeyDown={handleImeKeyDown}
                aria-invalid={invalidField === 'web-reset-email' ? 'true' : 'false'}
                aria-describedby={invalidField === 'web-reset-email' ? 'web-login-error' : undefined}
                className="h-full flex-1 bg-transparent text-sm outline-none"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
          </label>
        )}

        {mode === 'reset-confirm' && (
          <>
            <label className="mb-4 block" htmlFor="web-new-password">
              <span className="mb-1.5 block text-sm font-medium text-ink-secondary">新密码</span>
              <div
                className="ux-single-stroke ux-focus-shell flex h-11 items-center gap-2 bg-bg-subtle px-3"
                data-ux-single-stroke="true"
              >
                <Lock size={16} className="text-ink-muted" aria-hidden="true" />
                <input
                  ref={newPasswordRef}
                  id="web-new-password"
                  name="newPassword"
                  required
                  value={newPassword}
                  onChange={(event) => {
                    setNewPassword(event.target.value);
                    if (invalidField === 'web-new-password') setInvalidField(null);
                  }}
                  aria-invalid={invalidField === 'web-new-password' ? 'true' : 'false'}
                  aria-describedby={invalidField === 'web-new-password' ? 'web-login-error' : undefined}
                  type="password"
                  className="h-full flex-1 bg-transparent text-sm outline-none"
                  autoComplete="new-password"
                />
              </div>
            </label>
            <label className="mb-4 block" htmlFor="web-confirm-password">
              <span className="mb-1.5 block text-sm font-medium text-ink-secondary">确认新密码</span>
              <div
                className="ux-single-stroke ux-focus-shell flex h-11 items-center gap-2 bg-bg-subtle px-3"
                data-ux-single-stroke="true"
              >
                <Lock size={16} className="text-ink-muted" aria-hidden="true" />
                <input
                  ref={confirmPasswordRef}
                  id="web-confirm-password"
                  name="confirmPassword"
                  required
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (invalidField === 'web-confirm-password') setInvalidField(null);
                  }}
                  aria-invalid={invalidField === 'web-confirm-password' ? 'true' : 'false'}
                  aria-describedby={invalidField === 'web-confirm-password' ? 'web-login-error' : undefined}
                  type="password"
                  className="h-full flex-1 bg-transparent text-sm outline-none"
                  autoComplete="new-password"
                />
              </div>
            </label>
          </>
        )}

        {mode === 'login' || mode === 'register' ? (
          <>
            <label className="mb-4 block" htmlFor="web-username">
              <span className="mb-1.5 block text-sm font-medium text-ink-secondary">
                {mode === 'login' ? '用户名或邮箱' : '用户名'}
              </span>
              <div
                className="ux-single-stroke ux-focus-shell flex h-11 items-center gap-2 bg-bg-subtle px-3"
                data-ux-single-stroke="true"
              >
                <User size={16} className="text-ink-muted" aria-hidden="true" />
                <input
                  ref={usernameRef}
                  id="web-username"
                  name="username"
                  required
                  value={username}
                  onChange={(event) => {
                    usernameValRef.current = event.target.value;
                    setUsername(event.target.value);
                    if (invalidField === 'web-username') setInvalidField(null);
                  }}
                  onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
                  onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
                  onKeyDown={handleImeKeyDown}
                  aria-invalid={invalidField === 'web-username' ? 'true' : 'false'}
                  aria-describedby={invalidField === 'web-username' ? 'web-login-error' : undefined}
                  className="h-full flex-1 bg-transparent text-sm outline-none"
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
            </label>

            {mode === 'register' && (
              <label className="mb-4 block" htmlFor="web-email">
                <span className="mb-1.5 block text-sm font-medium text-ink-secondary">邮箱（可选）</span>
                <div
                  className="ux-single-stroke ux-focus-shell flex h-11 items-center gap-2 bg-bg-subtle px-3"
                  data-ux-single-stroke="true"
                >
                  <Mail size={16} className="text-ink-muted" aria-hidden="true" />
                  <input
                    id="web-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
                    onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
                    onKeyDown={handleImeKeyDown}
                    className="h-full flex-1 bg-transparent text-sm outline-none"
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </div>
              </label>
            )}

            <label className="mb-4 block" htmlFor="web-password">
              <span className="mb-1.5 block text-sm font-medium text-ink-secondary">密码</span>
              <div
                className="ux-single-stroke ux-focus-shell flex h-11 items-center gap-2 bg-bg-subtle px-3"
                data-ux-single-stroke="true"
              >
                <Lock size={16} className="text-ink-muted" aria-hidden="true" />
                <input
                  ref={passwordRef}
                  id="web-password"
                  name="password"
                  required
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (invalidField === 'web-password') setInvalidField(null);
                  }}
                  aria-invalid={invalidField === 'web-password' ? 'true' : 'false'}
                  aria-describedby={invalidField === 'web-password' ? 'web-login-error' : undefined}
                  type="password"
                  className="h-full flex-1 bg-transparent text-sm outline-none"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
              </div>
            </label>

            {mode === 'login' && (
              <div className="mb-4 text-right">
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset-request');
                    setError('');
                    setInvalidField(null);
                    setSuccessMessage('');
                  }}
                  className="ux-paint-transition inline-flex min-h-9 items-center px-1 text-sm text-sage hover:text-sage-dark"
                >
                  忘记密码？
                </button>
              </div>
            )}

            {mode === 'register' && (
              <div className="mb-4 rounded-xl bg-bg-subtle px-3.5 py-3">
                <label className="flex items-start gap-3 text-sm leading-6 text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(event) => setConsentAccepted(event.target.checked)}
                    className="mt-1 h-4 w-4 accent-sage"
                  />
                  <span>
                    我已阅读并同意
                    <Link to="/legal/terms" className="mx-1 font-semibold text-sage hover:text-sage-dark">
                      用户协议
                    </Link>
                    和
                    <Link to="/legal/privacy" className="mx-1 font-semibold text-sage hover:text-sage-dark">
                      隐私政策
                    </Link>
                    。
                  </span>
                </label>
                <div className="ux-tabular mt-2 flex items-center gap-2 text-xs text-ink-muted" data-tabular="true">
                  {legalLoading ? (
                    <>
                      <FileText size={14} aria-hidden="true" />
                      正在读取协议版本...
                    </>
                  ) : legalError ? (
                    <span className="text-rose-custom">{legalError}</span>
                  ) : (
                    <>
                      <CheckCircle size={14} className="text-sage" aria-hidden="true" />
                      当前协议版本：
                      {getLatestConsentVersion(legalDocuments) ?? '待加载'}
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        ) : null}

        {error && (
          <div
            id="web-login-error"
            role="status"
            aria-live="polite"
            className="missing-guidance mb-4 rounded-lg bg-rose-light px-3 py-2 text-sm text-rose-custom"
          >
            {error}
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 rounded-lg bg-sage-light px-3 py-2 text-sm text-sage-dark"
          >
            {successMessage}
          </div>
        )}

        <button
          id="web-login-submit"
          type="submit"
          aria-busy={submitting}
          className={cn(
            'ux-btn-squish h-11 w-full rounded-lg text-sm font-semibold text-white',
            submitting ? 'bg-ink-faint' : 'bg-sage hover:bg-sage-dark',
          )}
        >
          {submitting
            ? '提交中...'
            : mode === 'login'
              ? '登录'
              : mode === 'register'
                ? '注册'
                : mode === 'reset-request'
                  ? '发送重置链接'
                  : '重置密码'}
        </button>

        <div className="mt-4 flex gap-3">
          {mode === 'reset-request' || mode === 'reset-confirm' ? (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInvalidField(null);
                setSuccessMessage('');
                setNewPassword('');
                setConfirmPassword('');
              }}
              className="ux-paint-transition flex min-h-9 flex-1 items-center justify-center gap-1 text-sm text-ink-muted hover:text-sage"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              返回登录
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError('');
                setInvalidField(null);
                setSuccessMessage('');
              }}
              className="ux-paint-transition min-h-9 w-full text-center text-sm text-ink-muted hover:text-sage"
            >
              {mode === 'login' ? '没有账号？去注册' : '已有账号？去登录'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function getLatestConsentVersion(documents: LegalDocumentRecord[]) {
  const terms = documents.find((item) => item.type === 'terms');
  const privacy = documents.find((item) => item.type === 'privacy');
  return terms?.version ?? privacy?.version ?? null;
}
