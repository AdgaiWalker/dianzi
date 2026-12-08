import {
  DEFAULT_DIRECTORY_ITEMS,
  DEFAULT_ENTRIES,
  DEFAULT_FRAMEWORK_CONFIG,
  DEFAULT_SPACES,
  DEFAULT_WORKSPACE_ID,
} from "@dianzi/shared";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { hashPassword } from "../lib/auth";
import {
  articles,
  contentRecords,
  ideas,
  ideaStructures,
  knowledgeBases,
  legalDocuments,
  posts,
  siteConfigs,
  users,
  workspaces,
} from "../db/schema";
import { db, pool } from "../db/client";
import { refreshSearchDocumentsInDb } from "../data/postgres";
import { backfillAccountsForExistingUsers } from "../modules/identity/repository";

config();

const spaceIndex = new Map(DEFAULT_SPACES.map((space, index) => [space.id, index + 1]));

async function seed() {
  if (!db) {
    console.log(
      JSON.stringify({
        skipped: true,
        reason: "DATABASE_URL is not set",
        spaces: DEFAULT_SPACES.length,
        entries: DEFAULT_ENTRIES.length,
      }),
    );
    return;
  }

  await db.execute(sql`
    truncate table
      idea_edges,
      idea_responses,
      idea_reactions,
      idea_structures,
      ideas,
      reports,
      moderation_tasks,
      audit_logs,
      account_deletion_requests,
      user_consents,
      legal_documents,
      site_configs,
      search_documents,
      content_comments,
      content_likes,
      content_versions,
      content_records,
      directory_favorites,
      solution_exports,
      solution_feedbacks,
      solutions,
      behavior_events,
      ai_call_logs,
      quota_ledger,
      quotas,
      payment_orders,
      application_requests,
      invite_codes,
      search_logs,
      notifications,
      favorites,
      auth_requests,
      activities,
      feedbacks,
      post_replies,
      posts,
      articles,
      knowledge_bases,
      trust_events,
      member_profiles,
      level_change_logs,
      credentials,
      users,
      accounts,
      workspaces
    restart identity cascade
  `);

  await db
    .insert(workspaces)
    .values({ id: 1, code: DEFAULT_WORKSPACE_ID, name: "默认空间", isActive: true })
    .onConflictDoNothing();

  await db
    .insert(siteConfigs)
    .values([
      {
        site: DEFAULT_WORKSPACE_ID,
        key: "framework_config",
        value: DEFAULT_FRAMEWORK_CONFIG as unknown as Record<string, unknown>,
      },
      {
        site: DEFAULT_WORKSPACE_ID,
        key: "display",
        value: {
          name: DEFAULT_FRAMEWORK_CONFIG.brand.name,
          shortName: DEFAULT_FRAMEWORK_CONFIG.brand.shortName,
          tagline: DEFAULT_FRAMEWORK_CONFIG.brand.tagline,
        },
      },
    ])
    .onConflictDoUpdate({
      target: [siteConfigs.site, siteConfigs.key],
      set: {
        value: sql`excluded.value`,
        updatedAt: sql`now()`,
      },
    });

  await db
    .insert(legalDocuments)
    .values([
      {
        site: DEFAULT_WORKSPACE_ID,
        type: "terms",
        version: "2026-05-01",
        title: "用户服务协议",
        content: "使用本框架实例即表示你同意遵守内容共建规范，真实提交反馈，不发布违法、侵权或骚扰信息。",
      },
      {
        site: DEFAULT_WORKSPACE_ID,
        type: "privacy",
        version: "2026-05-01",
        title: "隐私保护政策",
        content: "本实例仅收集账号、内容互动与必要安全日志，用于提供知识协作、审核治理与账号安全保护。",
      },
    ])
    .onConflictDoUpdate({
      target: [legalDocuments.site, legalDocuments.type, legalDocuments.version],
      set: {
        title: sql`excluded.title`,
        content: sql`excluded.content`,
        publishedAt: sql`now()`,
      },
    });

  await db
    .insert(users)
    .values([
      {
        id: 1,
        username: "member",
        email: "member@example.com",
        site: DEFAULT_WORKSPACE_ID,
        role: "user",
        emailVerified: true,
        nickname: "框架成员",
        passwordHash: hashPassword("password"),
        organization: "默认组织",
        workspaceId: 1,
        trustLevel: "user",
      },
      {
        id: 2,
        username: "editor",
        email: "editor@example.com",
        site: DEFAULT_WORKSPACE_ID,
        role: "editor",
        emailVerified: true,
        nickname: "内容编辑",
        passwordHash: hashPassword("password"),
        organization: "默认组织",
        workspaceId: 1,
        trustLevel: "author",
      },
      {
        id: 3,
        username: "admin",
        email: "admin@example.com",
        site: DEFAULT_WORKSPACE_ID,
        role: "admin",
        emailVerified: true,
        nickname: "系统管理员",
        passwordHash: hashPassword("password"),
        organization: "默认组织",
        workspaceId: 1,
        trustLevel: "admin",
      },
    ])
    .onConflictDoUpdate({
      target: users.username,
      set: {
        nickname: sql`excluded.nickname`,
        email: sql`excluded.email`,
        site: sql`excluded.site`,
        role: sql`excluded.role`,
        emailVerified: sql`excluded.email_verified`,
        passwordHash: sql`excluded.password_hash`,
        organization: sql`excluded.organization`,
        workspaceId: sql`excluded.workspace_id`,
        trustLevel: sql`excluded.trust_level`,
        postCount: 0,
        articleCount: 0,
      },
    });

  await backfillAccountsForExistingUsers();

  await db
    .insert(contentRecords)
    .values(
      DEFAULT_DIRECTORY_ITEMS.map((item) => ({
        site: DEFAULT_WORKSPACE_ID,
        contentType: item.contentType,
        slug: item.slug,
        title: item.title,
        summary: item.summary,
        body: item.body,
        category: item.category,
        metadata: item.metadata,
        status: "published",
        ownerId: 3,
        publishedAt: new Date("2026-05-01T00:00:00.000Z"),
      })),
    )
    .onConflictDoUpdate({
      target: [contentRecords.site, contentRecords.contentType, contentRecords.slug],
      set: {
        title: sql`excluded.title`,
        summary: sql`excluded.summary`,
        body: sql`excluded.body`,
        category: sql`excluded.category`,
        metadata: sql`excluded.metadata`,
        status: sql`excluded.status`,
        ownerId: sql`excluded.owner_id`,
        publishedAt: sql`excluded.published_at`,
        updatedAt: sql`now()`,
      },
    });

  await db
    .insert(knowledgeBases)
    .values(
      DEFAULT_SPACES.map((space, index) => ({
        id: index + 1,
        slug: space.slug,
        title: space.title,
        description: space.description,
        ownerId: 2,
        category: space.category,
        cover: space.coverImage,
        isClaimed: true,
        claimedBy: 2,
        articleCount: space.entryIds.length,
        favoriteCount: 0,
      })),
    )
    .onConflictDoNothing();

  await db
    .insert(articles)
    .values(
      DEFAULT_ENTRIES.map((entry, index) => ({
        id: index + 1,
        kbId: spaceIndex.get(entry.spaceId ?? "") ?? 1,
        title: entry.title,
        slug: entry.id,
        content: entry.content,
        cover: entry.coverImage,
        authorId: 2,
        status: "published" as const,
        confirmedAt: new Date(entry.updatedAt ?? entry.publishedAt ?? Date.now()),
        helpfulCount: entry.likes,
        changedCount: 0,
        readCount: entry.views,
        favoriteCount: entry.likes,
        sortOrder: index,
      })),
    )
    .onConflictDoNothing();

  await db.execute(sql`select setval('articles_id_seq', coalesce((select max(id) from articles), 1), true)`);

  await db.insert(articles).values({
    kbId: 1,
    parentId: 1,
    title: "配置热更新补充说明",
    slug: "entry-config-hot-reload",
    content: "# 配置热更新补充说明\n\n管理员通过控制台更新 FrameworkConfig 后，接口会立即返回规范化后的新配置并记录审计日志。",
    authorId: 2,
    status: "published" as const,
    helpfulCount: 3,
    changedCount: 0,
    readCount: 24,
    favoriteCount: 2,
    sortOrder: DEFAULT_ENTRIES.length + 1,
  });

  await db
    .insert(posts)
    .values([
      {
        id: 1,
        kbId: spaceIndex.get("space-discussions") ?? 3,
        content: "欢迎来到默认工作区！你可以在这里发起讨论、补充知识条目，或前往点子池提交新提案。",
        tags: ["note"],
        authorId: 2,
        replyCount: 0,
        solved: false,
        readCount: 0,
        favoriteCount: 0,
      },
      {
        id: 2,
        kbId: spaceIndex.get("space-proposals") ?? 4,
        content: "建议为多工作区配置增加导入导出 JSON 模板的能力，方便快速复用配置。",
        tags: ["proposal"],
        authorId: 1,
        replyCount: 0,
        solved: false,
        readCount: 0,
        favoriteCount: 0,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(ideas)
    .values([
      {
        id: 101,
        userId: 2,
        rawInput: "希望有一个自动巡检过期知识条目并生成变更核对清单的轻量工具",
        title: "知识条目过期巡检助手",
        summary: "自动发现长期未确认的知识条目并生成人工复核清单",
        sourceType: "workflow_efficiency",
        visibility: "public",
        status: "thinking",
        gravityScore: 42,
      },
      {
        id: 102,
        userId: 2,
        rawInput: "做一个面向开源与独立项目的合规与开源协议自检面板，上线前快速排查遗漏",
        title: "项目合规自检面板",
        summary: "围绕协议条款与数据导出注销流程的上线前检查工具",
        sourceType: "tooling",
        visibility: "public",
        status: "waiting_response",
        gravityScore: 68,
      },
      {
        id: 103,
        userId: 1,
        rawInput: "支持把不同工作区的 FrameworkConfig 做可视化差异对比并一键回滚",
        title: "配置差异对比与回滚器",
        summary: "直观比较工作区配置版本差异并支持安全回滚",
        sourceType: "pain_point",
        visibility: "public",
        status: "collaborating",
        gravityScore: 36,
      },
      {
        id: 104,
        userId: 1,
        rawInput: "把长讨论串自动归纳成决策记录和待办清单，方便异步协作团队同步结论",
        title: "异步讨论结论沉淀器",
        summary: "将多轮讨论快速提炼为结构化决策与行动项",
        sourceType: "observation",
        visibility: "public",
        status: "thinking",
        gravityScore: 51,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(ideaStructures)
    .values([
      {
        id: 101,
        ideaId: 101,
        structuredTitle: "知识条目过期巡检助手",
        oneSentence: "自动发现长期未确认的知识条目并生成人工复核清单",
        sourceScene: "知识库维护过程中部分条目长期未更新导致信息失准",
        problem: "人工逐条检查过期内容成本高，难以及时触发更新",
        targetUsers: "知识库维护者与团队内容编辑",
        possibleSolutions: ["定期扫描未确认条目并推送提醒", "汇总高浏览过期条目优先复核"],
        validationSteps: ["在默认工作区跑通 180 天过期扫描", "收集维护者对提醒频率的反馈"],
        risks: ["提醒过于频繁导致通知疲劳", "需要区分常青内容与时效内容"],
        tags: ["知识管理", "自动化", "效率工具"],
      },
      {
        id: 102,
        ideaId: 102,
        structuredTitle: "项目合规自检面板",
        oneSentence: "围绕协议条款与数据导出注销流程的上线前检查工具",
        sourceScene: "新实例上线前需要核对隐私协议、同意记录与数据删除能力",
        problem: "合规检查项分散，容易在发布前遗漏关键链路",
        targetUsers: "框架部署者与独立项目维护团队",
        possibleSolutions: ["内置可配置检查清单", "自动校验接口可用性与审计留痕"],
        validationSteps: ["在 3 个测试工作区执行发布前演练", "邀请开发者补充常见检查项"],
        risks: ["不同地区法规差异需要人工复核", "不能替代正式法律意见"],
        tags: ["合规辅助", "效率工具", "开源协作"],
      },
    ])
    .onConflictDoNothing();

  await db.execute(sql`select setval('ideas_id_seq', coalesce((select max(id) from ideas), 1), true)`);
  await db.execute(sql`select setval('idea_structures_id_seq', coalesce((select max(id) from idea_structures), 1), true)`);
  await db.execute(sql`select setval('workspaces_id_seq', coalesce((select max(id) from workspaces), 1), true)`);
  await db.execute(sql`select setval('users_id_seq', coalesce((select max(id) from users), 1), true)`);
  await db.execute(sql`select setval('accounts_id_seq', coalesce((select max(id) from accounts), 1), true)`);
  await db.execute(sql`select setval('credentials_id_seq', coalesce((select max(id) from credentials), 1), true)`);
  await db.execute(sql`select setval('member_profiles_id_seq', coalesce((select max(id) from member_profiles), 1), true)`);
  await db.execute(sql`select setval('level_change_logs_id_seq', coalesce((select max(id) from level_change_logs), 1), true)`);
  await db.execute(sql`select setval('legal_documents_id_seq', coalesce((select max(id) from legal_documents), 1), true)`);
  await db.execute(sql`select setval('content_records_id_seq', coalesce((select max(id) from content_records), 1), true)`);
  await db.execute(sql`select setval('knowledge_bases_id_seq', coalesce((select max(id) from knowledge_bases), 1), true)`);
  await db.execute(sql`select setval('articles_id_seq', coalesce((select max(id) from articles), 1), true)`);
  await db.execute(sql`select setval('posts_id_seq', coalesce((select max(id) from posts), 1), true)`);
  await db.execute(sql`select setval('search_documents_id_seq', coalesce((select max(id) from search_documents), 1), true)`);

  const searchDocuments = await refreshSearchDocumentsInDb(DEFAULT_WORKSPACE_ID);

  console.log(
    JSON.stringify({
      skipped: false,
      reset: true,
      workspace: DEFAULT_WORKSPACE_ID,
      spaces: DEFAULT_SPACES.length,
      entries: DEFAULT_ENTRIES.length + 1,
      directoryItems: DEFAULT_DIRECTORY_ITEMS.length,
      posts: 2,
      ideas: 4,
      searchDocuments,
    }),
  );
}

seed()
  .finally(async () => {
    await pool?.end();
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
