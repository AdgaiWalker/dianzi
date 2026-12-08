# 交互统计账本 (Interaction Ledger)

> **三大必授权动因与 L0–L4 梯度**：**`L0`** 系统静默承受（零弹窗 / `0 Token` 本地优先） · **`L1`** 手势隐式单次授权（只读探测，禁二次弹窗） · **`L2`** 预填作用域风险签批（涉金钱/Token、凭据安全或跨界写入，取消无损回退） · **`L3`** 高危不可逆显式确认（原生 `<dialog>` 明确影响范围，缺凭证服务端 Fail-Closed 拦截） · **`L4`** 绝对物理底线（禁明文凭据入盘、入日志或入 Prompt，同意也阻断）。
> **适用范围**：`dianzi` 通用框架 Monorepo 全量前端（`packages/web`、`packages/admin-console`、`packages/dianzi-landing`）与共享微交互守卫（`packages/shared/src/ux-guard.ts`）。本文件为项目唯一活交互账本，严禁另建散装 UX 文档或独立流程图文件。

## 1. 现行五元意图控制与按需显现契约

| 场景与意图 | 触发微行为（零打字点火） | AI/系统静默注入与自治预执行 | 人的操控手柄（手改硬锁 / 急停切手动） | 三界驻车点 & 事件标识 |
| :--- | :--- | :--- | :--- | :--- |
| 框架前台检索与快速捕获 (`packages/web`) | 聚焦主输入框输入关键词、粘贴片段或直接点击主入口 `#web-search-submit` | 静息态零教程横幅；品牌、导航、标签与文案全量由 `FrameworkConfig` 驱动；WebKit `500ms` IME 守卫防候选回车误提交；空提交经 `novalidate` 就地聚焦缺项并按需显现 `#web-onboarding-hint` | 脏输入硬锁 `data-user-dirty="true"`（`#web-search-input` / `#web-composer-input` / `#web-username`）防 `ux:background-sync` 覆写；流式列表遵循 `40px + 150ms` 滚屏图钉 | 只读检索直达 `L1`；发布写入进入 `L2` · `ui.web_primary_search` |
| 点子孵化器与零打字 AI 结构化推进 (`packages/web` `/ideas` & AI 辅助) | 在 `/ideas` 提交原始想法点击 `#web-idea-submit`、点击 AI 结构化整理，或在写作/检索中触发 AI 辅助 | `0 Token` 本地调用 `buildGuardedAiPrompt` 注入当前 `FrameworkConfig.ai`、阶段、脱敏状态与 `UX_PROMPT_NEGATIVE_GUARDRAIL` 到 `#ai-prompt-text`，拦截明文密钥后再调用网关 | 绑定 `AbortController`，点击取消或关闭后 `<= 200ms` 无损切回手动编辑并保留 `#web-idea-input` 等人类已改脏值 | 消耗模型 Token 或外部写入前签批 `L2`；命中明文触发 `L4` 硬阻断 · `ui.web_ai_assist` |
| 框架控制台无框登录与动态工作区切换 (`packages/admin-console`) | 在纯画布登录舞台 `#admin-login-form` 输入凭据或点击 `#admin-login-submit`；在多工作区下切换 `#admin-workspace-switcher` 或展开次级导航 | 静息态去卡片外壳（`.stage-shell` 无框无阴影）、收起次级运维导航 `#admin-secondary-nav`；标题与工作区选项由 `FrameworkConfig` 动态驱动；主按钮恒不置灰，缺项聚焦首项并附 `aria-invalid` + `aria-describedby` | `#admin-login-username`、`#admin-config-value` 及全部 `FrameworkConfig` 表单项启用 `bindDirtyInputGuard` 硬锁；登录与加载态配 `AbortController` 急停 | 认证与会话建立 `L2`；管理态角色/封禁/框架配置/下架/删号进 `L3` · `ui.admin_login` |
| 控制台 `FrameworkConfig` 在线编辑与高危审批 (`packages/admin-console`) | 编辑 `#admin-framework-config-form`（品牌、文案、标签、功能开关、AI 角色）或执行用户封禁、改权、站点配置覆写、审核裁决、法律文档变更、注销审批 | 静默预填目标对象 ID、当前 `FrameworkConfig` 字段与变更影响摘要，保持列表滚动位置与表格 `tabular-nums` 零抖动；`novalidate` + WebKit `500ms` IME 守卫 | 原生 `<dialog>` `ConfirmDialog` 支持 `ESC`/取消 `<= 200ms` 无损回退；手改配置输入框（`#admin-fw-brand-name` 等）受 `data-user-dirty` 保护不被后台同步冲掉 | 不可逆状态或全局框架配置变更前驻车显式确认 `L3` · `ui.admin_destructive_confirm` |
| 框架展示开屏宣纸落地页 (`packages/dianzi-landing`) | 首屏静息观察、点击主入口 `#landing-primary-cta` 或重播/暂停控制 | 遵循 `prefers-reduced-motion: reduce` 零回弹降级；阶段数字 `01`–`04` 锁定 `tabular-nums`；控制按钮采用 `.ux-btn-squish` 非对称按压离合；展示配置驱动、极简交互、AI 结构化推进与零场景锁定四项框架能力 | 随时暂停、重播或一键跳转前台，零拦截弹窗与零教程干扰 | 纯本地演示 `L0`；外链跳转手势隐式 `L1` · `ui.landing_primary_cta` |
| 兜底三件套（脱敏日志 / 平滑刷新 / 确定性降级） | 点击按需体检入口或发生网络/接口异常 | 本地 `createEpisodeLogger` 封顶 200 条并按 `L4` 规则剥离凭据；`#admin-checkup-drawer` 与 `#web-checkup-drawer` 静息态严格隐藏；异常态呈零外部依赖确定性降级 UI | 用户可一键复制中文体检单、导出脱敏 JSONL、主动刷新或取消重试，永不静默丢草稿 | 本地埋点与体检单 `L0`；主动重试请求按目标路由归属 `L1`/`L2` · `ui.fallback_checkup` |

