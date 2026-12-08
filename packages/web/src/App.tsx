import { Suspense, lazy, useCallback, useEffect, type ReactElement } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { DEFAULT_FRAMEWORK_CONFIG } from '@dianzi/shared';
import ErrorBoundary from './components/ErrorBoundary';
import { LoadingState } from './components/LoadingState';
import PageLayout from './components/layout/PageLayout';
import SearchOverlay from './components/SearchOverlay';
import { api, initApi } from './services/api';
import { FrameworkProvider } from './store/useFrameworkStore';
import { useUserStore } from './store/useUserStore';
import HomePage from './pages/HomePage';

initApi(() => useUserStore.getState().token);

const SearchResultPage = lazy(() => import('./pages/SearchResultPage'));
const ExplorePage = lazy(() => import('./pages/ExplorePage'));
const SpacePage = lazy(() => import('./pages/SpacePage'));
const ArticlePage = lazy(() => import('./pages/ArticlePage'));
const IdeasPage = lazy(() => import('./pages/IdeasPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const LegalDocumentPage = lazy(() => import('./pages/LegalDocumentPage'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function page(element: ReactElement) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<LoadingState label="正在加载页面..." />}>{element}</Suspense>
    </ErrorBoundary>
  );
}

export default function App() {
  const token = useUserStore((state) => state.token);
  const setIdentityUser = useUserStore((state) => state.setIdentityUser);
  const setPermissions = useUserStore((state) => state.setPermissions);

  useEffect(() => {
    if (token) {
      api
        .getIdentityMe()
        .then((result) => setIdentityUser(result.user))
        .catch(() => undefined);
    } else {
      setIdentityUser(null);
    }

    api
      .getPermissions()
      .then(setPermissions)
      .catch(() => undefined);
  }, [setIdentityUser, setPermissions, token]);

  const loadConfig = useCallback(
    () =>
      typeof api.getConfig === 'function'
        ? api.getConfig()
        : Promise.resolve(DEFAULT_FRAMEWORK_CONFIG),
    [],
  );

  return (
    <FrameworkProvider loadConfig={loadConfig}>
      <ScrollToTop />
      <SearchOverlay />
      <PageLayout>
        <Routes>
          <Route
            path="/"
            element={
              <ErrorBoundary>
                <HomePage />
              </ErrorBoundary>
            }
          />
          <Route path="/search" element={page(<SearchResultPage />)} />
          <Route path="/spaces" element={page(<ExplorePage />)} />
          <Route path="/explore" element={<Navigate to="/spaces" replace />} />
          <Route path="/space/:id" element={page(<SpacePage />)} />
          <Route path="/entry/:id" element={page(<ArticlePage />)} />
          <Route path="/article/:id" element={page(<ArticlePage />)} />
          <Route path="/ideas" element={page(<IdeasPage />)} />
          <Route path="/me" element={page(<ProfilePage />)} />
          <Route path="/login" element={page(<LoginPage />)} />
          <Route path="/legal/terms" element={page(<LegalDocumentPage type="terms" />)} />
          <Route path="/legal/privacy" element={page(<LegalDocumentPage type="privacy" />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </PageLayout>
    </FrameworkProvider>
  );
}
