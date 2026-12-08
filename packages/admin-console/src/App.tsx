import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bell,
  ChevronDown,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  LayoutDashboard,
  LogIn,
  LogOut,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import {
  ALL_WORKSPACES_ID,
  DEFAULT_FRAMEWORK_CONFIG,
  DEFAULT_WORKSPACE_ID,
  UX_BACKGROUND_SYNC_EVENT,
  getErrorMessage,
  isWorkspaceId,
  normalizeFrameworkConfig,
  type FrameworkBrandConfig,
  type FrameworkConfig,
  type FrameworkWorkspaceConfig,
  type SiteContext,
  type WorkspaceId,
} from "@dianzi/shared";
import { CheckupDrawer } from "./components/CheckupDrawer";
import { readSession, isAdminRole } from "./lib/session";
import {
  adminEpisodeLogger,
  shouldPreventImeEnter,
  triggerBackgroundSync,
  useDirtyInput,
  useImeGuard,
} from "./lib/ux";
import type { AdminSession } from "./types";
import { getFrameworkConfig, loginAdmin } from "./services/api";

const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const ReviewQueue = lazy(() => import("./pages/ReviewQueue").then((m) => ({ default: m.ReviewQueue })));
const UsersPage = lazy(() => import("./pages/UsersPage").then((m) => ({ default: m.UsersPage })));
const ContentPage = lazy(() => import("./pages/ContentPage").then((m) => ({ default: m.ContentPage })));
const CompliancePage = lazy(() => import("./pages/CompliancePage").then((m) => ({ default: m.CompliancePage })));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })));
const ReviewDetail = lazy(() => import("./pages/ReviewDetail").then((m) => ({ default: m.ReviewDetail })));
const FlagsPage = lazy(() => import("./pages/FlagsPage").then((m) => ({ default: m.FlagsPage })));
const ContentDetailPage = lazy(() => import("./pages/ContentDetailPage").then((m) => ({ default: m.ContentDetailPage })));
const AuditPage = lazy(() => import("./pages/AuditPage").then((m) => ({ default: m.AuditPage })));
const DeliveryPage = lazy(() => import("./pages/DeliveryPage").then((m) => ({ default: m.DeliveryPage })));
const ConfigPage = lazy(() => import("./pages/ConfigPage").then((m) => ({ default: m.ConfigPage })));
const BillingPage = lazy(() => import("./pages/BillingPage").then((m) => ({ default: m.BillingPage })));

const primaryNavItems = [
  { to: "/", label: "总览", icon: LayoutDashboard },
  { to: "/review", label: "审核队列", icon: ShieldCheck },
  { to: "/users", label: "用户管理", icon: Users },
  { to: "/content", label: "内容管理", icon: FileText },
];

const secondaryNavItems = [
  { to: "/compliance", label: "合规处理", icon: UserX },
  { to: "/audit", label: "审计日志", icon: ScrollText },
  { to: "/deliveries", label: "通知投递", icon: Bell },
  { to: "/flags", label: "功能开关", icon: Settings },
  { to: "/config", label: "系统配置", icon: Settings },
  { to: "/analytics", label: "数据中心", icon: BarChart3 },
  { to: "/billing", label: "支付管理", icon: CreditCard },
];

function formatConsoleTitle(brand: FrameworkBrandConfig): string {
  const defaultBrand = DEFAULT_FRAMEWORK_CONFIG.brand;
  if (brand.name && brand.name !== defaultBrand.name) {
    return `${brand.name} 控制台`;
  }
  if (brand.shortName && brand.shortName !== defaultBrand.shortName) {
    return `${brand.shortName}控制台`;
  }
  return "点子框架控制台";
}

function resolveConcreteWorkspaces(
  configured: readonly FrameworkWorkspaceConfig[],
  userSite?: string,
): FrameworkWorkspaceConfig[] {
  const base =
    configured.length > 0
      ? configured.map((ws) => ({ ...ws }))
      : DEFAULT_FRAMEWORK_CONFIG.workspaces.map((ws) => ({ ...ws }));
  if (userSite && isWorkspaceId(userSite) && !base.some((ws) => ws.id === userSite)) {
    base.push({ id: userSite, label: userSite });
  }
  return base;
}