> **第 0 条 Mode B 显式偏离登记（`packages/dianzi-landing` 品牌开屏宣纸动画）**：
> - **冲突项**：开屏叙事关键帧（`div.opening__paper` / `span.fragment` 等 `10s` 叙事时间轴）在 `ux_e2e.py audit` 运行态扫描中触发 `RULE3_RUNTIME_ANIMATION_VIOLATION`（`duration_gt_240ms`）。
> - **偏离原因**：`dianzi-landing` 为 Mode B 品牌美学保留模式，须完整保留点子框架宣纸开屏叙事体验，不可压缩为 `<= 240ms` 瞬切。
> - **替代与补偿方案**：1）所有交互按钮与状态过渡严格执行 `<= 240ms` 及 `.ux-btn-squish` 非对称离合（CSS 过渡违规 `0`、退化过渡 `0`、`CLS = 0`）；2）全部 `TB-01`..`TB-07` 墓碑与 `tabular-nums` / 320px 移动端门禁 100% 通过；3）提供随时暂停/重播与直达主入口 `#landing-primary-cta`，并在 `prefers-reduced-motion: reduce` 下完整静默收束。

## 2. Harness 内外动作与 L0–L4 授权边界全量盘点

| 授权等级 | 触及动因 | 用户交互动作 / 系统承受职责 | 绑定后端路由、能力与前端出口（100% 穷举） | 授权凭证与拒权/异常回退机制 |
| :--- | :--- | :--- | :--- | :--- |
| `L0` 系统静默承受 | 无新增风险（`0 Token`） | WebKit `500ms` IME 守卫、脏输入硬锁、滚屏 `40px+150ms` 图钉、本地封顶脱敏回合日志与中文体检单、框架配置默认归一化、健康探测与无副作用埋点 | 前端与共享能力：`normalizeFrameworkConfig`、`createImeEnterGuard`、`resolveFieldValue`、`markUserDirty`、`bindDirtyInputGuard`、`shouldAutoScrollBottom`、`createEpisodeLogger`；后端路由：`GET /api/health`、`GET /api/framework/config`、`GET /api/spaces/health`、`GET /api/directory/health`、`GET /api/identity/health`、`GET /api/ai-gateway/health`、`GET /api/insights/health`、`GET /api/notification/health`、`GET /api/analytics/health`、`GET /api/billing/health`、`GET /api/compliance/health`、`GET /api/platform/capabilities`、`GET /api/platform/feature-flags`、`POST /api/analytics/events`、`POST /api/search/logs` | 零弹窗打扰、零外部 Token 消耗；配置与本地存储异常静默降级至 `DEFAULT_FRAMEWORK_CONFIG` 与内存态，不阻断主流程 |
| `L1` 手势隐式授权 | 单次只读跨界 | 点击搜索、切换空间/条目/点子/目录详情、拉取列表/统计/收件箱/审计日志/配额/法律文档或落地页外链直达 | `GET /api/feed`、`GET /api/search`、`GET /api/search/gaps`、`GET /api/spaces`、`GET /api/spaces/:id`、`GET /api/spaces/:id/posts`、`GET /api/entries/:id`、`GET /api/me/profile`、`GET /api/me/verification`、`GET /api/ideas`、`GET /api/ideas/:id`、`GET /api/directory/items`、`GET /api/directory/items/:id`、`GET /api/directory/search`、`GET /api/directory/items/:id/comments`、`GET /api/directory/favorites`、`GET /api/directory/my-stats`、`GET /api/directory/plans`、`GET /api/directory/plans/:id`、`GET /api/directory/plans/:id/export`、`GET /api/directory/content`、`GET /api/directory/content/:id`、`GET /api/identity/me`、`GET /api/identity/oauth/github/status`、`GET /api/notification/inbox`、`GET /api/notification/email-deliveries`、`GET /api/compliance/legal-documents`、`GET /api/compliance/data-export`、`GET /api/billing/quota`、`GET /api/billing/orders`、`GET /api/admin/summary`、`GET /api/admin/audit-logs`、`GET /api/admin/site-configs`、`GET /api/admin/users`、`GET /api/admin/content`、`GET /api/admin/content-quality`、`GET /api/admin/entries/:id`、`GET /api/admin/directory/content`、`GET /api/admin/directory/content/:id`、`GET /api/billing/admin/overview`、`GET /api/moderation/tasks`、`GET /api/moderation/tasks/:id`、`GET /api/analytics/events`、`GET /api/analytics/metrics`、`GET /api/insights/search-gaps`、`GET /api/insights/content-quality`、`GET /api/insights/ai-usage`、`GET /api/ai-gateway/logs` | 单次点击/回车手势即授权，严禁二次弹窗；失败时展示确定性降级 UI，经 `AbortController` `<= 200ms` 取消并保留原输入 |
| `L2` 预填作用域签批 | 金钱/Token · 数据安全 · 跨界写入 | 登录注册与 OAuth 鉴权、调用 AI 网关或点子结构化（消耗 Token）、创建空间/条目/讨论/评论/点子/回应/点赞/收藏/提交成员核验与审核、创建计费订单、同意合规协议、标记通知已读 | 鉴权与身份：`POST /api/identity/login`、`POST /api/identity/register`、`POST /api/identity/oauth/github/start`、`GET /api/identity/oauth/github/callback`、`POST /api/identity/applications`、`POST /api/identity/invites`、`PATCH /api/identity/profile`、`POST /api/identity/email/verify`；AI 与 Token 消耗：`POST /api/ai-gateway/chat`、`POST /api/ideas/:id/structure`；工作区内容与点子写入：`POST /api/spaces`、`POST /api/entries`、`PATCH /api/entries/:id`、`POST /api/entries/:id/helpful`、`POST /api/entries/:id/changed`、`POST /api/entries/:id/resolve-changed`、`POST /api/posts`、`PATCH /api/posts/:id`、`POST /api/posts/:id/replies`、`POST /api/posts/:id/solve`、`POST /api/favorites`、`POST /api/me/verification`、`POST /api/ideas`、`POST /api/ideas/:id/reactions`、`POST /api/ideas/:id/responses`、`POST /api/directory/content`、`PATCH /api/directory/content/:id`、`POST /api/directory/content/:id/submit`、`POST /api/directory/items/:id/like`、`DELETE /api/directory/items/:id/like`、`POST /api/directory/items/:id/comments`、`POST /api/directory/favorites`、`DELETE /api/directory/favorites`、`POST /api/directory/plans`、`POST /api/directory/plans/:id/feedback`、`POST /api/admin/directory/content`、`PATCH /api/admin/directory/content/:id`、`POST /api/admin/directory/content/:id/submit`、`POST /api/notification/:id/read`、`POST /api/compliance/consents`、`POST /api/billing/orders`、`POST /api/moderation/tasks` | 凭会话 Token、用户显式提交或预填作用域摘要放行；`novalidate` 校验缺项聚焦首项；AI 请求取消 `<= 200ms` 切回手动，取消零外部副作用 |
| `L3` 高危不可逆确认 | 破坏性覆盖 · 权责变更 · 账户销毁 · 资金确认 | 密码重置、用户注销申请与审批、管理员导出他人隐私数据、修改用户角色/封禁状态、覆写全局 `FrameworkConfig` 或工作区配置与功能开关、审核裁决下架、发布/变更法律文档、确认计费订单、删除方案、触发全库扫描与清理任务 | `PUT /api/admin/framework-config`、`PATCH /api/admin/site-configs/:id`、`PATCH /api/admin/users/:id/role`、`PATCH /api/admin/users/:id/status`、`PATCH /api/moderation/tasks/:id/status`、`PATCH /api/admin/directory/content/:id/status`、`POST /api/identity/password-reset/request`、`POST /api/identity/password-reset/confirm`、`POST /api/compliance/account-deletions`、`GET /api/compliance/account-deletions`、`PATCH /api/compliance/account-deletions/:id/status`、`GET /api/compliance/admin/data-export/:userId`、`POST /api/compliance/admin/legal-documents`、`PATCH /api/compliance/admin/legal-documents/:id/status`、`POST /api/billing/admin/orders/:id/confirm`、`DELETE /api/directory/plans/:id`、`POST /api/spaces/claims/scan`、`POST /api/entries/expiry/scan`、`GET /api/cron/daily` | 前端必经原生 `<dialog>` `ConfirmDialog` / `LightDismissDialog` 明确说明影响范围与后果，`ESC`/取消 `<= 200ms` 无损回退；后端 `authMiddleware` + 角色校验、工作区隔离与 `CRON_SECRET` Fail-Closed 拦截 |
| `L4` 不可越界物理底线 | 防凭据明文泄密 · 防无护栏 AI 诱导 · 防伪造越权 | 即使操作者同意，亦物理阻断明文密钥/密码/私钥/Token 进入 AI Prompt、交互回合日志或持久存储，强制注入负向安全护栏并校验跨工作区权限边界 | `sanitizeCredentials`、`containsRawCredentials`、`buildGuardedAiPrompt`、`UX_PROMPT_NEGATIVE_GUARDRAIL`、`classifyHarnessRisk`、`createEpisodeLogger`（`packages/shared/src/ux-guard.ts`）；后端 `authMiddleware`（`x-dianzi-workspace: all` 跨工作区 `403` 拦截）；前端 `#ai-prompt-text` / `#admin-ai-prompt` / `[data-ai-prompt]` | 硬阻断并即时脱敏为 `[REDACTED*]` 占位符；AI 提示词永驻禁明文凭据负向护栏；无豁免后门 |

