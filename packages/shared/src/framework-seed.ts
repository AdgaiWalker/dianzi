import type { FrameworkEntry, FrameworkSpace } from './types';

export interface FrameworkDirectorySeed {
  contentType: 'resource' | 'collection' | 'guide' | 'update';
  slug: string;
  title: string;
  summary: string;
  body: string;
  category: string;
  metadata: Record<string, unknown>;
}

/**
 * Scenario-neutral starter spaces demonstrating DIANZI framework capabilities.
 */
export const DEFAULT_SPACES: readonly FrameworkSpace[] = [
  {
    id: 'space-getting-started',
    slug: 'getting-started',
    title: '快速开始',
    description: '了解 DIANZI 通用框架的基础概念、配置项与最小工作流。',
    coverImage: '/media-placeholder.svg',
    category: 'getting-started',
    entryIds: ['entry-framework-overview', 'entry-config-guide'],
  },
  {
    id: 'space-knowledge',
    slug: 'knowledge',
    title: '知识库',
    description: '结构化沉淀条目、持续维护变更反馈与版本更新。',
    coverImage: '/media-placeholder.svg',
    category: 'knowledge',
    entryIds: ['entry-space-structure', 'entry-governance-checklist'],
  },
  {
    id: 'space-discussions',
    slug: 'discussions',
    title: '讨论区',
    description: '围绕议题发起问答、记录共识并沉淀为长期知识条目。',
    coverImage: '/media-placeholder.svg',
    category: 'discussions',
    entryIds: ['entry-search-and-ai'],
  },
  {
    id: 'space-proposals',
    slug: 'proposals',
    title: '提案池',
    description: '把零散想法结构化拆解为可讨论、可验证、可协作的提案。',
    coverImage: '/media-placeholder.svg',
    category: 'proposals',
    entryIds: ['entry-idea-workflow'],
  },
] as const;

/**
 * Scenario-neutral starter entries demonstrating framework features without any domain lock-in.
 */