function RouteSkeleton() {
  return (
    <div className="stage-shell mx-auto max-w-6xl space-y-3 py-4" aria-busy="true">
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="ux-skeleton h-12 w-full"
          data-motion="wave"
          style={{ "--ux-skel-i": index } as CSSProperties}
        />
      ))}
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const [session, setSession] = useState<AdminSession | null>(() => readSession());
  const [frameworkConfig, setFrameworkConfig] = useState<FrameworkConfig>(() =>
    normalizeFrameworkConfig(DEFAULT_FRAMEWORK_CONFIG),
  );
  const [site, setSite] = useState<SiteContext>(() => readSession()?.user.site ?? DEFAULT_WORKSPACE_ID);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [checkupOpen, setCheckupOpen] = useState(false);

  const consoleTitle = useMemo(
    () => formatConsoleTitle(frameworkConfig.brand),
    [frameworkConfig.brand],
  );

  useEffect(() => {
    document.title = consoleTitle;
  }, [consoleTitle]);

  const loadFrameworkConfig = useCallback((signal?: AbortSignal) => {
    return getFrameworkConfig(DEFAULT_WORKSPACE_ID, signal)
      .then((nextConfig) => {
        if (signal?.aborted) return;
        setFrameworkConfig(nextConfig);
      })
      .catch((err) => {
        if (signal?.aborted) return;
        void err;
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadFrameworkConfig(controller.signal);

    const handleSync = () => {
      void loadFrameworkConfig();
    };
    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
    return () => {
      controller.abort();
      window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
    };
  }, [loadFrameworkConfig]);

  const saveSession = (nextSession: AdminSession) => {
    setSession(nextSession);
    setSite(nextSession.user.site);
    localStorage.setItem("admin_session", JSON.stringify(nextSession));
  };

  const logout = () => {
    adminEpisodeLogger.record({
      action: "admin_logout",
      tier: "L2",
      outcome: "completed",
      durationMs: 0,
    });
    setSession(null);
    localStorage.removeItem("admin_session");
  };

  if (!session) {
    return <LoginPage onLogin={saveSession} frameworkConfig={frameworkConfig} />;
  }

  const concreteWorkspaces = resolveConcreteWorkspaces(frameworkConfig.workspaces, session.user.site);
  const canSwitchWorkspaces = session.user.role === "admin" && concreteWorkspaces.length > 1;
  const allowedSites: SiteContext[] = canSwitchWorkspaces
    ? [...concreteWorkspaces.map((ws) => ws.id), ALL_WORKSPACES_ID]
    : [session.user.site];
  const effectiveSite = allowedSites.includes(site) ? site : session.user.site;
  const activeWorkspace = concreteWorkspaces.find((ws) => ws.id === effectiveSite);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-line bg-paper px-4 py-6 lg:block">
        <div className="mb-8 flex items-center gap-2.5 px-3">
          <ShieldCheck className="h-6 w-6 shrink-0 text-teal" aria-hidden="true" />
          <span className="truncate text-base font-semibold tracking-tight text-ink">{consoleTitle}</span>
        </div>

        <nav aria-label="主导航" className="space-y-1">
          {primaryNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}

          <div className="pt-3">
            <button
              type="button"
              className="quiet-button ux-btn-squish w-full justify-between"
              aria-expanded={moreOpen}
              aria-controls="admin-secondary-nav"
              onClick={() => setMoreOpen((prev) => !prev)}
            >
              <span>更多</span>
              <ChevronDown
                className={`h-4 w-4 ${moreOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>

            <div id="admin-secondary-nav" hidden={!moreOpen} className="mt-1 space-y-1">
              {secondaryNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
                >
                  <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        </nav>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-neutral-500">工作区</span>
              {canSwitchWorkspaces ? (
                <div
                  id="admin-workspace-switcher"
                  className="segmented ux-single-stroke"
                  data-ux-single-stroke="true"
                  data-workspace-mode="multi"
                  role="group"
                  aria-label="当前工作区"
                >
                  {concreteWorkspaces.map((ws) => (
                    <button
                      key={ws.id}
                      className={`${ws.id === effectiveSite ? "segmented-active" : "segmented-button"} ux-btn-squish`}
                      type="button"
                      aria-pressed={ws.id === effectiveSite}
                      onClick={() => setSite(ws.id)}
                    >
                      {ws.label}
                    </button>
                  ))}
                  <button
                    key={ALL_WORKSPACES_ID}
                    className={`${ALL_WORKSPACES_ID === effectiveSite ? "segmented-active" : "segmented-button"} ux-btn-squish`}
                    type="button"
                    aria-pressed={ALL_WORKSPACES_ID === effectiveSite}
                    onClick={() => setSite(ALL_WORKSPACES_ID)}
                  >
                    全部
                  </button>
                </div>
              ) : (
                <span
                  id="admin-workspace-indicator"
                  data-workspace-mode="single"
                  className="text-sm font-medium text-ink"
                >
                  {activeWorkspace ? `${activeWorkspace.label} (${activeWorkspace.id})` : effectiveSite}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className="px-2 text-xs text-neutral-600">
                {session.user.name} · {session.user.role}
              </span>
              <button
                className="quiet-button ux-btn-squish"
                type="button"
                aria-label="平滑刷新数据"
                onClick={() => triggerBackgroundSync({ source: "header_refresh" })}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                刷新
              </button>
              <button
                className="quiet-button ux-btn-squish"
                type="button"
                aria-label="打开体验体检单"
                onClick={() => setCheckupOpen(true)}
              >
                <Activity className="h-4 w-4" aria-hidden="true" />
                体检
              </button>
              <button className="quiet-button ux-btn-squish" type="button" onClick={logout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                退出
              </button>
            </div>
          </div>

          <nav aria-label="移动端主导航" className="mt-3 flex items-center gap-2 overflow-x-auto lg:hidden">
            {primaryNavItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}
              >
                <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {item.label}
              </NavLink>
            ))}
            <button
              type="button"
              className="mobile-nav-link ux-btn-squish"
              aria-expanded={mobileMoreOpen}
              onClick={() => setMobileMoreOpen((prev) => !prev)}
            >
              更多
              <ChevronDown className={`h-4 w-4 ${mobileMoreOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
          </nav>

          {mobileMoreOpen && (
            <nav aria-label="移动端更多导航" className="mt-2 flex flex-wrap gap-2 lg:hidden">
              {secondaryNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => (isActive ? "mobile-nav-link active" : "mobile-nav-link")}
                  onClick={() => setMobileMoreOpen(false)}
                >
                  <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </NavLink>
              ))}
            </nav>
          )}
        </header>

        <main className="px-4 py-6 md:px-8">
          <Suspense fallback={<RouteSkeleton />}>
            <Routes>
              <Route
                path="/"
                element={<Dashboard site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />}
              />
              <Route
                path="/review"
                element={<ReviewQueue site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />}
              />
              <Route
                path="/review/:id"
                element={<ReviewDetail site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />}
              />
              <Route
                path="/users"
                element={
                  <UsersPage
                    site={effectiveSite}
                    token={session.token}
                    currentUser={session.user}
                    frameworkConfig={frameworkConfig}
                  />
                }
              />
              <Route
                path="/content"
                element={<ContentPage site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />}
              />
              <Route
                path="/content/:id"
                element={
                  <ContentDetailPage site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />
                }
              />
              <Route
                path="/compliance"
                element={
                  <CompliancePage site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />
                }
              />
              <Route
                path="/flags"
                element={<FlagsPage site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />}
              />
              <Route
                path="/audit"
                element={<AuditPage site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />}
              />
              <Route
                path="/deliveries"
                element={<DeliveryPage site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />}
              />
              <Route
                path="/config"
                element={
                  <ConfigPage
                    site={effectiveSite}
                    token={session.token}
                    frameworkConfig={frameworkConfig}
                    onFrameworkConfigChange={setFrameworkConfig}
                  />
                }
              />
              <Route
                path="/analytics"
                element={
                  <AnalyticsPage site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />
                }
              />
              <Route
                path="/billing"
                element={<BillingPage site={effectiveSite} token={session.token} frameworkConfig={frameworkConfig} />}
              />
            </Routes>
          </Suspense>
        </main>
      </div>

      <CheckupDrawer
        open={checkupOpen}
        site={effectiveSite}
        route={location.pathname}
        onClose={() => setCheckupOpen(false)}
      />
    </div>
  );
}

