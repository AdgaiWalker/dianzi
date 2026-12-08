import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import {
  DEFAULT_FRAMEWORK_CONFIG,
  POST_TAG_TONES,
  getErrorMessage,
  normalizeFrameworkConfig,
  type FrameworkConfig,
  type FrameworkFeaturesConfig,
  type FrameworkPostTag,
  type PostTagTone,
  type SiteConfigRecord,
} from "@dianzi/shared";
import { ConfirmDialog, type ConfirmDialogRequest } from "../components/ConfirmDialog";
import { DataState } from "../components/DataState";
import { PageShell } from "../components/PageShell";
import { useApiResource } from "../components/useApiResource";
import { adminEpisodeLogger, shouldPreventImeEnter, useDirtyInput, useImeGuard } from "../lib/ux";
import type { PageProps } from "../types";
import {
  getFrameworkConfig,
  getSiteConfigs,
  updateFrameworkConfig,
  updateSiteConfig,
} from "../services/api";

const FEATURE_ITEMS: Array<{
  key: keyof FrameworkFeaturesConfig;
  label: string;
  hint: string;
}> = [
  { key: "ideasEnabled", label: "点子池", hint: "启用想法收集、结构化拆解与协作推进" },
  { key: "discussionsEnabled", label: "讨论区", hint: "启用空间内的开放问答与议题回复" },
  { key: "verificationEnabled", label: "成员核验", hint: "启用基于自定义字段的成员身份核验" },
  { key: "aiAssistEnabled", label: "AI 协作辅助", hint: "启用零明文护栏保护的 AI 检索与草稿辅助" },
];

const POST_TAG_TONE_LABELS: Record<PostTagTone, string> = {
  neutral: "中性 (neutral)",
  info: "信息 (info)",
  success: "正向 (success)",
  warning: "提醒 (warning)",
  accent: "强调 (accent)",
};

export function ConfigPage({
  site,
  token,
  frameworkConfig: initialFrameworkConfig,
  onFrameworkConfigChange,
}: PageProps) {
  const loadFramework = useCallback(
    (signal?: AbortSignal) => getFrameworkConfig(site, signal),
    [site],
  );
  const frameworkResource = useApiResource(loadFramework);

  const loadSiteConfigs = useCallback(
    (signal?: AbortSignal) => getSiteConfigs(site, token, signal),
    [site, token],
  );
  const siteConfigsResource = useApiResource(loadSiteConfigs);

  const activeFrameworkConfig = useMemo(
    () =>
      frameworkResource.data ??
      (initialFrameworkConfig
        ? normalizeFrameworkConfig(initialFrameworkConfig)
        : DEFAULT_FRAMEWORK_CONFIG),
    [frameworkResource.data, initialFrameworkConfig],
  );
  const items = siteConfigsResource.data?.items ?? [];

  return (
    <PageShell title="系统配置">
      <div className="space-y-10">
        <DataState
          loading={frameworkResource.loading && !initialFrameworkConfig && !frameworkResource.data}
          error={frameworkResource.error && !initialFrameworkConfig && !frameworkResource.data ? frameworkResource.error : null}
          empty={false}
          emptyText="暂无框架配置"
          onRetry={frameworkResource.refresh}
          onCancel={frameworkResource.cancel}
        >
          <FrameworkConfigEditor
            site={site}
            token={token}
            config={activeFrameworkConfig}
            onSaved={(saved) => {
              onFrameworkConfigChange?.(saved);
              frameworkResource.refresh();
            }}
          />
        </DataState>

        <section className="section-divider">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">工作区配置项</h2>
            <span className="ux-tabular text-xs text-neutral-500" data-tabular="true">
              {items.length} 项
            </span>
          </div>
          <DataState
            loading={siteConfigsResource.loading}
            error={siteConfigsResource.error}
            empty={items.length === 0}
            emptyText="暂无工作区原始配置"
            onRetry={siteConfigsResource.refresh}
            onCancel={siteConfigsResource.cancel}
          >
            <div className="grid gap-8">
              {items.map((item, index) => (
                <ConfigEditor
                  key={item.id}
                  item={item}
                  inputId={index === 0 ? "admin-config-value" : `admin-config-value-${item.id}`}
                  site={site}
                  token={token}
                  onSaved={siteConfigsResource.refresh}
                />
              ))}
            </div>
          </DataState>
        </section>
      </div>
    </PageShell>
  );
}