export const DEFAULT_ENTRIES: readonly FrameworkEntry[] = [
  {
    id: 'entry-framework-overview',
    title: 'DIANZI 通用框架能力总览',
    summary: '配置驱动、零场景绑定，一套代码支撑知识沉淀、社区讨论与点子推进。',
    content: `# DIANZI 通用框架能力总览

## 核心架构

DIANZI 将具体业务场景完全抽离为声明式配置（\`FrameworkConfig\`），核心框架提供四大通用能力：

1. **知识空间与条目**：支持按空间组织结构化条目、嵌套子条目以及“有帮助 / 有变化”状态反馈。
2. **动态讨论流**：支持可配置的讨论标签、回复互动与已解决标记。
3. **点子推进引擎**：支持灵感提交、AI 结构化拆解、引力互动与标签相似度自动关联。
4. **治理与合规底座**：内置工作区隔离、角色权限、审核队列、审计日志、额度计费与数据导出注销闭环。

## 快速上手

管理员可在控制台的「系统配置」中修改品牌名称、工作区列表、讨论标签、认证字段与 AI 系统角色，前台界面会即时按配置渲染。`,
    coverImage: '/media-placeholder.svg',
    category: 'getting-started',
    spaceId: 'space-getting-started',
    visibility: 'public',
    views: 120,
    likes: 18,
    publishedAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T08:00:00.000Z',
  },
  {
    id: 'entry-config-guide',
    title: '使用 FrameworkConfig 自定义你的业务实例',
    summary: '无需改动源码，通过一份配置即可定义品牌、工作区、标签、成员核验与 AI 规则。',
    content: `# 使用 FrameworkConfig 自定义你的业务实例

## 可配置维度

- **品牌信息（brand）**：自定义实例名称、简称、标语和页脚说明。
- **工作区（workspaces）**：按团队、地域或业务线划分独立数据工作区，默认包含 \`default\` 工作区。
- **界面文案（labels）**：统一调整首屏标题、搜索占位词以及空间/条目/点子等核心名词。
- **讨论标签（postTags）**：自由定义发帖分类及语义色板。
- **成员核验字段（verificationFields）**：按需配置通用组织或标识核验表单。
- **AI 前置上下文（ai）**：配置助手角色与边界约束，实时作用于 AI 网关。

## 生效方式

调用 \`PUT /api/admin/framework-config\` 或在控制台保存后，新配置会持久化到数据库并立即通过 \`GET /api/framework/config\` 分发。`,
    coverImage: '/media-placeholder.svg',
    category: 'getting-started',
    spaceId: 'space-getting-started',
    visibility: 'public',
    views: 96,
    likes: 14,
    publishedAt: '2026-05-02T08:00:00.000Z',
    updatedAt: '2026-05-02T08:00:00.000Z',
  },
  {
    id: 'entry-space-structure',
    title: '空间与知识条目的持续维护机制',
    summary: '通过有效确认、变化反馈与久未维护认领扫描，保持知识库长期可用。',
    content: `# 空间与知识条目的持续维护机制

## 质量维护闭环

1. **有帮助确认**：读者确认条目仍有效时，更新确认时间戳并累计贡献记录。
2. **变化反馈**：当信息发生变更，读者提交变化说明后自动进入审核队列并通知作者核对。
3. **过期与认领扫描**：定期扫描长期未更新的条目与空间，触发提醒或维护者认领流程。

## 最佳实践

建议每个空间聚焦单一主题边界，条目正文使用清晰的二级标题与步骤列表，便于全文检索和 AI 摘要。`,
    coverImage: '/media-placeholder.svg',
    category: 'knowledge',
    spaceId: 'space-knowledge',
    visibility: 'public',
    views: 84,
    likes: 12,
    publishedAt: '2026-05-03T08:00:00.000Z',
    updatedAt: '2026-05-03T08:00:00.000Z',
  },
  {
    id: 'entry-governance-checklist',
    title: '多工作区隔离与权限治理清单',
    summary: '基于工作区作用域与角色阶梯实现细粒度访问控制、审计留痕与合规响应。',
    content: `# 多工作区隔离与权限治理清单

## 角色与作用域

- **角色阶梯**：\`visitor -> user -> editor -> reviewer -> operator -> admin\`。
- **工作区作用域**：普通成员仅可访问所属工作区数据；仅 \`admin\` 可使用 \`all\` 视图跨工作区审计。

## 合规能力

- 支持隐私政策与服务条款多版本发布及用户同意记录。
- 支持成员自助导出个人数据与提交账号注销申请，后台完成审批后自动匿名化清除关联数据。`,
    coverImage: '/media-placeholder.svg',
    category: 'knowledge',
    spaceId: 'space-knowledge',
    visibility: 'public',
    views: 72,
    likes: 10,
    publishedAt: '2026-05-04T08:00:00.000Z',
    updatedAt: '2026-05-04T08:00:00.000Z',
  },
  {
    id: 'entry-search-and-ai',
    title: '全文检索、搜索缺口分析与 AI 辅助降级',
    summary: '优先命中结构化本地内容，AI 服务不可用或额度不足时自动降级到演示模式。',
    content: `# 全文检索、搜索缺口分析与 AI 辅助降级

## 检索与补齐

- 搜索接口会同时检索条目、讨论与空间，并输出 \`exact / partial / none\` 匹配状态。
- 无结果搜索会沉淀为搜索缺口报表（\`/api/insights/search-gaps\`），帮助维护者发现最紧迫的文档空白。

## 稳健的 AI 网关

AI 网关统一负责敏感词前后置过滤、额度扣减、调用日志和抽检。未配置密钥或上游超时时，系统自动返回确定性降级响应，不阻断核心页面交互。`,
    coverImage: '/media-placeholder.svg',
    category: 'discussions',
    spaceId: 'space-discussions',
    visibility: 'public',
    views: 68,
    likes: 9,
    publishedAt: '2026-05-05T08:00:00.000Z',
    updatedAt: '2026-05-05T08:00:00.000Z',
  },
  {
    id: 'entry-idea-workflow',
    title: '点子从灵感捕捉到协作验证的四步法',
    summary: '提交原始想法、结构化整理、收集同频回应，并通过共享标签发现相关点子。',
    content: `# 点子从灵感捕捉到协作验证的四步法

## 推进流程

1. **原始捕捉**：只需一句话记录核心想法，选择来源类别与公开/私密可见性。
2. **结构化整理**：一键拆解痛点、目标受众、可行方向、最小验证步骤、潜在风险与规范化标签。
3. **引力互动与回应**：通过“需要 / 有趣 / 可协助 / 想加入”互动累计引力分，通过讨论、方案、风险、验证、资源五类回应推进细化。
4. **自动图谱关联**：系统基于倒排标签索引自动建立相似点子连边，帮助分散灵感汇聚成协作网络。`,
    coverImage: '/media-placeholder.svg',
    category: 'proposals',
    spaceId: 'space-proposals',
    visibility: 'public',
    views: 91,
    likes: 15,
    publishedAt: '2026-05-06T08:00:00.000Z',
    updatedAt: '2026-05-06T08:00:00.000Z',
  },
] as const;