## 3. UX/UI 跨界授权与系统承受状态流向图

```mermaid
flowchart TD
    subgraph S1["1. 用户自然微行为层 (零打字点火与急停)"]
        U_ACT["用户微行为: 点击主入口 / 检索 / 粘贴 / 手改配置或字段"]
        U_ABORT["用户刹车: ESC / 取消按钮 / 关闭 dialog"]
    end
    subgraph S2["2. Harness 内系统静默承受层 (L0 · 0 Token · L4 底线)"]
        S_IME["WebKit 500ms IME 回车守卫与 novalidate 缺项聚焦"]
        S_DIRTY["脏输入硬锁 (human > ai > default · data-user-dirty)"]
        S_FLOOR["L4 物理底线校验 (sanitizeCredentials + 禁明文护栏)"]
    end
    subgraph S3["3. 三界风险授权闸门 (L1 / L2 / L3)"]
        G_L1["L1 手势隐式单次只读放行"]
        G_L2["L2 预填作用域签批 (金钱/Token/安全/跨界写)"]
        G_L3["L3 原生 dialog 高危不可逆显式确认 (Fail-Closed)"]
    end
    subgraph S4["4. Harness 外受控执行与兜底三件套"]
        EXEC_OK["受控执行 -> 局部刷新 + 40px/150ms 滚屏图钉 + 脱敏回合日志"]
        FALLBACK["<= 200ms 释放控件 -> 保留脏输入 + 0 Token 脱敏指引与降级 UI"]
    end

    U_ACT --> S_IME --> S_DIRTY --> S_FLOOR
    S_FLOOR -->|"命中明文密钥或物理红线 (L4)"| FALLBACK
    S_FLOOR -->|"纯本地消化 (L0)"| EXEC_OK
    S_FLOOR -->|"只读探测 (L1)"| G_L1 --> EXEC_OK
    S_FLOOR -->|"触及 Token/安全/写入 (L2)"| G_L2
    S_FLOOR -->|"不可逆高危变更 (L3)"| G_L3
    G_L2 -->|"用户确认放行"| EXEC_OK
    G_L2 -->|"用户取消或超时"| FALLBACK
    G_L3 -->|"显式确认且鉴权通过"| EXEC_OK
    G_L3 -->|"用户拒权或 Fail-Closed"| FALLBACK
    U_ABORT --> FALLBACK
```

