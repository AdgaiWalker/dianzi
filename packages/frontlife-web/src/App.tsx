import { Suspense, lazy, useEffect, type ReactElement } from 'react';
import { Navigate, Routes, Route, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import { LoadingState } from './components/LoadingState';
import PageLayout from './components/layout/PageLayout';
import SearchOverlay from './components/SearchOverlay';
import { api, initApi } from './services/api';
import { useUserStore } from './store/useUserStore';
import HomePage from './pages/HomePage';

// 在组件外部初始化 API token 注入，之后每次请求自动从 store 取 token
initApi(() => useUserStore.getState().token);

const SearchResultPage = lazy(() => import('./pages/SearchResultPage'));
const ExplorePage = lazy(() => import('./pages/ExplorePage'));
const SpacePage = lazy(() => import('./pages/SpacePage'));
const ArticlePage = lazy(() => import('./pages/ArticlePage'));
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

  return (
    <>
      <ScrollToTop />
      <SearchOverlay />
      <PageLayout>
        <Routes>
          <Route path="/" element={<ErrorBoundary><HomePage /></ErrorBoundary>} />
          <Route path="/search" element={page(<SearchResultPage />)} />
          <Route path="/explore" element={page(<ExplorePage />)} />
          <Route path="/space/:id" element={page(<SpacePage />)} />
          <Route path="/article/:id" element={page(<ArticlePage />)} />
          <Route path="/me" element={page(<ProfilePage />)} />
          <Route path="/login" element={page(<LoginPage />)} />
          <Route path="/legal/terms" element={page(<LegalDocumentPage type="terms" />)} />
          <Route path="/legal/privacy" element={page(<LegalDocumentPage type="privacy" />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </PageLayout>
    </>
  );
}
