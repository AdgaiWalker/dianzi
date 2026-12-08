import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FRAMEWORK_CONFIG,
  UX_BACKGROUND_SYNC_EVENT,
  UX_PROMPT_NEGATIVE_GUARDRAIL,
} from '@dianzi/shared';
import App from '../src/App';
import { FeedSkeletonList } from '../src/components/FeedSkeleton';
import { aiSearch, sanitizeMessages } from '../src/services/AIService';
import { useFrameworkStore } from '../src/store/useFrameworkStore';
import { useUIStore } from '../src/store/useUIStore';
import { useUserStore } from '../src/store/useUserStore';

const apiMock = vi.hoisted(() => {
  const mock = {
    getConfig: vi.fn(),
    getFeed: vi.fn(),
    listSpaces: vi.fn(),
    getSpace: vi.fn(),
    search: vi.fn(),
    getEntry: vi.fn(),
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
    generateEntryDraft: vi.fn(),
    createEntry: vi.fn(),
    getProfile: vi.fn(),
    getVerificationStatus: vi.fn(),
    submitVerification: vi.fn(),
    requestAccountDeletion: vi.fn(),
    exportUserData: vi.fn(),
    createSpace: vi.fn(),
    listIdeas: vi.fn(),
    submitRawIdea: vi.fn(),
    refineIdea: vi.fn(),
    getIdea: vi.fn(),
    reactToIdea: vi.fn(),
    respondToIdea: vi.fn(),
  };

  const ns = new Proxy({} as Record<string, unknown>, {
    get: (_target, prop: string) => (mock as Record<string, unknown>)[prop],
  });

  return { mock, ns };
});

vi.mock('@/services/api', () => ({
  api: apiMock.mock,
  initApi: () => {},
  frameworkApi: apiMock.ns,
  spacesApi: apiMock.ns,
  entriesApi: apiMock.ns,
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
  ideasApi: apiMock.ns,
}));

function renderRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe('web minimal-ux-motion-guard invariants (TB-01..TB-07)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useFrameworkStore.getState().reset();
    apiMock.mock.getConfig.mockResolvedValue(DEFAULT_FRAMEWORK_CONFIG);
    apiMock.mock.getFeed.mockResolvedValue({
      items: [
        {
          id: 'feed-1',
          type: 'entry',
          createdAt: '2026-05-20T00:00:00.000Z',
          entryId: 'entry-framework-overview',
          spaceId: 'space-getting-started',
          title: 'DIANZI 通用框架能力总览',
          summary: '配置驱动、零场景绑定',
          actorName: '框架维护者',
          helpfulCount: 34,
        },
      ],
      hasMore: false,
    });
    apiMock.mock.listSpaces.mockResolvedValue({
      spaces: [
        {
          id: 'space-getting-started',
          slug: 'getting-started',
          title: '快速开始',
          description: '了解 DIANZI 通用框架基础概念',
          iconName: 'BookOpen',
          category: 'getting-started',
          entryCount: 2,
          helpfulCount: 34,
          favoriteCount: 10,
          recentActiveAt: '2026-05-20T00:00:00.000Z',
          maintainer: { id: 'u1', name: '框架维护者' },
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
        username: 'member',
        email: 'member@example.com',
        name: '成员甲',
        role: 'user',
        site: 'default',
        emailVerified: false,
      },
    });
    apiMock.mock.recordSearchLog.mockResolvedValue({ log: { id: 'log-1' } });
    apiMock.mock.search.mockResolvedValue({ entries: [], posts: [], spaces: [], matchStatus: 'none' });
    apiMock.mock.searchAiStream.mockResolvedValue(undefined);
    apiMock.mock.listLegalDocuments.mockResolvedValue({ items: [] });
    apiMock.mock.getProfile.mockResolvedValue({
      user: { id: '1', name: '成员甲', organization: '默认组织' },
      stats: { helpedCount: 1, entryCount: 0, favoriteCount: 0 },
      spaces: [],
      contents: [],
      favorites: [],
      canCreateSpace: false,
    });
    apiMock.mock.getVerificationStatus.mockResolvedValue({ verification: { status: 'none', fields: {} } });
    apiMock.mock.submitVerification.mockResolvedValue({
      verification: {
        status: 'pending',
        fields: { organization: '研发团队', identifier: 'DEV-001' },
        submittedAt: '2026-05-20T12:00:00.000Z',
      },
    });
    apiMock.mock.requestAccountDeletion.mockResolvedValue({
      id: 'deletion-1',
      userId: '1',
      site: 'default',
      status: 'pending',
      reason: '切换工作区',
      requestedAt: '2026-05-20T12:00:00.000Z',
    });
    apiMock.mock.listIdeas.mockResolvedValue({
      items: [
        {
          id: 1,
          userId: 1,
          rawInput: '支持自定义工作区仪表盘视图',
          title: '可配置工作区视图',
          summary: '按需组合组件与数据流',
          sourceType: 'observation',
          visibility: 'public',
          status: 'waiting_response',
          allowCollaboration: true,
          gravityScore: 5,
          safetyStatus: 'safe',
          createdAt: '2026-05-20T00:00:00.000Z',
          updatedAt: '2026-05-20T00:00:00.000Z',
          tags: ['框架', '配置'],
        },
      ],
      total: 1,
      limit: 24,
      offset: 0,
      hasMore: false,
    });
    apiMock.mock.refineIdea.mockResolvedValue({
      ideaId: 1,
      title: '可配置工作区视图',
      summary: '通过配置渲染模块',
      sourceScene: 'observation',
      aiModel: 'demo',
      tags: ['框架'],
      aiStructure: {
        problem: '需要动态配置页面',
        targetUsers: '框架使用者',
        possibleSolutions: ['声明式 Schema'],
        validationSteps: ['编写属性测试'],
        risks: ['配置缺失兜底'],
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    useFrameworkStore.getState().reset();
    useUserStore.getState().logout();
    useUIStore.getState().resetNotifications();
    useUIStore.getState().clearSessionExpired();
  });

  it('keeps rest state free of static tutorial banners, enables primary CTA, and reveals onboarding hint only on demand (TB-01, TB-02, TB-03, TB-04)', async () => {
    const { container } = renderRoute('/');

    expect(await screen.findByText('DIANZI 通用框架能力总览')).toBeInTheDocument();

    // TB-01: borderless primary stage shell
    expect(container.querySelector('.web-stage.stage-shell')).not.toBeNull();

    // TB-02: no static tutorial banner at rest; onboarding hint & checkup drawer strictly hidden
    const hint = container.querySelector('#web-onboarding-hint') as HTMLElement;
    const checkup = container.querySelector('#web-checkup-drawer') as HTMLElement;
    expect(hint).not.toBeNull();
    expect(hint.hidden).toBe(true);
    expect(checkup).not.toBeNull();
    expect(checkup.hidden).toBe(true);

    // TB-03: primary CTA is enabled at rest
    const submitBtn = container.querySelector('#web-search-submit') as HTMLButtonElement;
    expect(submitBtn).not.toBeNull();
    expect(submitBtn.disabled).toBe(false);
    expect(submitBtn.classList.contains('ux-btn-squish')).toBe(true);

    // TB-04: novalidate form focuses first missing input with aria-invalid + aria-describedby and reveals hint on demand
    const form = container.querySelector('#web-search-form') as HTMLFormElement;
    const input = container.querySelector('#web-search-input') as HTMLInputElement;
    expect(form.noValidate).toBe(true);

    fireEvent.click(submitBtn);

    expect(hint.hidden).toBe(false);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('web-onboarding-hint');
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
    await screen.findByText('DIANZI 通用框架能力总览');

    const input = container.querySelector('#web-search-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '配置' } });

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
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({ canPost: true, canWrite: false, canCreateSpace: false });

    const { container } = renderRoute('/?write=1');
    await screen.findByText('DIANZI 通用框架能力总览');

    const searchInput = container.querySelector('#web-search-input') as HTMLInputElement;
    const composerInput = container.querySelector('#web-composer-input') as HTMLTextAreaElement;
    expect(searchInput).not.toBeNull();
    expect(composerInput).not.toBeNull();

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
      const found = container.querySelector('#web-login-form') as HTMLFormElement | null;
      expect(found).not.toBeNull();
      return found!;
    });
    expect(form.noValidate).toBe(true);

    const usernameInput = container.querySelector('#web-username') as HTMLInputElement;
    const submitBtn = container.querySelector('#web-login-submit') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);

    fireEvent.change(usernameInput, { target: { value: '' } });
    fireEvent.click(submitBtn);

    expect(usernameInput.getAttribute('aria-invalid')).toBe('true');
    expect(usernameInput.getAttribute('aria-describedby')).toBe('web-login-error');
    expect(document.activeElement).toBe(usernameInput);
    expect(screen.getByText('请输入用户名。')).toBeInTheDocument();
  });

  it('enforces prompt_guard negative guardrail and credential redaction in DOM and AIService (TB-05)', async () => {
    const { container } = renderRoute('/');
    await screen.findByText('DIANZI 通用框架能力总览');

    const promptNode = container.querySelector('#ai-prompt-text') as HTMLElement;
    expect(promptNode).not.toBeNull();
    expect(promptNode.textContent).toContain(UX_PROMPT_NEGATIVE_GUARDRAIL);

    const searchInput = container.querySelector('#web-search-input') as HTMLInputElement;
    const fakeSecret = 'sk-proj-TestSecretToken1234567890abcd';
    fireEvent.change(searchInput, { target: { value: `排查 ${fakeSecret}` } });
    expect(promptNode.textContent).not.toContain(fakeSecret);
    expect(promptNode.textContent).toContain('[REDACTED_API_KEY]');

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

  it('cancels AI fallback streaming and aborts in-flight AbortSignal on stop click and unmount', async () => {
    let emitDelta: ((delta: string) => void) | null = null;
    let capturedSignal: AbortSignal | undefined;
    apiMock.mock.searchAiStream.mockImplementationOnce(
      (_q: string, onDelta: (delta: string) => void, signal?: AbortSignal) => {
        emitDelta = onDelta;
        capturedSignal = signal;
        return new Promise(() => {});
      },
    );

    const view1 = renderRoute('/search?q=自定义配置流程');

    const cancelBtn = await screen.findByRole('button', { name: '停止生成' });
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedSignal?.aborted).toBe(false);

    fireEvent.click(cancelBtn);

    expect(capturedSignal?.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: '停止生成' })).not.toBeInTheDocument();
    expect(screen.getByText(/已取消 AI 生成/)).toBeInTheDocument();

    emitDelta?.('被丢弃的残留片段');
    expect(screen.queryByText(/被丢弃的残留片段/)).not.toBeInTheDocument();
    view1.unmount();

    let unmountSignal: AbortSignal | undefined;
    apiMock.mock.searchAiStream.mockImplementationOnce(
      (_q: string, _onDelta: (delta: string) => void, signal?: AbortSignal) => {
        unmountSignal = signal;
        return new Promise(() => {});
      },
    );
    const view2 = renderRoute('/search?q=多工作区隔离');
    await screen.findByRole('button', { name: '停止生成' });
    expect(unmountSignal?.aborted).toBe(false);
    view2.unmount();
    expect(unmountSignal?.aborted).toBe(true);
  });

  it('gates L3 account deletion behind native dialog with lossless cancel and explicit confirmation', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({ canPost: true, canWrite: false, canCreateSpace: false });
    apiMock.mock.requestAccountDeletion.mockClear();

    renderRoute('/me');

    const reasonInput = (await screen.findByPlaceholderText('注销原因（可选）')) as HTMLTextAreaElement;
    fireEvent.change(reasonInput, { target: { value: '切换工作区' } });

    fireEvent.click(screen.getByRole('button', { name: '提交注销申请' }));
    expect(apiMock.mock.requestAccountDeletion).not.toHaveBeenCalled();
    expect(await screen.findByText('确认提交注销申请')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByText('确认提交注销申请')).not.toBeInTheDocument();
    expect(apiMock.mock.requestAccountDeletion).not.toHaveBeenCalled();
    expect(reasonInput.value).toBe('切换工作区');

    fireEvent.click(screen.getByRole('button', { name: '提交注销申请' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认注销' }));
    await waitFor(() => {
      expect(apiMock.mock.requestAccountDeletion).toHaveBeenCalledWith({ reason: '切换工作区' });
    });
  });

  it('wires novalidate aria-invalid/aria-describedby focus and IME Enter guard on Spaces create-space and config-driven Profile verification forms', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    apiMock.mock.getPermissions.mockResolvedValue({ canPost: true, canWrite: false, canCreateSpace: true });
    useUserStore.getState().setPermissions({ canPost: true, canWrite: false, canCreateSpace: true });

    const spacesView = renderRoute('/spaces');
    fireEvent.click(await screen.findByRole('button', { name: '新建空间' }));

    const form = spacesView.container.querySelector('#web-space-create-form') as HTMLFormElement;
    const titleInput = spacesView.container.querySelector('#web-space-title') as HTMLInputElement;
    const descInput = spacesView.container.querySelector('#web-space-description') as HTMLTextAreaElement;
    expect(form.noValidate).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '创建空间' }));
    expect(titleInput.getAttribute('aria-invalid')).toBe('true');
    expect(titleInput.getAttribute('aria-describedby')).toBe('web-space-create-error');
    expect(document.activeElement).toBe(titleInput);

    fireEvent.compositionStart(titleInput);
    const letterEvent = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    titleInput.dispatchEvent(letterEvent);
    expect(letterEvent.defaultPrevented).toBe(false);
    fireEvent.compositionEnd(titleInput);
    const imeEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    titleInput.dispatchEvent(imeEnter);
    expect(imeEnter.defaultPrevented).toBe(true);

    fireEvent.change(titleInput, { target: { value: 'product-docs' } });
    fireEvent.click(screen.getByRole('button', { name: '创建空间' }));
    expect(descInput.getAttribute('aria-invalid')).toBe('true');
    expect(descInput.getAttribute('aria-describedby')).toBe('web-space-create-error');
    expect(document.activeElement).toBe(descInput);
    spacesView.unmount();

    // Config-driven generic member verification form
    const profileView = renderRoute('/me');
    fireEvent.click(await screen.findByRole('button', { name: '申请核验' }));
    const verifyForm = profileView.container.querySelector('#web-verification-form') as HTMLFormElement;
    const orgInput = profileView.container.querySelector('#verify-field-organization') as HTMLInputElement;
    const idInput = profileView.container.querySelector('#verify-field-identifier') as HTMLInputElement;
    expect(verifyForm.noValidate).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '提交申请' }));
    expect(orgInput.getAttribute('aria-invalid')).toBe('true');
    expect(orgInput.getAttribute('aria-describedby')).toBe('verification-form-error');
    expect(document.activeElement).toBe(orgInput);

    fireEvent.compositionStart(orgInput);
    const bsEvent = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
    orgInput.dispatchEvent(bsEvent);
    expect(bsEvent.defaultPrevented).toBe(false);
    fireEvent.compositionEnd(orgInput);
    const verifyImeEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    orgInput.dispatchEvent(verifyImeEnter);
    expect(verifyImeEnter.defaultPrevented).toBe(true);

    fireEvent.change(orgInput, { target: { value: '研发团队' } });
    fireEvent.click(screen.getByRole('button', { name: '提交申请' }));
    expect(idInput.getAttribute('aria-invalid')).toBe('true');
    expect(idInput.getAttribute('aria-describedby')).toBe('verification-form-error');
    expect(document.activeElement).toBe(idInput);
    profileView.unmount();
  });

  it('enforces novalidate, dirty-input pin, prompt_guard, and AbortController on /ideas incubator', async () => {
    let refineSignal: AbortSignal | undefined;
    apiMock.mock.refineIdea.mockImplementationOnce((_id: number, signal?: AbortSignal) => {
      refineSignal = signal;
      return new Promise(() => {});
    });

    const { container } = renderRoute('/ideas');
    expect(await screen.findByText('可配置工作区视图')).toBeInTheDocument();

    const ideaForm = container.querySelector('#web-idea-form') as HTMLFormElement;
    const ideaInput = container.querySelector('#web-idea-input') as HTMLTextAreaElement;
    const submitBtn = container.querySelector('#web-idea-submit') as HTMLButtonElement;
    expect(ideaForm.noValidate).toBe(true);
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    expect(ideaInput.getAttribute('aria-invalid')).toBe('true');
    expect(ideaInput.getAttribute('aria-describedby')).toBe('web-idea-error');
    expect(document.activeElement).toBe(ideaInput);

    // Dirty input pin & prompt guard redaction
    const fakeSecret = 'sk-proj-IdeaSecret9876543210abcd';
    ideaInput.value = `新想法 ${fakeSecret}`;
    ideaInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(ideaInput.getAttribute('data-user-dirty')).toBe('true');
    window.dispatchEvent(new CustomEvent(UX_BACKGROUND_SYNC_EVENT));
    expect(ideaInput.value).toBe(`新想法 ${fakeSecret}`);

    const promptNode = container.querySelector('#ai-prompt-text') as HTMLElement;
    expect(promptNode.textContent).toContain(UX_PROMPT_NEGATIVE_GUARDRAIL);
    expect(promptNode.textContent).not.toContain(fakeSecret);

    // AbortController cancel on AI refine
    fireEvent.click(screen.getByRole('button', { name: 'AI 结构化' }));
    const stopBtn = await screen.findByRole('button', { name: '停止整理' });
    expect(refineSignal).toBeInstanceOf(AbortSignal);
    expect(refineSignal?.aborted).toBe(false);
    fireEvent.click(stopBtn);
    expect(refineSignal?.aborted).toBe(true);
    expect(screen.getByText(/已取消 AI 结构化整理/)).toBeInTheDocument();
  });

  it('renders ground-truth .ux-skeleton elements without animate-pulse', () => {
    const { container } = render(<FeedSkeletonList count={2} />);
    const skeletons = container.querySelectorAll('.ux-skeleton[data-motion="wave"]');
    expect(skeletons.length).toBeGreaterThanOrEqual(8);
    expect(container.querySelector('.animate-pulse')).toBeNull();
  });
});
