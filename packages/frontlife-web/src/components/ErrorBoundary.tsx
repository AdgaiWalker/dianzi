import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[page-error]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-reader-max px-5 py-16">
          <div className="rounded-xl bg-rose-light p-6 text-rose-custom" role="status" aria-live="polite">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-white/80" aria-hidden="true">
              <AlertTriangle size={20} />
            </div>
            <h1 className="font-display text-[22px] font-bold">加载失败</h1>
            <p className="mt-2 text-sm leading-6">
              页面加载时遇到问题。你可以直接刷新重试，或返回首页继续浏览本地内容。
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="ux-btn-squish inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-rose-custom px-4 py-2 text-sm font-semibold text-white"
              >
                <RotateCw size={15} aria-hidden="true" />
                刷新页面
              </button>
              <a
                href="/"
                className="ux-btn-squish inline-flex min-h-10 items-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-rose-custom"
              >
                返回首页
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