## 4. 否决墓碑表（Anti-Pattern Tombstones · 防回退硬禁令）

> 新会话动刀前必读：以下方案经实战证伪已砍除，除非第 5 节对应假设被真实日志数据推翻，严禁以任何形式加回代码。`ux_e2e.py audit <url> --ledger INTERACTION_LEDGER.md` 将直接在真实浏览器中执行第四列机器断言。

| 墓碑编号 | 已否决反模式（禁止回退） | 认知损耗根因 | 机器断言 (`rule:selector`) |
| :--- | :--- | :--- | :--- |
| `TB-01` | 背景衬底 + 居中圆角白卡片套小卡与胶囊堆叠壳 | 多层外框与阴影喧宾夺主，造成后台模板压迫感并稀释首屏唯一焦点 | `borderless_shell:.stage-shell,.web-stage,.landing-stage` |
| `TB-02` | 首屏静息态裸露常驻教程横幅、11 项平铺侧栏或体验体检抽屉 | 用户尚未发起意图前强行征收阅读与选择注意力税 | `rest_hidden:#admin-secondary-nav,#admin-checkup-drawer,#web-onboarding-hint,#web-checkup-drawer` |
| `TB-03` | 前置未填时将主入口按钮设为 `disabled` 锁死或前置弹选择器 | 置灰死锁切断行为触发补齐链路，产生 Dead Click 挫败感 | `primary_enabled:#admin-login-submit,#admin-primary-action,#web-search-submit,#web-login-submit,#web-idea-submit,#landing-primary-cta` |
| `TB-04` | 绑定按需就地补齐的必填表单漏写 `novalidate` | 浏览器原生验证气泡截胡提交事件，阻断自定义聚焦与可访问性错误提示 | `form_novalidate:#admin-login-form,#admin-framework-config-form,#web-search-form,#web-composer-form,#web-login-form,#web-space-create-form,#web-verification-form,#web-idea-form` |
| `TB-05` | AI 代办/辅助提示词缺失禁明文凭据负向护栏或混入密钥载荷 | 外部或本地 AI 缺少负向边界会诱导用户在输入中粘贴密码、私钥或 API Key 明文 | `prompt_guard:#ai-prompt-text,#admin-ai-prompt,[data-ai-prompt]` |
| `TB-06` | 后台轮询或 `ux:background-sync` 强行覆写用户手改脏输入框 | 用户刚编辑的检索词、登录名、点子草稿或框架配置值被后台状态刷新静默冲掉，剥夺人类控制权 | `dirty_input_pinned:#admin-login-username,#admin-config-value,#admin-fw-brand-name,#admin-fw-brand-tagline,#admin-fw-hero-headline,#admin-fw-search-placeholder,#admin-fw-ai-system-role,#web-search-input,#web-composer-input,#web-username,#web-idea-input` |
| `TB-07` | 带外边框的输入壳或面板容器内给子按钮叠加第二层显式边框 | 双线套娃破坏 Retina 光学层级与单闭合视觉边界 | `single_stroke_border:.ux-single-stroke,[data-ux-single-stroke]` |