export function LoginPage({
  onLogin,
  frameworkConfig = DEFAULT_FRAMEWORK_CONFIG,
}: {
  onLogin: (session: AdminSession) => void;
  frameworkConfig?: FrameworkConfig;
}) {
  const workspaces = useMemo(
    () =>
      frameworkConfig.workspaces.length > 0
        ? frameworkConfig.workspaces
        : DEFAULT_FRAMEWORK_CONFIG.workspaces,
    [frameworkConfig.workspaces],
  );
  const consoleTitle = useMemo(
    () => formatConsoleTitle(frameworkConfig.brand),
    [frameworkConfig.brand],
  );
  const [selectedSite, setSelectedSite] = useState<WorkspaceId>(
    () => workspaces[0]?.id ?? DEFAULT_WORKSPACE_ID,
  );
  const activeSite: WorkspaceId = workspaces.some((ws) => ws.id === selectedSite)
    ? selectedSite
    : (workspaces[0]?.id ?? DEFAULT_WORKSPACE_ID);
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [checkupOpen, setCheckupOpen] = useState(false);

  const imeGuard = useImeGuard();
  const abortRef = useRef<AbortController | null>(null);
  const usernameRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  const usernameDirty = useDirtyInput(usernameRef, {
    value: account,
    onChange: (nextVal) => {
      setAccount(nextVal);
      if (nextVal.trim()) setUsernameError(null);
    },
    fallback: "",
  });

  const passwordDirty = useDirtyInput(passwordRef, {
    value: password,
    onChange: (nextVal) => {
      setPassword(nextVal);
      if (nextVal) setPasswordError(null);
    },
    fallback: "",
  });

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (shouldPreventImeEnter(imeGuard, event)) {
      event.preventDefault();
    }
  };

  const cancelLogin = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setSubmitError(null);
    adminEpisodeLogger.record({
      action: "admin_login",
      tier: "L2",
      outcome: "cancelled",
      durationMs: 0,
      meta: { workspace: activeSite },
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;

    const startedAt = Date.now();
    const rawAccount = usernameRef.current?.value ?? account;
    const rawPassword = passwordRef.current?.value ?? password;
    if (rawAccount !== account) setAccount(rawAccount);
    if (rawPassword !== password) setPassword(rawPassword);

    const trimmedAccount = rawAccount.trim();
    const nextUsernameError = trimmedAccount ? null : "请输入用户名或邮箱";
    const nextPasswordError = rawPassword ? null : "请输入密码";

    setUsernameError(nextUsernameError);
    setPasswordError(nextPasswordError);
    setSubmitError(null);

    if (nextUsernameError) {
      usernameRef.current?.focus();
      adminEpisodeLogger.record({
        action: "admin_login_missing_field",
        tier: "L0",
        outcome: "recovered",
        durationMs: Math.max(0, Date.now() - startedAt),
        triggers: ["missing_account_focus"],
      });
      return;
    }

    if (nextPasswordError) {
      passwordRef.current?.focus();
      adminEpisodeLogger.record({
        action: "admin_login_missing_field",
        tier: "L0",
        outcome: "recovered",
        durationMs: Math.max(0, Date.now() - startedAt),
        triggers: ["missing_password_focus"],
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);

    try {
      const session = await loginAdmin(trimmedAccount, rawPassword, activeSite, controller.signal);
      if (controller.signal.aborted) return;
      if (!isAdminRole(session.user.role)) {
        setSubmitError("当前账号没有后台访问权限");
        adminEpisodeLogger.record({
          action: "admin_login",
          tier: "L2",
          outcome: "blocked",
          durationMs: Math.max(0, Date.now() - startedAt),
          meta: { workspace: activeSite, reason: "insufficient_role" },
        });
        return;
      }
      adminEpisodeLogger.record({
        action: "admin_login",
        tier: "L2",
        outcome: "direct_hit",
        durationMs: Math.max(0, Date.now() - startedAt),
        defaultAttempt: "password_login",
        meta: { workspace: activeSite },
      });
      usernameDirty.resetDirty();
      passwordDirty.resetDirty();
      onLogin(session);
    } catch (err) {
      if (controller.signal.aborted) return;
      const errText = getErrorMessage(err, "登录失败，请稍后重试");
      setSubmitError(errText);
      adminEpisodeLogger.record({
        action: "admin_login",
        tier: "L2",
        outcome: "abandoned",
        durationMs: Math.max(0, Date.now() - startedAt),
        infraCode: "server_5xx",
        meta: { workspace: activeSite },
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-10 text-ink">
      <div className="w-full max-w-[400px]">
        <form
          id="admin-login-form"
          className="stage-shell login-stage"
          noValidate
          onSubmit={submit}
        >
          <div className="mb-7 flex items-center gap-3">
            <ShieldCheck className="h-7 w-7 shrink-0 text-teal" aria-hidden="true" />
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{consoleTitle}</h1>
          </div>

          <div className="section-divider">
            {workspaces.length > 1 ? (
              <div className="mb-4">
                <label htmlFor="admin-login-workspace" className="block text-sm font-medium text-neutral-700">
                  工作区
                </label>
                <select
                  id="admin-login-workspace"
                  name="workspace"
                  className="select-input mt-1.5 min-h-11 w-full text-base"
                  value={activeSite}
                  onChange={(event) => setSelectedSite(event.target.value)}
                >
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.label} ({ws.id})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div
                id="admin-login-workspace-indicator"
                data-workspace-mode="single"
                className="mb-4 flex items-center justify-between text-xs text-neutral-500"
              >
                <span>工作区</span>
                <span className="font-medium text-ink">
                  {workspaces[0].label} ({workspaces[0].id})
                </span>
              </div>
            )}

            <div className="mb-4">
              <label htmlFor="admin-login-username" className="block text-sm font-medium text-neutral-700">
                用户名或邮箱
              </label>
              <input
                id="admin-login-username"
                ref={usernameRef}
                name="account"
                type="text"
                required
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                className="text-input"
                value={account}
                aria-invalid={usernameError ? "true" : "false"}
                aria-describedby={usernameError ? "admin-login-username-error" : undefined}
                onCompositionStart={imeGuard.onCompositionStart}
                onCompositionEnd={() => imeGuard.onCompositionEnd()}
                onKeyDown={handleInputKeyDown}
                onChange={(event) => {
                  usernameDirty.markDirty();
                  setAccount(event.target.value);
                  if (event.target.value.trim()) setUsernameError(null);
                }}
              />
              {usernameError && (
                <p id="admin-login-username-error" className="error-msg" role="alert">
                  {usernameError}
                </p>
              )}
            </div>

            <div className="mb-5">
              <label htmlFor="admin-login-password" className="block text-sm font-medium text-neutral-700">
                密码
              </label>
              <div
                className="input-shell ux-single-stroke"
                data-ux-single-stroke="true"
                data-invalid={passwordError ? "true" : "false"}
              >
                <input
                  id="admin-login-password"
                  ref={passwordRef}
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  enterKeyHint="done"
                  className="input-shell__field"
                  value={password}
                  aria-invalid={passwordError ? "true" : "false"}
                  aria-describedby={passwordError ? "admin-login-password-error" : undefined}
                  onCompositionStart={imeGuard.onCompositionStart}
                  onCompositionEnd={() => imeGuard.onCompositionEnd()}
                  onKeyDown={handleInputKeyDown}
                  onChange={(event) => {
                    passwordDirty.markDirty();
                    setPassword(event.target.value);
                    if (event.target.value) setPasswordError(null);
                  }}
                />
                {password.length > 0 && (
                  <button
                    type="button"
                    className="input-shell__action ux-btn-squish"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "隐藏密码" : "显示密码"}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
              {passwordError && (
                <p id="admin-login-password-error" className="error-msg" role="alert">
                  {passwordError}
                </p>
              )}
            </div>

            {submitError && (
              <div className="error-line" role="alert">
                {submitError}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                id="admin-login-submit"
                className="primary-button ux-btn-squish w-full"
                type="submit"
                aria-busy={loading}
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {loading ? "正在登录" : "登录后台"}
              </button>

              {loading && (
                <button
                  type="button"
                  className="quiet-button ux-btn-squish w-full"
                  onClick={cancelLogin}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  取消登录
                </button>
              )}
            </div>
          </div>
        </form>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            className="quiet-button ux-btn-squish text-xs"
            onClick={() => setCheckupOpen(true)}
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            运行体检
          </button>
        </div>

        <CheckupDrawer
          open={checkupOpen}
          site={activeSite}
          route="/login"
          lastError={submitError}
          onClose={() => setCheckupOpen(false)}
        />
      </div>
    </main>
  );
}