interface PendingFrameworkSave {
  payload: FrameworkConfig;
  dialog: ConfirmDialogRequest;
}

interface FrameworkFieldErrors {
  brandName?: string;
  brandTagline?: string;
  heroHeadline?: string;
  searchPlaceholder?: string;
  postTags?: string;
  aiSystemRole?: string;
}

function FrameworkConfigEditor({
  site,
  token,
  config,
  onSaved,
}: {
  site: PageProps["site"];
  token: string;
  config: FrameworkConfig;
  onSaved: (next: FrameworkConfig) => void;
}) {
  const [brandName, setBrandName] = useState(config.brand.name);
  const [brandTagline, setBrandTagline] = useState(config.brand.tagline);
  const [heroHeadline, setHeroHeadline] = useState(config.labels.heroHeadline);
  const [searchPlaceholder, setSearchPlaceholder] = useState(config.labels.searchPlaceholder);
  const [aiSystemRole, setAiSystemRole] = useState(config.ai.systemRole);
  const [postTags, setPostTags] = useState<FrameworkPostTag[]>(() =>
    config.postTags.map((tag) => ({ ...tag })),
  );
  const [features, setFeatures] = useState<FrameworkFeaturesConfig>(() => ({ ...config.features }));
  const [fieldErrors, setFieldErrors] = useState<FrameworkFieldErrors>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<PendingFrameworkSave | null>(null);
  const [saving, setSaving] = useState(false);

  const structuredDirtyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const imeGuard = useImeGuard();

  const brandNameRef = useRef<HTMLInputElement | null>(null);
  const brandTaglineRef = useRef<HTMLInputElement | null>(null);
  const heroHeadlineRef = useRef<HTMLInputElement | null>(null);
  const searchPlaceholderRef = useRef<HTMLInputElement | null>(null);
  const aiSystemRoleRef = useRef<HTMLTextAreaElement | null>(null);

  const brandNameDirty = useDirtyInput(brandNameRef, {
    value: brandName,
    onChange: (nextVal) => {
      setBrandName(nextVal);
      if (nextVal.trim()) setFieldErrors((prev) => ({ ...prev, brandName: undefined }));
    },
    incomingValue: config.brand.name,
    fallback: DEFAULT_FRAMEWORK_CONFIG.brand.name,
  });

  const brandTaglineDirty = useDirtyInput(brandTaglineRef, {
    value: brandTagline,
    onChange: (nextVal) => {
      setBrandTagline(nextVal);
      if (nextVal.trim()) setFieldErrors((prev) => ({ ...prev, brandTagline: undefined }));
    },
    incomingValue: config.brand.tagline,
    fallback: DEFAULT_FRAMEWORK_CONFIG.brand.tagline,
  });

  const heroHeadlineDirty = useDirtyInput(heroHeadlineRef, {
    value: heroHeadline,
    onChange: (nextVal) => {
      setHeroHeadline(nextVal);
      if (nextVal.trim()) setFieldErrors((prev) => ({ ...prev, heroHeadline: undefined }));
    },
    incomingValue: config.labels.heroHeadline,
    fallback: DEFAULT_FRAMEWORK_CONFIG.labels.heroHeadline,
  });

  const searchPlaceholderDirty = useDirtyInput(searchPlaceholderRef, {
    value: searchPlaceholder,
    onChange: (nextVal) => {
      setSearchPlaceholder(nextVal);
      if (nextVal.trim()) setFieldErrors((prev) => ({ ...prev, searchPlaceholder: undefined }));
    },
    incomingValue: config.labels.searchPlaceholder,
    fallback: DEFAULT_FRAMEWORK_CONFIG.labels.searchPlaceholder,
  });

  const aiSystemRoleDirty = useDirtyInput(aiSystemRoleRef, {
    value: aiSystemRole,
    onChange: (nextVal) => {
      setAiSystemRole(nextVal);
      if (nextVal.trim()) setFieldErrors((prev) => ({ ...prev, aiSystemRole: undefined }));
    },
    incomingValue: config.ai.systemRole,
    fallback: DEFAULT_FRAMEWORK_CONFIG.ai.systemRole,
  });

  const { syncFromIncoming: syncBrandName } = brandNameDirty;
  const { syncFromIncoming: syncBrandTagline } = brandTaglineDirty;
  const { syncFromIncoming: syncHeroHeadline } = heroHeadlineDirty;
  const { syncFromIncoming: syncSearchPlaceholder } = searchPlaceholderDirty;
  const { syncFromIncoming: syncAiSystemRole } = aiSystemRoleDirty;

  useEffect(() => {
    syncBrandName(config.brand.name);
    syncBrandTagline(config.brand.tagline);
    syncHeroHeadline(config.labels.heroHeadline);
    syncSearchPlaceholder(config.labels.searchPlaceholder);
    syncAiSystemRole(config.ai.systemRole);
    if (!structuredDirtyRef.current) {
      setPostTags(config.postTags.map((tag) => ({ ...tag })));
      setFeatures({ ...config.features });
    }
  }, [
    config,
    syncBrandName,
    syncBrandTagline,
    syncHeroHeadline,
    syncSearchPlaceholder,
    syncAiSystemRole,
  ]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleImeKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (shouldPreventImeEnter(imeGuard, event)) {
      event.preventDefault();
    }
  };

  const updateTag = (index: number, patch: Partial<FrameworkPostTag>) => {
    structuredDirtyRef.current = true;
    setFieldErrors((prev) => ({ ...prev, postTags: undefined }));
    setPostTags((prev) => prev.map((tag, i) => (i === index ? { ...tag, ...patch } : tag)));
  };

  const addTag = () => {
    structuredDirtyRef.current = true;
    setFieldErrors((prev) => ({ ...prev, postTags: undefined }));
    setPostTags((prev) => [
      ...prev,
      {
        id: `tag-${prev.length + 1}`,
        label: `新标签 ${prev.length + 1}`,
        tone: "neutral",
      },
    ]);
  };

  const removeTag = (index: number) => {
    if (postTags.length <= 1) return;
    structuredDirtyRef.current = true;
    setPostTags((prev) => prev.filter((_, i) => i !== index));
  };

  const toggleFeature = (key: keyof FrameworkFeaturesConfig) => {
    structuredDirtyRef.current = true;
    setFeatures((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    setStatusMessage(null);
    setSubmitError(null);

    const rawBrandName = (brandNameRef.current?.value ?? brandName).trim();
    const rawBrandTagline = (brandTaglineRef.current?.value ?? brandTagline).trim();
    const rawHeroHeadline = (heroHeadlineRef.current?.value ?? heroHeadline).trim();
    const rawSearchPlaceholder = (searchPlaceholderRef.current?.value ?? searchPlaceholder).trim();
    const rawAiSystemRole = (aiSystemRoleRef.current?.value ?? aiSystemRole).trim();

    const nextErrors: FrameworkFieldErrors = {};
    if (!rawBrandName) nextErrors.brandName = "请输入品牌名称";
    if (!rawBrandTagline) nextErrors.brandTagline = "请输入品牌标语";
    if (!rawHeroHeadline) nextErrors.heroHeadline = "请输入首页主标题";
    if (!rawSearchPlaceholder) nextErrors.searchPlaceholder = "请输入搜索占位文案";

    const cleanedTags = postTags
      .map((tag) => ({
        id: tag.id.trim().toLowerCase(),
        label: tag.label.trim(),
        tone: tag.tone,
      }))
      .filter((tag) => tag.id.length > 0 && tag.label.length > 0);
    if (cleanedTags.length === 0 || cleanedTags.length !== postTags.length) {
      nextErrors.postTags = "请至少保留 1 个完整标签，且每项标识与名称不能为空";
    }

    if (!rawAiSystemRole) nextErrors.aiSystemRole = "请输入 AI 系统角色说明";

    setFieldErrors(nextErrors);

    if (nextErrors.brandName) {
      brandNameRef.current?.focus();
      adminEpisodeLogger.record({
        action: "admin_framework_config_missing_field",
        tier: "L0",
        outcome: "recovered",
        durationMs: 0,
        triggers: ["missing_brand_name"],
      });
      return;
    }
    if (nextErrors.brandTagline) {
      brandTaglineRef.current?.focus();
      return;
    }
    if (nextErrors.heroHeadline) {
      heroHeadlineRef.current?.focus();
      return;
    }
    if (nextErrors.searchPlaceholder) {
      searchPlaceholderRef.current?.focus();
      return;
    }
    if (nextErrors.postTags) {
      const firstTagInput = document.querySelector("#admin-fw-tag-id-0") as HTMLInputElement | null;
      firstTagInput?.focus();
      return;
    }
    if (nextErrors.aiSystemRole) {
      aiSystemRoleRef.current?.focus();
      return;
    }

    const nextConfig = normalizeFrameworkConfig({
      ...config,
      brand: {
        ...config.brand,
        name: rawBrandName,
        tagline: rawBrandTagline,
      },
      labels: {
        ...config.labels,
        heroHeadline: rawHeroHeadline,
        searchPlaceholder: rawSearchPlaceholder,
      },
      postTags: cleanedTags,
      features,
      ai: {
        ...config.ai,
        systemRole: rawAiSystemRole,
      },
    });

    const enabledCount = FEATURE_ITEMS.filter((item) => nextConfig.features[item.key]).length;

    setPendingSave({
      payload: nextConfig,
      dialog: {
        title: "确认更新框架运行时配置",
        impactScope:
          "保存后将立即覆盖线上运行时配置，并同步更新前台品牌文案、标签选项、功能模块与 AI 角色提示，同时写入审计日志。",
        targetSummary: `品牌 ${nextConfig.brand.name} · 标签 ${nextConfig.postTags.length} 项 · 已启用功能 ${enabledCount}/${FEATURE_ITEMS.length}`,
        confirmLabel: "确认应用",
        tone: "danger",
        actionName: "admin_framework_config_save",
      },
    });
  };

  const executeSave = async () => {
    if (!pendingSave) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSaving(true);
    setStatusMessage(null);
    setSubmitError(null);

    try {
      const saved = await updateFrameworkConfig(site, token, pendingSave.payload, controller.signal);
      if (controller.signal.aborted) return;
      brandNameDirty.resetDirty();
      brandTaglineDirty.resetDirty();
      heroHeadlineDirty.resetDirty();
      searchPlaceholderDirty.resetDirty();
      aiSystemRoleDirty.resetDirty();
      structuredDirtyRef.current = false;
      setPendingSave(null);
      setStatusMessage("框架运行时配置已保存");
      onSaved(saved);
    } catch (err) {
      if (controller.signal.aborted) return;
      setSubmitError(getErrorMessage(err, "框架运行时配置保存失败"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSaving(false);
      }
    }
  };

  return (
    <>
      <form
        id="admin-framework-config-form"
        className="detail-panel"
        noValidate
        onSubmit={handleSubmit}
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">框架运行时配置</h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              在线调整品牌、文案、讨论标签、功能开关与 AI 系统角色，保存后即时生效。
            </p>
          </div>
          <button
            id="admin-primary-action"
            className="primary-button ux-btn-squish"
            type="submit"
            aria-busy={saving}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {saving ? "保存中" : "保存框架配置"}
          </button>
        </div>

        {statusMessage && (
          <div role="status" className="notice-line">
            {statusMessage}
          </div>
        )}
        {submitError && (
          <div role="alert" className="error-line">
            {submitError}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="admin-fw-brand-name" className="block text-sm font-medium text-neutral-700">
              品牌名称 (brand.name)
            </label>
            <input
              id="admin-fw-brand-name"
              ref={brandNameRef}
              name="brandName"
              required
              className="text-input"
              value={brandName}
              aria-invalid={fieldErrors.brandName ? "true" : "false"}
              aria-describedby={fieldErrors.brandName ? "admin-fw-brand-name-error" : undefined}
              onCompositionStart={imeGuard.onCompositionStart}
              onCompositionEnd={() => imeGuard.onCompositionEnd()}
              onKeyDown={handleImeKeyDown}
              onChange={(event) => {
                brandNameDirty.markDirty();
                setBrandName(event.target.value);
                if (event.target.value.trim()) {
                  setFieldErrors((prev) => ({ ...prev, brandName: undefined }));
                }
              }}
            />
            {fieldErrors.brandName && (
              <p id="admin-fw-brand-name-error" className="error-msg" role="alert">
                {fieldErrors.brandName}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="admin-fw-brand-tagline" className="block text-sm font-medium text-neutral-700">
              品牌标语 (brand.tagline)
            </label>
            <input
              id="admin-fw-brand-tagline"
              ref={brandTaglineRef}
              name="brandTagline"
              required
              className="text-input"
              value={brandTagline}
              aria-invalid={fieldErrors.brandTagline ? "true" : "false"}
              aria-describedby={fieldErrors.brandTagline ? "admin-fw-brand-tagline-error" : undefined}
              onCompositionStart={imeGuard.onCompositionStart}
              onCompositionEnd={() => imeGuard.onCompositionEnd()}
              onKeyDown={handleImeKeyDown}
              onChange={(event) => {
                brandTaglineDirty.markDirty();
                setBrandTagline(event.target.value);
                if (event.target.value.trim()) {
                  setFieldErrors((prev) => ({ ...prev, brandTagline: undefined }));
                }
              }}
            />
            {fieldErrors.brandTagline && (
              <p id="admin-fw-brand-tagline-error" className="error-msg" role="alert">
                {fieldErrors.brandTagline}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="admin-fw-hero-headline" className="block text-sm font-medium text-neutral-700">
              首页主标题 (labels.heroHeadline)
            </label>
            <input
              id="admin-fw-hero-headline"
              ref={heroHeadlineRef}
              name="heroHeadline"
              required
              className="text-input"
              value={heroHeadline}
              aria-invalid={fieldErrors.heroHeadline ? "true" : "false"}
              aria-describedby={fieldErrors.heroHeadline ? "admin-fw-hero-headline-error" : undefined}
              onCompositionStart={imeGuard.onCompositionStart}
              onCompositionEnd={() => imeGuard.onCompositionEnd()}
              onKeyDown={handleImeKeyDown}
              onChange={(event) => {
                heroHeadlineDirty.markDirty();
                setHeroHeadline(event.target.value);
                if (event.target.value.trim()) {
                  setFieldErrors((prev) => ({ ...prev, heroHeadline: undefined }));
                }
              }}
            />
            {fieldErrors.heroHeadline && (
              <p id="admin-fw-hero-headline-error" className="error-msg" role="alert">
                {fieldErrors.heroHeadline}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="admin-fw-search-placeholder"
              className="block text-sm font-medium text-neutral-700"
            >
              搜索占位文案 (labels.searchPlaceholder)
            </label>
            <input
              id="admin-fw-search-placeholder"
              ref={searchPlaceholderRef}
              name="searchPlaceholder"
              required
              className="text-input"
              value={searchPlaceholder}
              aria-invalid={fieldErrors.searchPlaceholder ? "true" : "false"}
              aria-describedby={
                fieldErrors.searchPlaceholder ? "admin-fw-search-placeholder-error" : undefined
              }
              onCompositionStart={imeGuard.onCompositionStart}
              onCompositionEnd={() => imeGuard.onCompositionEnd()}
              onKeyDown={handleImeKeyDown}
              onChange={(event) => {
                searchPlaceholderDirty.markDirty();
                setSearchPlaceholder(event.target.value);
                if (event.target.value.trim()) {
                  setFieldErrors((prev) => ({ ...prev, searchPlaceholder: undefined }));
                }
              }}
            />
            {fieldErrors.searchPlaceholder && (
              <p id="admin-fw-search-placeholder-error" className="error-msg" role="alert">
                {fieldErrors.searchPlaceholder}
              </p>
            )}
          </div>
        </div>

        <div className="section-divider mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">讨论标签 (postTags)</h3>
              <span className="ux-tabular text-xs text-neutral-500" data-tabular="true">
                共 {postTags.length} 个标签
              </span>
            </div>
            <button
              id="admin-fw-add-tag"
              type="button"
              className="ghost-button ux-btn-squish"
              onClick={addTag}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              添加标签
            </button>
          </div>

          <div className="space-y-2.5">
            {postTags.map((tag, index) => (
              <div
                key={`tag-row-${index}`}
                className="grid gap-2.5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-center"
              >
                <input
                  id={`admin-fw-tag-id-${index}`}
                  aria-label={`标签 ${index + 1} 标识`}
                  className="text-input mt-0 min-h-10"
                  value={tag.id}
                  placeholder="slug 标识"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  onCompositionStart={imeGuard.onCompositionStart}
                  onCompositionEnd={() => imeGuard.onCompositionEnd()}
                  onKeyDown={handleImeKeyDown}
                  onChange={(event) => updateTag(index, { id: event.target.value })}
                />
                <input
                  id={`admin-fw-tag-label-${index}`}
                  aria-label={`标签 ${index + 1} 显示名称`}
                  className="text-input mt-0 min-h-10"
                  value={tag.label}
                  placeholder="显示名称"
                  onCompositionStart={imeGuard.onCompositionStart}
                  onCompositionEnd={() => imeGuard.onCompositionEnd()}
                  onKeyDown={handleImeKeyDown}
                  onChange={(event) => updateTag(index, { label: event.target.value })}
                />
                <select
                  id={`admin-fw-tag-tone-${index}`}
                  aria-label={`标签 ${index + 1} 语义色`}
                  className="select-input w-full"
                  value={tag.tone}
                  onChange={(event) => updateTag(index, { tone: event.target.value as PostTagTone })}
                >
                  {POST_TAG_TONES.map((tone) => (
                    <option key={tone} value={tone}>
                      {POST_TAG_TONE_LABELS[tone]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="quiet-button ux-btn-squish"
                  aria-label={`移除标签 ${tag.label || index + 1}`}
                  disabled={postTags.length <= 1}
                  onClick={() => removeTag(index)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          {fieldErrors.postTags && (
            <p id="admin-fw-post-tags-error" className="error-msg" role="alert">
              {fieldErrors.postTags}
            </p>
          )}
        </div>

        <div className="section-divider mt-6">
          <h3 className="mb-3 text-sm font-semibold text-ink">功能模块开关 (features)</h3>
          <div className="table-list">
            {FEATURE_ITEMS.map((item) => {
              const enabled = features[item.key];
              return (
                <div className="table-row" key={item.key}>
                  <div>
                    <div className="font-medium text-ink">{item.label}</div>
                    <div className="mt-0.5 text-xs text-neutral-500">
                      {item.key} · {item.hint}
                    </div>
                  </div>
                  <button
                    id={`admin-fw-feature-${item.key}`}
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={`${item.label}（${enabled ? "已开启" : "已关闭"}）`}
                    className={`${enabled ? "primary-button" : "ghost-button"} ux-btn-squish min-w-16`}
                    onClick={() => toggleFeature(item.key)}
                  >
                    {enabled ? "ON" : "OFF"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="section-divider mt-6">
          <label htmlFor="admin-fw-ai-system-role" className="block text-sm font-medium text-neutral-700">
            AI 系统角色 (ai.systemRole)
          </label>
          <textarea
            id="admin-fw-ai-system-role"
            ref={aiSystemRoleRef}
            name="aiSystemRole"
            required
            className="json-editor mt-1.5 min-h-24 font-sans"
            value={aiSystemRole}
            aria-invalid={fieldErrors.aiSystemRole ? "true" : "false"}
            aria-describedby={fieldErrors.aiSystemRole ? "admin-fw-ai-system-role-error" : undefined}
            onCompositionStart={imeGuard.onCompositionStart}
            onCompositionEnd={() => imeGuard.onCompositionEnd()}
            onKeyDown={handleImeKeyDown}
            onChange={(event) => {
              aiSystemRoleDirty.markDirty();
              setAiSystemRole(event.target.value);
              if (event.target.value.trim()) {
                setFieldErrors((prev) => ({ ...prev, aiSystemRole: undefined }));
              }
            }}
          />
          {fieldErrors.aiSystemRole && (
            <p id="admin-fw-ai-system-role-error" className="error-msg" role="alert">
              {fieldErrors.aiSystemRole}
            </p>
          )}
        </div>

      </form>

      <ConfirmDialog
        request={pendingSave?.dialog ?? null}
        busy={saving}
        onCancel={() => setPendingSave(null)}
        onAbortInFlight={() => {
          abortRef.current?.abort();
          setSaving(false);
          setPendingSave(null);
        }}
        onConfirm={() => void executeSave()}
      />
    </>
  );
}

interface PendingConfigSave {
  parsed: Record<string, unknown>;
  dialog: ConfirmDialogRequest;
}

function ConfigEditor({
  item,
  inputId,
  site,
  token,
  onSaved,
}: {
  item: SiteConfigRecord;
  inputId: string;
  site: PageProps["site"];
  token: string;
  onSaved: () => void;
}) {
  const serializedIncoming = useMemo(() => JSON.stringify(item.value, null, 2), [item.value]);
  const [value, setValue] = useState(serializedIncoming);
  const [message, setMessage] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<PendingConfigSave | null>(null);
  const [saving, setSaving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  const editorDirty = useDirtyInput(editorRef, {
    value,
    onChange: (nextVal) => {
      setValue(nextVal);
      setJsonError(null);
    },
    incomingValue: serializedIncoming,
    fallback: "{}",
  });

  const { syncFromIncoming } = editorDirty;

  useEffect(() => {
    syncFromIncoming(serializedIncoming);
  }, [serializedIncoming, syncFromIncoming]);

  const requestSave = () => {
    setMessage(null);
    setJsonError(null);
    const currentRaw = editorRef.current?.value ?? value;
    try {
      const parsed = JSON.parse(currentRaw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setJsonError("配置必须是 JSON 对象");
        editorRef.current?.focus();
        return;
      }
      setPendingSave({
        parsed,
        dialog: {
          title: "确认覆写工作区配置",
          impactScope: "保存后将直接覆写线上运行时配置，并写入审计日志。",
          targetSummary: `配置项 ${item.key} · 工作区 ${item.site} · 字段数 ${Object.keys(parsed).length}`,
          confirmLabel: "确认保存",
          tone: "danger",
          actionName: "admin_config_save",
        },
      });
    } catch (err) {
      setJsonError(getErrorMessage(err, "JSON 格式无效，请修正后再保存"));
      editorRef.current?.focus();
    }
  };

  const executeSave = async () => {
    if (!pendingSave) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSaving(true);
    setMessage(null);

    try {
      await updateSiteConfig(site, token, item.id, { value: pendingSave.parsed }, controller.signal);
      if (controller.signal.aborted) return;
      editorDirty.resetDirty();
      setPendingSave(null);
      setMessage("配置已保存");
      onSaved();
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessage(getErrorMessage(err, "配置保存失败"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setSaving(false);
      }
    }
  };

  return (
    <section className="detail-panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <label htmlFor={inputId} className="block font-semibold text-ink">
            {item.key}
          </label>
          <p className="log-time ux-tabular text-xs text-neutral-500" data-tabular="true">
            {item.site} · {new Date(item.updatedAt).toLocaleString("zh-CN")}
          </p>
        </div>
        <button className="primary-button ux-btn-squish" type="button" onClick={requestSave}>
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          保存
        </button>
      </div>
      <textarea
        id={inputId}
        ref={editorRef}
        className="json-editor"
        value={value}
        aria-invalid={jsonError ? "true" : "false"}
        aria-describedby={jsonError ? `${inputId}-error` : undefined}
        onChange={(event) => {
          editorDirty.markDirty();
          setValue(event.target.value);
          setJsonError(null);
        }}
      />
      {jsonError && (
        <p id={`${inputId}-error`} className="error-msg" role="alert">
          {jsonError}
        </p>
      )}
      {message && (
        <div role="status" className="mt-3 text-sm text-neutral-600">
          {message}
        </div>
      )}

      <ConfirmDialog
        request={pendingSave?.dialog ?? null}
        busy={saving}
        onCancel={() => setPendingSave(null)}
        onAbortInFlight={() => {
          abortRef.current?.abort();
          setSaving(false);
          setPendingSave(null);
        }}
        onConfirm={() => void executeSave()}
      />
    </section>
  );
}
