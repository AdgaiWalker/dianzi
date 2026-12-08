import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FRAMEWORK_CONFIG } from '@dianzi/shared';
import App from '../src/App';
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
    markEntryHelpful: vi.fn(),
    markEntryChanged: vi.fn(),
    reportContent: vi.fn(),
    getPermissions: vi.fn(),
    createPost: vi.fn(),
    replyToPost: vi.fn(),
    markPostSolved: vi.fn(),
    generateEntryDraft: vi.fn(),
    createEntry: vi.fn(),
    register: vi.fn(),
    login: vi.fn(),
    getIdentityMe: vi.fn(),
    listLegalDocuments: vi.fn(),
    exportUserData: vi.fn(),
    requestAccountDeletion: vi.fn(),
    getNotifications: vi.fn(),
    markNotificationRead: vi.fn(),
    getProfile: vi.fn(),
    getVerificationStatus: vi.fn(),
    submitVerification: vi.fn(),
    favorite: vi.fn(),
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

describe('framework web pages', () => {
  afterEach(() => {
    cleanup();
    useFrameworkStore.getState().reset();
    useUserStore.getState().logout();
    useUIStore.getState().resetNotifications();
    useUIStore.getState().clearSessionExpired();
  });

  beforeEach(() => {
    window.localStorage.removeItem('dianzi-user-storage');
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
          description: '了解 DIANZI 通用框架基础概念与配置项',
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
    apiMock.mock.getSpace.mockResolvedValue({
      space: {
        id: 'space-getting-started',
        slug: 'getting-started',
        title: '快速开始',
        description: '了解 DIANZI 通用框架基础概念与配置项',
        iconName: 'BookOpen',
        category: 'getting-started',
        entryCount: 2,
        helpfulCount: 34,
        favoriteCount: 10,
        recentActiveAt: '2026-05-20T00:00:00.000Z',
        maintainer: { id: 'u1', name: '框架维护者' },
      },
      entries: [
        {
          id: 'entry-framework-overview',
          slug: 'entry-framework-overview',
          spaceId: 'space-getting-started',
          parentId: null,
          title: 'DIANZI 通用框架能力总览',
          summary: '配置驱动、零场景绑定',
          helpfulCount: 34,
          changedCount: 0,
          readCount: 100,
          favoriteCount: 10,
          confirmedAt: '2026-05-20T00:00:00.000Z',
          updatedAt: '2026-05-20T00:00:00.000Z',
        },
      ],
    });
    apiMock.mock.search.mockResolvedValue({
      matchStatus: 'exact',
      entries: [
        {
          id: 'entry-framework-overview',
          slug: 'entry-framework-overview',
          spaceId: 'space-getting-started',
          parentId: null,
          title: 'DIANZI 通用框架能力总览',
          summary: '配置驱动、零场景绑定',
          helpfulCount: 34,
          changedCount: 0,
          readCount: 100,
          favoriteCount: 10,
          confirmedAt: '2026-05-20T00:00:00.000Z',
          updatedAt: '2026-05-20T00:00:00.000Z',
        },
      ],
      posts: [],
      spaces: [],
    });
    apiMock.mock.getSpacePosts.mockResolvedValue({ posts: [] });
    apiMock.mock.getEntry.mockResolvedValue({
      entry: {
        id: 'entry-framework-overview',
        slug: 'entry-framework-overview',
        spaceId: 'space-getting-started',
        parentId: null,
        title: 'DIANZI 通用框架能力总览',
        summary: '配置驱动、零场景绑定',
        content: '# DIANZI 通用框架能力总览\n\n## 核心架构\n\n配置驱动的通用交互框架。',
        helpfulCount: 34,
        changedCount: 0,
        readCount: 100,
        favoriteCount: 10,
        confirmedAt: '2026-05-20T00:00:00.000Z',
        updatedAt: '2026-05-20T00:00:00.000Z',
        author: { id: 'u1', name: '框架维护者' },
        space: { id: 'space-getting-started', title: '快速开始', iconName: 'BookOpen' },
        changeNotes: [],
      },
      previousEntryId: null,
      nextEntryId: null,
    });
    apiMock.mock.recordSearchLog.mockResolvedValue({ log: { id: 'log-1' } });
    apiMock.mock.searchAiStream.mockImplementation(
      async (_query: string, onDelta: (delta: string) => void) => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        onDelta('AI 补充回答');
      },
    );
    apiMock.mock.getPermissions.mockResolvedValue({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });
    apiMock.mock.createPost.mockResolvedValue({
      post: {
        id: 'post-new',
        spaceId: 'space-getting-started',
        content: '新讨论内容',
        tags: ['question'],
        author: { id: 'u1', name: '成员甲' },
        helpfulCount: 0,
        replyCount: 0,
        createdAt: '刚刚',
        replies: [],
      },
    });
    apiMock.mock.replyToPost.mockResolvedValue({
      reply: {
        id: 'reply-new',
        postId: 'post-question',
        content: '可以在配置中心查看默认工作区设置。',
        author: { id: 'u1', name: '成员甲' },
        starCount: 0,
        createdAt: '刚刚',
      },
    });
    apiMock.mock.markPostSolved.mockResolvedValue({
      post: {
        id: 'post-question',
        spaceId: 'space-getting-started',
        content: '如何配置多个工作区？',
        tags: ['question'],
        author: { id: 'u2', name: '成员乙' },
        helpfulCount: 0,
        replyCount: 0,
        createdAt: '刚刚',
        replies: [],
        solved: true,
      },
    });
    apiMock.mock.generateEntryDraft.mockResolvedValue({
      reply: '已生成条目草稿，发布前请核对事实与步骤。',
      directions: ['核对事实与来源', '补充关键步骤与上下文', '发布前请人工审核'],
      draft: {
        title: '自定义工作区配置手册',
        content: '# 自定义工作区配置手册\n\n## 步骤\n通过配置接口更新工作区列表。',
      },
    });
    apiMock.mock.createEntry.mockResolvedValue({
      entry: {
        id: 'entry-new',
        slug: 'entry-new',
        spaceId: 'space-getting-started',
        parentId: null,
        title: '自定义工作区配置手册',
        summary: '通过配置接口更新工作区列表。',
        content: '# 自定义工作区配置手册\n\n## 步骤\n通过配置接口更新工作区列表。',
        helpfulCount: 0,
        changedCount: 0,
        readCount: 0,
        favoriteCount: 0,
        confirmedAt: '2026-05-20T00:00:00.000Z',
        updatedAt: '2026-05-20T00:00:00.000Z',
        author: { id: 'u1', name: '成员甲' },
        space: { id: 'space-getting-started', title: '快速开始', iconName: 'BookOpen' },
        changeNotes: [],
      },
    });
    apiMock.mock.register.mockResolvedValue({
      token: 'registered-token',
      user: {
        id: 'demo-user',
        username: 'new-member',
        email: 'new-member@example.com',
        name: 'new-member',
        role: 'user',
        site: 'default',
        emailVerified: false,
      },
    });
    apiMock.mock.login.mockResolvedValue({
      token: 'test-token',
      user: {
        id: 'demo-user',
        username: 'member',
        email: 'member@example.com',
        name: '成员甲',
        role: 'user',
        site: 'default',
        emailVerified: false,
      },
    });
    apiMock.mock.getIdentityMe.mockResolvedValue({
      user: {
        id: 'demo-user',
        username: 'member',
        email: 'member@example.com',
        name: '成员甲',
        role: 'user',
        site: 'default',
        emailVerified: false,
      },
    });
    const legalDocuments = [
      {
        id: 'terms-default',
        site: 'default',
        type: 'terms',
        version: '2026-05-20',
        title: 'DIANZI 框架用户协议',
        content: '使用本框架即表示同意遵守工作区内容共建与合规规范。',
        publishedAt: '2026-05-20T00:00:00.000Z',
      },
      {
        id: 'privacy-default',
        site: 'default',
        type: 'privacy',
        version: '2026-05-20',
        title: 'DIANZI 框架隐私政策',
        content: '系统仅收集账号、内容互动和必要安全审计数据。',
        publishedAt: '2026-05-20T00:00:00.000Z',
      },
    ];
    apiMock.mock.listLegalDocuments.mockImplementation((type?: 'terms' | 'privacy') =>
      Promise.resolve({
        items: legalDocuments.filter((document) => !type || document.type === type),
      }),
    );
    apiMock.mock.exportUserData.mockResolvedValue({
      userId: 'demo-user',
      site: 'default',
      exportedAt: '2026-05-20T12:00:00.000Z',
      payload: {
        user: {
          username: 'member',
          email: 'member@example.com',
        },
      },
    });
    apiMock.mock.requestAccountDeletion.mockResolvedValue({
      id: 'deletion-1',
      userId: 'demo-user',
      site: 'default',
      status: 'pending',
      reason: '切换工作区',
      requestedAt: '2026-05-20T12:00:00.000Z',
    });
    apiMock.mock.getNotifications.mockResolvedValue({
      notifications: [
        {
          id: 'notification-1',
          type: 'reply',
          title: '有人回复了你的讨论',
          content: '可以在配置中心查看默认工作区设置。',
          isRead: false,
          createdAt: '2026-05-20T00:00:00.000Z',
        },
      ],
    });
    apiMock.mock.getProfile.mockResolvedValue({
      user: { id: 'demo-user', name: '成员甲', organization: '默认团队' },
      stats: { helpedCount: 1, entryCount: 0, favoriteCount: 0 },
      spaces: [],
      contents: [],
      favorites: [],
      canCreateSpace: false,
    });
    apiMock.mock.getVerificationStatus.mockResolvedValue({
      verification: null,
    });
    apiMock.mock.submitVerification.mockResolvedValue({
      verification: {
        status: 'pending',
        fields: { organization: '默认团队', identifier: 'ID-001' },
        submittedAt: '2026-05-20T12:00:00.000Z',
      },
    });
    apiMock.mock.favorite.mockResolvedValue({ favorite: { id: 'favorite-1' } });
    apiMock.mock.listIdeas.mockResolvedValue({
      items: [
        {
          id: 10,
          userId: 1,
          rawInput: '增加工作区级别的模板导入导出',
          title: '工作区模板迁移',
          summary: '支持导出配置与目录结构并一键复用',
          sourceType: 'workflow_efficiency',
          visibility: 'public',
          status: 'waiting_response',
          allowCollaboration: true,
          gravityScore: 4,
          safetyStatus: 'safe',
          createdAt: '2026-05-20T00:00:00.000Z',
          updatedAt: '2026-05-20T00:00:00.000Z',
          tags: ['模板', '迁移'],
        },
      ],
      total: 1,
      limit: 24,
      offset: 0,
      hasMore: false,
    });
    apiMock.mock.submitRawIdea.mockResolvedValue({
      id: 11,
      userId: 1,
      rawInput: '支持自定义条目审核流',
      title: null,
      summary: null,
      sourceType: 'observation',
      visibility: 'public',
      status: 'thinking',
      allowCollaboration: true,
      gravityScore: 1,
      safetyStatus: 'safe',
      createdAt: '2026-05-20T00:00:00.000Z',
      updatedAt: '2026-05-20T00:00:00.000Z',
    });
    apiMock.mock.refineIdea.mockResolvedValue({
      ideaId: 11,
      title: '自定义审核流编排',
      summary: '按空间配置多阶段审核步骤',
      sourceScene: 'observation',
      aiModel: 'demo',
      tags: ['审核', '工作流'],
      aiStructure: {
        problem: '不同空间审核深度不同',
        targetUsers: '空间维护者',
        possibleSolutions: ['声明式审核阶段配置'],
        validationSteps: ['在默认空间试运行'],
        risks: ['审批链路过长'],
      },
    });
    apiMock.mock.getIdea.mockResolvedValue({
      id: 11,
      userId: 1,
      rawInput: '支持自定义条目审核流',
      title: '自定义审核流编排',
      summary: '按空间配置多阶段审核步骤',
      sourceType: 'observation',
      visibility: 'public',
      status: 'waiting_response',
      allowCollaboration: true,
      gravityScore: 2,
      safetyStatus: 'safe',
      createdAt: '2026-05-20T00:00:00.000Z',
      updatedAt: '2026-05-20T00:00:00.000Z',
      structure: null,
      tags: ['审核', '工作流'],
      aiStructure: {
        problem: '不同空间审核深度不同',
        targetUsers: '空间维护者',
        possibleSolutions: ['声明式审核阶段配置'],
        validationSteps: ['在默认空间试运行'],
        risks: ['审批链路过长'],
      },
      reactions: [],
      reactionSummary: { total: 1, byType: { need: 1 } },
      responses: [
        {
          id: 99,
          ideaId: 11,
          userId: 2,
          responseType: 'solution',
          content: '建议先支持两级审校。',
          linkedIdeaId: null,
          createdAt: '2026-05-20T00:00:00.000Z',
          updatedAt: '2026-05-20T00:00:00.000Z',
        },
      ],
      edges: [
        {
          id: 501,
          sourceIdeaId: 11,
          targetIdeaId: 10,
          edgeType: 'tag_similarity',
          score: 0.72,
          reason: '共享工作流标签',
          createdAt: '2026-05-20T00:00:00.000Z',
        },
      ],
    });
    apiMock.mock.reactToIdea.mockResolvedValue({
      action: 'added',
      ideaId: 11,
      userId: 1,
      reactionType: 'need',
      reaction: null,
      gravityScore: 3,
      reactionCount: 2,
    });
    apiMock.mock.respondToIdea.mockResolvedValue({
      id: 100,
      ideaId: 11,
      userId: 1,
      responseType: 'validation',
      content: '可以配合现有审核队列验证。',
      linkedIdeaId: null,
      createdAt: '2026-05-20T00:00:00.000Z',
      updatedAt: '2026-05-20T00:00:00.000Z',
    });
  });

  it('hydrates dynamic FrameworkConfig and updates document title and hero headline', async () => {
    apiMock.mock.getConfig.mockResolvedValueOnce({
      ...DEFAULT_FRAMEWORK_CONFIG,
      brand: {
        name: 'Acme Knowledge Hub',
        shortName: 'Acme 知识台',
        tagline: '可配置知识协作底座',
        footerText: 'Acme 内部驱动',
      },
      labels: {
        ...DEFAULT_FRAMEWORK_CONFIG.labels,
        heroHeadline: '统一管理研发文档与架构提案',
        searchPlaceholder: '检索研发文档或 RFC...',
      },
    });

    renderRoute('/');

    expect(await screen.findByText('统一管理研发文档与架构提案')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('检索研发文档或 RFC...')).toBeInTheDocument();
    expect(document.title).toBe('Acme 知识台 · Acme Knowledge Hub');
  });

  it('renders home feed with neutral framework copy', async () => {
    renderRoute('/');

    expect(screen.getByText(DEFAULT_FRAMEWORK_CONFIG.labels.heroHeadline)).toBeInTheDocument();
    expect(await screen.findByText('DIANZI 通用框架能力总览')).toBeInTheDocument();
  });

  it('shows a recoverable home error when the feed api fails', async () => {
    apiMock.mock.getFeed.mockRejectedValueOnce(
      new Error('网络连接失败，请确认后端服务已启动或稍后重试。'),
    );

    renderRoute('/');

    expect(await screen.findByText('动态加载失败')).toBeInTheDocument();
    expect(screen.getByText('网络连接失败，请确认后端服务已启动或稍后重试。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
  });

  it('shows the session expired banner when the global ui state is set', async () => {
    useUIStore.getState().setSessionExpired('登录状态已失效，请重新登录。');

    renderRoute('/');

    expect(await screen.findByText('登录状态已失效，请重新登录。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '去登录' })).toBeInTheDocument();
  });

  it('renders search results', async () => {
    renderRoute('/search?q=框架');

    expect(await screen.findByText(/找到/)).toBeInTheDocument();
    expect(screen.getAllByText('DIANZI 通用框架能力总览').length).toBeGreaterThan(0);
  });

  it('renders partial search results before AI reference', async () => {
    apiMock.mock.search.mockResolvedValueOnce({
      matchStatus: 'partial',
      entries: [],
      posts: [
        {
          id: 'post-question',
          spaceId: 'space-getting-started',
          content: '如何配置多个工作区？',
          tags: ['question'],
          author: { id: 'u2', name: '成员乙' },
          helpfulCount: 0,
          replyCount: 0,
          createdAt: '刚刚',
          replies: [],
          solved: false,
        },
      ],
      spaces: [],
    });

    renderRoute('/search?q=工作区');

    expect(await screen.findByText('找到相关内容')).toBeInTheDocument();
    expect(screen.getByText('如何配置多个工作区？')).toBeInTheDocument();
    expect(screen.getByText('由 AI 生成，仅供参考')).toBeInTheDocument();
  });

  it('shows AI fallback when search has no local result', async () => {
    apiMock.mock.search.mockResolvedValueOnce({
      matchStatus: 'none',
      entries: [],
      posts: [],
      spaces: [],
    });

    renderRoute('/search?q=多工作区路由隔离');

    expect(await screen.findByText('暂无本地结果')).toBeInTheDocument();
    expect(await screen.findByText('由 AI 生成，仅供参考')).toBeInTheDocument();
    expect(await screen.findByText(/AI 补充回答/)).toBeInTheDocument();
    expect(apiMock.mock.searchAiStream).toHaveBeenCalledWith(
      '多工作区路由隔离',
      expect.any(Function),
      expect.any(AbortSignal),
    );
  });

  it('turns an empty search into a prefilled question post', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });
    apiMock.mock.search.mockResolvedValueOnce({
      matchStatus: 'none',
      entries: [],
      posts: [],
      spaces: [],
    });

    renderRoute('/search?q=如何扩展工作区');

    fireEvent.click(await screen.findByRole('button', { name: '发起提问' }));

    expect(await screen.findByDisplayValue('我想问：如何扩展工作区')).toBeInTheDocument();
    expect(screen.getByDisplayValue('#讨论')).toBeInTheDocument();
    apiMock.mock.createPost.mockClear();
    fireEvent.click(screen.getByText('发布'));

    await waitFor(() => {
      expect(apiMock.mock.createPost).toHaveBeenCalledWith(
        expect.objectContaining({
          content: '我想问：如何扩展工作区',
          tags: ['question'],
        }),
      );
    });
    expect(await screen.findByText('内容已发布，已回到对应空间。')).toBeInTheDocument();
  });

  it('shows empty entry and post states for an empty space', async () => {
    apiMock.mock.getSpace.mockResolvedValueOnce({
      space: {
        id: 'space-getting-started',
        slug: 'getting-started',
        title: '快速开始',
        description: '了解框架基础概念',
        iconName: 'BookOpen',
        category: 'getting-started',
        entryCount: 0,
        helpfulCount: 0,
        favoriteCount: 0,
        recentActiveAt: '2026-05-20T00:00:00.000Z',
        maintainer: { id: 'u1', name: '框架维护者' },
      },
      entries: [],
    });
    apiMock.mock.getSpacePosts.mockResolvedValueOnce({ posts: [] });

    renderRoute('/space/space-getting-started');

    expect((await screen.findAllByText('暂无条目')).length).toBeGreaterThan(0);
    expect(screen.getByText('暂无动态')).toBeInTheDocument();
  });

  it('renders entry detail and feedback controls on /entry/:id', async () => {
    renderRoute('/entry/entry-framework-overview');

    expect(
      (await screen.findAllByRole('heading', { name: 'DIANZI 通用框架能力总览' })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('有帮助')).toBeInTheDocument();
    expect(screen.getByText('有变化')).toBeInTheDocument();
  });

  it('creates a post from the space page', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });
    renderRoute('/space/space-getting-started');

    const input = await screen.findByPlaceholderText('在这里记录进展、发起提问或分享资源...');
    fireEvent.change(input, { target: { value: '新讨论内容' } });
    fireEvent.click(screen.getByText('发布'));

    expect(apiMock.mock.createPost).toHaveBeenCalledWith(
      expect.objectContaining({
        spaceId: 'space-getting-started',
        content: '新讨论内容',
      }),
    );
  });

  it('creates a post from the home composer', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });

    renderRoute('/?write=1');

    await screen.findByRole('option', { name: '快速开始' });
    fireEvent.change(screen.getByPlaceholderText('记录新进展、发起讨论或补充条目线索...'), {
      target: { value: '首页讨论内容' },
    });
    fireEvent.click(screen.getByText('发布'));

    await waitFor(() => {
      expect(apiMock.mock.createPost).toHaveBeenCalledWith(
        expect.objectContaining({
          spaceId: 'space-getting-started',
          content: '首页讨论内容',
        }),
      );
    });
  });

  it('replies to a post and marks a question post solved', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });
    apiMock.mock.getSpacePosts.mockResolvedValueOnce({
      posts: [
        {
          id: 'post-question',
          spaceId: 'space-getting-started',
          content: '如何配置多个工作区？',
          tags: ['question'],
          author: { id: 'u2', name: '成员乙' },
          helpfulCount: 0,
          replyCount: 0,
          createdAt: '刚刚',
          replies: [],
          solved: false,
        },
      ],
    });

    renderRoute('/space/space-getting-started');

    fireEvent.click(await screen.findByText('如何配置多个工作区？'));
    fireEvent.change(screen.getByPlaceholderText('写回复...'), {
      target: { value: '可以在配置中心查看默认工作区设置。' },
    });
    fireEvent.click(screen.getByRole('button', { name: '回复' }));

    await waitFor(() => {
      expect(apiMock.mock.replyToPost).toHaveBeenCalledWith(
        'post-question',
        '可以在配置中心查看默认工作区设置。',
      );
    });

    fireEvent.click(screen.getAllByText('标记已解决')[0]);

    await waitFor(() => {
      expect(apiMock.mock.markPostSolved).toHaveBeenCalledWith('post-question');
    });
  });

  it('generates an AI entry draft and publishes it into the space knowledge area', async () => {
    apiMock.mock.getPermissions.mockResolvedValueOnce({
      canPost: true,
      canWrite: true,
      canCreateSpace: false,
    });
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: true,
      canCreateSpace: false,
    });

    renderRoute('/space/space-getting-started');

    fireEvent.click(await screen.findByText('AI 撰写条目'));
    fireEvent.change(screen.getByPlaceholderText('输入想起草的条目主题，例如：快速上手检查清单'), {
      target: { value: '自定义工作区配置手册' },
    });
    fireEvent.click(screen.getByText('生成草稿'));

    expect(await screen.findByText('建议方向')).toBeInTheDocument();
    expect((await screen.findAllByDisplayValue('自定义工作区配置手册')).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByDisplayValue(/通过配置接口更新工作区列表/), {
      target: {
        value: '# 编辑后的配置手册\n\n## 步骤\n人工核对后的正文。',
      },
    });
    fireEvent.click(screen.getByText('发布条目'));

    await waitFor(() => {
      expect(apiMock.mock.createEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          spaceId: 'space-getting-started',
          title: '自定义工作区配置手册',
          content: expect.stringContaining('人工核对后的正文'),
        }),
      );
    });
    expect(await screen.findByText('条目已发布，已回到当前空间。')).toBeInTheDocument();
  });

  it('runs the full /ideas incubator flow: submit, AI structure, filter by tag, react, respond, and view linked edges', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });

    renderRoute('/ideas');

    expect(await screen.findByText('工作区模板迁移')).toBeInTheDocument();

    // Submit a raw idea
    fireEvent.change(screen.getByLabelText('输入初始点子'), {
      target: { value: '支持自定义条目审核流' },
    });
    fireEvent.click(screen.getByRole('button', { name: '提交点子' }));

    await waitFor(() => {
      expect(apiMock.mock.submitRawIdea).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: '支持自定义条目审核流' }),
      );
    });
    expect(await screen.findByText('支持自定义条目审核流')).toBeInTheDocument();

    // Refine with AI
    const refineButtons = screen.getAllByRole('button', { name: 'AI 结构化' });
    fireEvent.click(refineButtons[0]);

    await waitFor(() => {
      expect(apiMock.mock.refineIdea).toHaveBeenCalledWith(11, expect.any(AbortSignal));
    });
    expect(await screen.findByText('自定义审核流编排')).toBeInTheDocument();
    expect(await screen.findByText('不同空间审核深度不同')).toBeInTheDocument();
    expect(screen.getByText('共享工作流标签')).toBeInTheDocument();

    // React to idea
    fireEvent.click(screen.getByRole('button', { name: /需要/ }));
    await waitFor(() => {
      expect(apiMock.mock.reactToIdea).toHaveBeenCalledWith(11, 'need');
    });

    // Respond to idea
    fireEvent.change(screen.getByLabelText('回应内容'), {
      target: { value: '可以配合现有审核队列验证。' },
    });
    fireEvent.click(screen.getByRole('button', { name: '提交回应' }));
    await waitFor(() => {
      expect(apiMock.mock.respondToIdea).toHaveBeenCalledWith(
        11,
        expect.objectContaining({ content: '可以配合现有审核队列验证。' }),
      );
    });

    // Filter by clicking a tag
    fireEvent.click(screen.getByRole('button', { name: '#模板' }));
    await waitFor(() => {
      expect(apiMock.mock.listIdeas).toHaveBeenCalledWith(
        expect.objectContaining({ tag: '模板' }),
      );
    });
  });

  it('hides post composer when logged out', async () => {
    renderRoute('/space/space-getting-started');

    expect(await screen.findByText('快速开始')).toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText('在这里记录进展、发起提问或分享资源...'),
    ).not.toBeInTheDocument();
  });

  it('shows header write entry after login', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });

    renderRoute('/');

    expect((await screen.findAllByText('发起动态')).length).toBeGreaterThan(0);
  });

  it('marks notification as read from profile page', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });
    apiMock.mock.markNotificationRead.mockResolvedValue({
      notification: {
        id: 'notification-1',
        type: 'reply',
        title: '有人回复了你的讨论',
        content: '可以在配置中心查看默认工作区设置。',
        isRead: true,
        createdAt: '2026-05-20T00:00:00.000Z',
      },
    });

    renderRoute('/me');

    expect(await screen.findByText('有人回复了你的讨论')).toBeInTheDocument();
    expect(screen.getByText('暂无个人内容')).toBeInTheDocument();
    fireEvent.click(screen.getByText('有人回复了你的讨论'));

    expect(apiMock.mock.markNotificationRead).toHaveBeenCalledWith('notification-1');
  });

  it('limits profile notifications to the most recent 12 items', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });
    apiMock.mock.getNotifications.mockResolvedValue({
      notifications: Array.from({ length: 13 }, (_, index) => ({
        id: `notification-${index + 1}`,
        type: 'reply' as const,
        title: `通知 ${index + 1}`,
        content: `通知内容 ${index + 1}`,
        isRead: index !== 0,
        createdAt: `2026-05-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
      })),
    });

    renderRoute('/me');

    expect(await screen.findByText('共 13 条，显示最近 12 条')).toBeInTheDocument();
    expect(screen.getByText('通知 1')).toBeInTheDocument();
    expect(screen.getByText('通知 12')).toBeInTheDocument();
    expect(screen.queryByText('通知 13')).not.toBeInTheDocument();
  });

  it('keeps notification read state in sync when marking read from the header', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });
    apiMock.mock.markNotificationRead.mockResolvedValue({
      notification: {
        id: 'notification-1',
        type: 'reply',
        title: '有人回复了你的讨论',
        content: '可以在配置中心查看默认工作区设置。',
        isRead: true,
        createdAt: '2026-05-20T00:00:00.000Z',
      },
    });

    renderRoute('/');

    fireEvent.click(await screen.findByRole('button', { name: '通知，1 条未读' }));
    fireEvent.click(await screen.findByText('有人回复了你的讨论'));

    expect(apiMock.mock.markNotificationRead).toHaveBeenCalledWith('notification-1');
    await waitFor(() => {
      expect(useUIStore.getState().notifications[0]?.isRead).toBe(true);
    });
  });

  it('shows the session expired message on the login page', async () => {
    renderRoute('/login?reason=session-expired');

    expect(await screen.findByText('登录状态已失效，请重新登录。')).toBeInTheDocument();
  });

  it('registers through identity with legal consent version', async () => {
    renderRoute('/login');

    fireEvent.click(screen.getByText('没有账号？去注册'));
    expect(await screen.findByText(/当前协议版本：2026-05-20/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('用户名'), {
      target: { value: 'new-member' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '注册' }));

    await waitFor(() => {
      expect(apiMock.mock.register).toHaveBeenCalledWith({
        username: 'new-member',
        email: undefined,
        password: 'password',
        consentVersion: '2026-05-20',
      });
    });
    expect(apiMock.mock.getIdentityMe).toHaveBeenCalled();
    expect(useUserStore.getState().userRole).toBe('user');
  });

  it('renders legal documents from compliance api', async () => {
    renderRoute('/legal/privacy');

    expect(await screen.findByText('DIANZI 框架隐私政策')).toBeInTheDocument();
    expect(screen.getByText('系统仅收集账号、内容互动和必要安全审计数据。')).toBeInTheDocument();
  });

  it('exports user data and submits an account deletion request from profile', async () => {
    useUserStore.getState().setToken('test-token');
    useUserStore.getState().setUser('1', '成员甲');
    useUserStore.getState().setPermissions({
      canPost: true,
      canWrite: false,
      canCreateSpace: false,
    });

    renderRoute('/me');

    expect(await screen.findByText('账号与数据')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '导出数据' }));
    expect(await screen.findByText('导出内容')).toBeInTheDocument();
    expect(screen.getByText(/"username": "member"/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('注销原因（可选）'), {
      target: { value: '切换工作区' },
    });
    fireEvent.click(screen.getByRole('button', { name: '提交注销申请' }));
    expect(apiMock.mock.requestAccountDeletion).not.toHaveBeenCalled();
    expect(await screen.findByText('确认提交注销申请')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '确认注销' }));

    await waitFor(() => {
      expect(apiMock.mock.requestAccountDeletion).toHaveBeenCalledWith({
        reason: '切换工作区',
      });
    });
    expect(await screen.findByText('注销申请已提交，当前状态：待处理')).toBeInTheDocument();
  });
});