/**
 * Scenario-neutral starter directory items for the generic structured catalog module.
 */
export const DEFAULT_DIRECTORY_ITEMS: readonly FrameworkDirectorySeed[] = [
  {
    contentType: 'resource',
    slug: 'framework-config-schema',
    title: 'FrameworkConfig 配置规范',
    summary: '用于声明品牌、工作区、标签、核验字段与 AI 规则的标准配置格式。',
    body: '通过标准化的 JSON 配置即可初始化一个新的 DIANZI 实例，所有字段均经确定性规范化函数兜底，防止配置缺失导致前台异常。',
    category: 'core',
    metadata: {
      tags: ['配置', '规范', '核心'],
      rating: 4.9,
      usageCount: '1.2k',
      imageUrl: '/media-placeholder.svg',
      url: '/spaces/getting-started',
      verification: 'official',
    },
  },
  {
    contentType: 'resource',
    slug: 'ai-gateway-adapter',
    title: 'AI 网关与降级适配器',
    summary: '支持 OpenAI 兼容接口、敏感词过滤、额度计费与自动演示降级的统一网关。',
    body: 'AI 网关自动注入当前工作区配置的系统角色与边界准则，确保模型回复贴合实例定位并具备可观测日志。',
    category: 'ai',
    metadata: {
      tags: ['AI 网关', '降级', '安全'],
      rating: 4.8,
      usageCount: '860',
      imageUrl: '/media-placeholder.svg',
      url: '/search',
      verification: 'official',
    },
  },
  {
    contentType: 'collection',
    slug: 'starter-playbook',
    title: '框架落地实践合集',
    summary: '从单工作区启动、权限配置到审核流与合规治理的完整路线图。',
    body: '本合集汇总了部署 DIANZI 通用框架的关键检查项，适用于知识协作、产品提案或任意自定义社区。',
    category: 'guide',
    metadata: {
      coverUrl: '/media-placeholder.svg',
      itemCount: 3,
      rating: 4.8,
      verification: 'verified',
    },
  },
  {
    contentType: 'guide',
    slug: 'launch-new-workspace',
    title: '十分钟上线一个全新工作区',
    summary: '配置工作区标识、初始化空间结构并配置审核成员的标准操作手册。',
    body: '# 十分钟上线一个全新工作区\n\n1. 在控制台配置新的工作区 ID 与展示名称。\n2. 按业务需要调整讨论标签与成员核验字段。\n3. 创建初始空间与引导条目，开启公开访问或邀请制准入。',
    category: 'guide',
    metadata: {
      collectionId: 'starter-playbook',
      author: '框架维护者',
      authorLevel: 'certified',
      readTime: '5 分钟',
      relatedResourceId: 'framework-config-schema',
      imageUrl: '/media-placeholder.svg',
      isFeatured: true,
      views: 320,
      likes: 42,
      comments: 6,
      verification: 'official',
    },
  },
  {
    contentType: 'update',
    slug: 'framework-v1-release',
    title: 'DIANZI 通用框架配置化版本发布',
    summary: '全面解耦场景依赖，支持运行时动态配置与多工作区隔离。',
    body: 'DIANZI 现已全面升级为场景无关的通用框架：所有品牌、文案、分类标签、核验字段与 AI 规则均由配置驱动。',
    category: 'core',
    metadata: {
      source: '框架发布说明',
      url: '/spaces/getting-started',
    },
  },
] as const;