## 5. 体验假设与数据翻案阈值（Hypotheses & Thresholds）

> 迭代依据：`ux_e2e.py log <episodes.jsonl> --ledger INTERACTION_LEDGER.md` 自动读取第五列与真实脱敏回合日志对账。样本未达下限或指标未越界时判定 `HOLD`（保持极简勿动）；越界时判定 `FALSIFIED`（启动定向迭代）。

| 假设编号 | 当前极简决策与假设 | 观测指标 | 保持现状条件 | 允许翻案阈值 |
| :--- | :--- | :--- | :--- | :--- |
| `HYP-01` | 控制台静息态收起低频次级运维导航，前台隐藏常驻教程（假设多数访问仅需唯一主入口） | 首屏 3 秒直穿率 `fast_pierce_rate` | `< 0.40` 或样本 `< 5` | `fast_pierce_rate >= 0.40 (min_episodes=5)` |
| `HYP-02` | 主入口直达默认搜索/登录/点子孵化/开屏跳转策略而不前置弹选择器（假设默认解覆盖主流路径） | 默认方案未响应降级率 `scheme_fallback_rate` | `< 0.50` 或尝试 `< 4` | `scheme_fallback_rate >= 0.50 (min_attempts=4)` |
| `HYP-03` | 缺项提交时通过 `novalidate` 聚焦首项并就地展开极简提示，不提前占屏 | 触发后纯交互放弃率 `ui_abandon_rate` | `< 0.40` 或触发 `< 4` | `ui_abandon_rate >= 0.40 (min_triggers=4)` |
| `HYP-04` | 次级运维“更多”区与体检单抽屉默认收起且不设常驻浮动工具栏 | 重复手动切换次数 `repeat_manual_count` | `< 3` 或样本 `< 5` | `repeat_manual_count >= 3 (min_episodes=5)` |
| `HYP-05` | AI 辅助与点子结构化经 `0 Token` 本地编译脱敏提示词并附 `AbortController` 一键回退手动 | AI 代办后纯交互放弃率 `ai_abandon_rate` | `< 0.50` 或复制 `< 4` | `ai_abandon_rate >= 0.50 (min_ai_copied=4)` |
