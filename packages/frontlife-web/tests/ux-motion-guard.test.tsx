import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UX_BACKGROUND_SYNC_EVENT, UX_PROMPT_NEGATIVE_GUARDRAIL } from '@dianzi/shared';
import App from '../src/App';
import { FeedSkeletonList } from '../src/components/FeedSkeleton';
import { aiSearch, sanitizeMessages } from '../src/services/AIService';
import { useUIStore } from '../src/store/useUIStore';
import { useUserStore } from '../src/store/useUserStore';

const apiMock = vi.hoisted(() => {
  const mock = {
    getFeed: vi.fn(),
    listSpaces: vi.fn(),
    getSpace: vi.fn(),
    search: vi.fn(),
    getArticle: vi.fn(),
    getSpacePosts: vi.fn(),
    recordSearchLog: vi.fn(),
    searchAiStream: vi.fn(),
    getPermissions: vi.fn(),
    createPost: vi.fn(),
    getNotifications: vi.fn(),
    getIdentityMe: vi.fn(),
    listLegalDocuments: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    generateArticleDraft: vi.fn(),
    createArticle: vi.fn(),
  };

  const ns = new Proxy({} as Record<string, unknown>, {
    get: (_target, prop: string) => (mock as Record<string, unknown>)[prop],
  });

  return { mock, ns };
});

vi.mock('@/services/api', () => ({
  api: apiMock.mock,
  initApi: () => {},
  spacesApi: apiMock.ns,
  articlesApi: apiMock.ns,
  postsApi: apiMock.ns,
  feedApi: apiMock.ns,
  searchApi: apiMock.ns,
  profileApi: apiMock.ns,
  favoritesApi: apiMock.ns,
  moderationApi: apiMock.ns,
  complianceApi: apiMock.ns,
  platformApi: apiMock.ns,
  notificationApi: apiMock.ns,
  identityApi: apiMock.ns,
}));

function renderRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe('frontlife minimal-ux-motion-guard invariants (TB-01..TB-07)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    apiMock.mock.getFeed.mockResolvedValue({
      items: [
        {
          id: 'feed-1',
          type: 'article',
          createdAt: '2026-04-22T00:00:00.000Z',
          articleId: 'campus-a1',
          spaceId: 'food',
          title: '二食堂麻辣烫实测',
          summary: '人均 15 元',
          actorName: '盘根编辑',
          helpfulCount: 34,
        },
      ],
      hasMore: false,
    });
    apiMock.mock.listSpaces.mockResolvedValue({
      spaces: [
        {
          id: 'food',
          slug: 'food',
          title: '校园美食地图',
          description: '吃遍每一食堂',
          iconName: 'Utensils',
          category: 'food',
          articleCount: 1,
          helpfulCount: 34,
          favoriteCount: 10,
          recentActiveAt: '2026-04-22T00:00:00.000Z',
          maintainer: { id: 'u1', name: '盘根编辑' },
        },
      ],
    });
    apiMock.mock.getPermissions.mockResolvedValue({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });
    apiMock.mock.getNotifications.mockResolvedValue({ notifications: [] });
    apiMock.mock.getIdentityMe.mockResolvedValue({
      user: {
        id: '1',
        username: 'zhang',
        email: 'zhang@example.com',
        name: '张同学',
        role: 'user',
        site: 'cn',
        emailVerified: false,
      },
    });
    apiMock.mock.recordSearchLog.mockResolvedValue({ log: { id: 'log-1' } });
    apiMock.mock.search.mockResolvedValue({ articles: [], posts: [], spaces: [] });
    apiMock.mock.searchAiStream.mockResolvedValue(undefined);
    apiMock.mock.listLegalDocuments.mockResolvedValue({ items: [] });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    useUserStore.getState().logout();
    useUIStore.getState().resetNotifications();
    useUIStore.getState().clearSessionExpired();
  });

  it('keeps rest state free of static tutorial banners, enables primary CTA, and reveals onboarding hint only on demand (TB-01, TB-02, TB-03, TB-04)', async () => {
    const { container } = renderRoute('/');

    expect(await screen.findByText('二食堂麻辣烫实测')).toBeInTheDocument();

    // TB-01: borderless primary stage shell
    expect(container.querySelector('.frontlife-stage.stage-shell')).not.toBeNull();

    // TB-02: no static tutorial banner at rest; onboarding hint & checkup drawer strictly hidden
    const hint = container.querySelector('#frontlife-onboarding-hint') as HTMLElement;
    const checkup = container.querySelector('#frontlife-checkup-drawer') as HTMLElement;
    expect(hint).not.toBeNull();
    expect(hint.hidden).toBe(true);
    expect(checkup).not.toBeNull();
    expect(checkup.hidden).toBe(true);

    // TB-03: primary CTA is enabled at rest
    const submitBtn = container.querySelector('#frontlife-search-submit') as HTMLButtonElement;
    expect(submitBtn).not.toBeNull();
    expect(submitBtn.disabled).toBe(false);
    expect(submitBtn.classList.contains('ux-btn-squish')).toBe(true);

    // TB-04: novalidate form focuses first missing input with aria-invalid + aria-describedby and reveals hint on demand
    const form = container.querySelector('#frontlife-search-form') as HTMLFormElement;
    const input = container.querySelector('#frontlife-search-input') as HTMLInputElement;
    expect(form.noValidate).toBe(true);

    fireEvent.click(submitBtn);

    expect(hint.hidden).toBe(false);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('frontlife-onboarding-hint');
    expect(document.activeElement).toBe(input);

    // On-demand checkup drawer reveals Chinese checkup report when triggered
    fireEvent.click(screen.getByRole('button', { name: '体验体检' }));
    expect(checkup.hidden).toBe(false);
    expect(checkup.textContent).toContain('交互体检单');

    // Zero emojis across rendered UI
    const emojiRe = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u26FF]/;
    expect(emojiRe.test(container.textContent ?? '')).toBe(false);
  });

  it('blocks premature WebKit 500ms IME Enter confirmation on primary search input while allowing subsequent Enter', async () => {
    const { container } = renderRoute('/');
    await screen.findByText('二食堂麻辣烫实测');

    const input = container.querySelector('#frontlife-search-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '食堂' } });

    fireEvent.compositionStart(input);
    fireEvent.compositionEnd(input);

    const imeEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(imeEnter);
    expect(imeEnter.defaultPrevented).toBe(true);

    const secondEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(secondEnter);
    expect(secondEnter.defaultPrevented).toBe(false);
  });

  it('pins user-edited dirty inputs against ux:background-sync clobbering (TB-06)', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '张同学');
    useUserStore.getState().setPermissions({ canPost: true, canWrite: false, canCreateSpace: false });

    const { container } = renderRoute('/?write=1');
    await screen.findByText('二食堂麻辣烫实测');

    const searchInput = container.querySelector('#frontlife-search-input') as HTMLInputElement;
    const composerInput = container.querySelector('#frontlife-composer-input') as HTMLTextAreaElement;
    expect(searchInput).not.toBeNull();
    expect(composerInput).not.toBeNull();

    // Mirror ux_probe.js dirty_input_pinned probe sequence
    searchInput.value = '203.0.113.199';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    composerInput.value = '手改草稿内容不应被覆盖';
    composerInput.dispatchEvent(new Event('input', { bubbles: true }));

    expect(searchInput.getAttribute('data-user-dirty')).toBe('true');
    expect(composerInput.getAttribute('data-user-dirty')).toBe('true');

    window.dispatchEvent(new CustomEvent(UX_BACKGROUND_SYNC_EVENT));

    await waitFor(() => {
      expect(searchInput.value).toBe('203.0.113.199');
      expect(composerInput.value).toBe('手改草稿内容不应被覆盖');
    });
  });

  it('validates login form via novalidate and focuses first missing field without disabling submit button (TB-03, TB-04)', async () => {
    const { container } = renderRoute('/login');

    const form = await waitFor(() => {
      const found = container.querySelector('#frontlife-login-form') as HTMLFormElement | null;
      expect(found).not.toBeNull();
      return found!;
    });
    expect(form.noValidate).toBe(true);

    const usernameInput = container.querySelector('#frontlife-username') as HTMLInputElement;
    const submitBtn = container.querySelector('#frontlife-login-submit') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);

    fireEvent.change(usernameInput, { target: { value: '' } });
    fireEvent.click(submitBtn);

    expect(usernameInput.getAttribute('aria-invalid')).toBe('true');
    expect(usernameInput.getAttribute('aria-describedby')).toBe('frontlife-login-error');
    expect(document.activeElement).toBe(usernameInput);
    expect(screen.getByText('请输入用户名。')).toBeInTheDocument();
  });

  it('enforces prompt_guard negative guardrail and credential redaction in DOM and AIService (TB-05)', async () => {
    const { container } = renderRoute('/');
    await screen.findByText('二食堂麻辣烫实测');

    const promptNode = container.querySelector('#ai-prompt-text') as HTMLElement;
    expect(promptNode).not.toBeNull();
    expect(promptNode.textContent).toContain(UX_PROMPT_NEGATIVE_GUARDRAIL);

    // Inject synthetic secret into search query and verify #ai-prompt-text redacts it
    const searchInput = container.querySelector('#frontlife-search-input') as HTMLInputElement;
    const fakeSecret = 'sk-proj-TestSecretToken1234567890abcd';
    fireEvent.change(searchInput, { target: { value: `排查 ${fakeSecret}` } });
    expect(promptNode.textContent).not.toContain(fakeSecret);
    expect(promptNode.textContent).toContain('[REDACTED_API_KEY]');

    // AIService sanitizeMessages & aiSearch forward AbortSignal and redact secrets
    const sanitized = sanitizeMessages([{ role: 'user', content: `password=MySecret99 ${fakeSecret}` }]);
    expect(sanitized[0]?.role).toBe('system');
    expect(sanitized[0]?.content).toContain(UX_PROMPT_NEGATIVE_GUARDRAIL);
    expect(JSON.stringify(sanitized)).not.toContain('MySecret99');
    expect(JSON.stringify(sanitized)).not.toContain(fakeSecret);

    const controller = new AbortController();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: '安全回答' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const aiRes = await aiSearch(`查询 ${fakeSecret}`, undefined, { signal: controller.signal });
    expect(aiRes.answer).toBe('安全回答');
    const [, reqInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(reqInit.signal).toBe(controller.signal);
    expect(String(reqInit.body)).not.toContain(fakeSecret);
    expect(String(reqInit.body)).toContain(UX_PROMPT_NEGATIVE_GUARDRAIL);
  });

  it('cancels AI fallback streaming immediately on demand in SearchResultPage', async () => {
    let emitDelta: ((delta: string) => void) | null = null;
    apiMock.mock.searchAiStream.mockImplementationOnce((_q: string, onDelta: (delta: string) => void) => {
      emitDelta = onDelta;
      return new Promise(() => {});
    });

    renderRoute('/search?q=夜宵摊位置');

    const cancelBtn = await screen.findByRole('button', { name: '停止生成' });
    fireEvent.click(cancelBtn);

    expect(screen.queryByRole('button', { name: '停止生成' })).not.toBeInTheDocument();
    expect(screen.getByText(/已取消 AI 生成/)).toBeInTheDocument();

    // Late deltas arriving after abort must be ignored
    emitDelta?.('被丢弃的残留片段');
    expect(screen.queryByText(/被丢弃的残留片段/)).not.toBeInTheDocument();
  });

  it('renders ground-truth .ux-skeleton elements without animate-pulse', () => {
    const { container } = render(<FeedSkeletonList count={2} />);
    const skeletons = container.querySelectorAll('.ux-skeleton[data-motion="wave"]');
    expect(skeletons.length).toBeGreaterThanOrEqual(8);
    expect(container.querySelector('.animate-pulse')).toBeNull();
  });
});
