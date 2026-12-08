import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  GitBranch,
  Lightbulb,
  LoaderCircle,
  MessageSquare,
  Sparkles,
  Square,
  Tag,
  X,
} from 'lucide-react';
import {
  bindDirtyInputGuard,
  clearUserDirty,
  createImeEnterGuard,
  getErrorMessage,
  IDEA_REACTION_TYPES,
  IDEA_RESPONSE_TYPES,
  IDEA_SOURCE_TYPES,
  isUserDirty,
  resolveFieldValue,
  UX_BACKGROUND_SYNC_EVENT,
  type IdeaDetailRecord,
  type IdeaListItem,
  type IdeaReactionType,
  type IdeaResponseType,
  type IdeaSortOrder,
} from '@dianzi/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/LoadingState';
import { ideasApi } from '@/services/api';
import { buildWebAiPrompt, webEpisodeLogger } from '@/services/uxGuard';
import { useFrameworkConfig } from '@/store/useFrameworkStore';
import { useUserStore } from '@/store/useUserStore';

const SOURCE_TYPE_LABELS: Record<string, string> = {
  observation: '日常观察',
  workflow_efficiency: '流程提效',
  pain_point: '问题痛点',
  random_spark: '灵感片段',
  tooling: '工具构想',
};

const REACTION_LABELS: Record<IdeaReactionType, string> = {
  need: '需要',
  interesting: '有启发',
  can_help: '可协助',
  want_join: '想参与',
};

const RESPONSE_TYPE_LABELS: Record<IdeaResponseType, string> = {
  discussion: '讨论',
  solution: '方案',
  risk: '风险',
  validation: '验证',
  resource: '资源',
};

export default function IdeasPage() {
  const navigate = useNavigate();
  const config = useFrameworkConfig();
  const token = useUserStore((state) => state.token);
  const ideaLabel = config.labels.ideaLabel;
  const aiAssistEnabled = config.features.aiAssistEnabled;

  const [ideas, setIdeas] = useState<IdeaListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sort, setSort] = useState<IdeaSortOrder>('latest');
  const [activeTag, setActiveTag] = useState<string>('');
  const [reloadKey, setReloadKey] = useState(0);

  const [rawInput, setRawInput] = useState('');
  const [sourceType, setSourceType] = useState<string>(IDEA_SOURCE_TYPES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [refiningId, setRefiningId] = useState<number | null>(null);
  const [refineError, setRefineError] = useState('');
  const refineAbortRef = useRef<AbortController | null>(null);

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detailMap, setDetailMap] = useState<Record<number, IdeaDetailRecord>>({});
  const [detailLoadingId, setDetailLoadingId] = useState<number | null>(null);
  const [detailError, setDetailError] = useState('');

  const [responseType, setResponseType] = useState<IdeaResponseType>('discussion');
  const [responseContent, setResponseContent] = useState('');
  const [responseError, setResponseError] = useState('');
  const [responseSubmitting, setResponseSubmitting] = useState(false);

  const ideaInputRef = useRef<HTMLTextAreaElement>(null);
  const rawInputRef = useRef(rawInput);
  const ideaImeGuardRef = useRef(createImeEnterGuard());
  const responseInputRef = useRef<HTMLInputElement>(null);
  const responseImeGuardRef = useRef(createImeEnterGuard());

  useEffect(() => {
    rawInputRef.current = rawInput;
  }, [rawInput]);

  useEffect(() => {
    return bindDirtyInputGuard(ideaInputRef.current, (nextVal) => {
      rawInputRef.current = nextVal;
      setRawInput(nextVal);
      if (nextVal.trim()) setFormError('');
    });
  }, []);

  useEffect(() => {
    const handleSync = () => {
      const el = ideaInputRef.current;
      if (!el) return;
      const next = resolveFieldValue({
        userValue: el.value,
        dirty: isUserDirty(el),
        incomingValue: rawInputRef.current,
        fallback: '',
      });
      if (next !== rawInputRef.current) {
        rawInputRef.current = next;
        setRawInput(next);
      }
    };
    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
  }, []);

  useEffect(() => {
    return () => {
      refineAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    ideasApi
      .listIdeas({
        sort,
        tag: activeTag || undefined,
        limit: 24,
        offset: 0,
      })
      .then((res) => {
        if (cancelled) return;
        setIdeas(res.items);
        setTotal(res.total);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, `${ideaLabel}列表加载失败`));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTag, ideaLabel, reloadKey, sort]);

  const guardedIdeaPrompt = useMemo(
    () =>
      buildWebAiPrompt({
        stage: 'ideas_refine',
        context: {
          brand: config.brand.name,
          sourceType,
          draftPreview: rawInput.trim() || '待输入想法',
        },
        instruction: `将原始${ideaLabel}拆解为问题、目标受众、可行方向、最小验证步骤、潜在风险与规范化标签。`,
      }),
    [config.brand.name, ideaLabel, rawInput, sourceType],
  );

  const loadIdeaDetail = useCallback(async (ideaId: number) => {
    setDetailLoadingId(ideaId);
    setDetailError('');
    try {
      const detail = await ideasApi.getIdea(ideaId);
      setDetailMap((prev) => ({ ...prev, [ideaId]: detail }));
    } catch (err) {
      setDetailError(getErrorMessage(err, `${ideaLabel}详情加载失败`));
    } finally {
      setDetailLoadingId((current) => (current === ideaId ? null : current));
    }
  }, [ideaLabel]);

  const toggleExpand = (ideaId: number) => {
    if (expandedId === ideaId) {
      setExpandedId(null);
      setResponseError('');
      return;
    }
    setExpandedId(ideaId);
    setResponseError('');
    loadIdeaDetail(ideaId);
  };

  const handleSubmitIdea = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const text = (ideaInputRef.current?.value ?? rawInput).trim();
    if (!text) {
      setFormError(`请先写下你的${ideaLabel}。`);
      ideaInputRef.current?.focus();
      webEpisodeLogger.record({
        action: 'web_idea_submit',
        tier: 'L2',
        outcome: 'recovered',
        durationMs: 0,
        triggers: ['empty_idea_validation'],
      });
      return;
    }

    setFormError('');
    setStatusMessage('');
    setSubmitting(true);
    const startedAt = Date.now();
    try {
      const created = await ideasApi.submitRawIdea({
        rawInput: text,
        sourceType,
        visibility: 'public',
        allowCollaboration: true,
      });
      const listItem: IdeaListItem = { ...created, tags: [] };
      setIdeas((prev) => [listItem, ...prev]);
      setTotal((prev) => prev + 1);
      rawInputRef.current = '';
      setRawInput('');
      clearUserDirty(ideaInputRef.current);
      setStatusMessage(`${ideaLabel}已记录，可随时触发 AI 结构化拆解。`);
      webEpisodeLogger.record({
        action: 'web_idea_submit',
        tier: 'L2',
        outcome: 'completed',
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      setFormError(getErrorMessage(err, `${ideaLabel}提交失败，请稍后重试。`));
    } finally {
      setSubmitting(false);
    }
  };

  const cancelRefine = () => {
    refineAbortRef.current?.abort();
    refineAbortRef.current = null;
    setRefiningId(null);
    setStatusMessage('已取消 AI 结构化整理，你可以继续手动补充或稍后重试。');
    webEpisodeLogger.record({
      action: 'web_idea_refine',
      tier: 'L2',
      outcome: 'cancelled',
      durationMs: 0,
      triggers: ['user_abort_ai'],
    });
  };

  const handleRefine = async (ideaId: number) => {
    if (refiningId !== null) {
      refineAbortRef.current?.abort();
    }
    const controller = new AbortController();
    refineAbortRef.current = controller;
    setRefiningId(ideaId);
    setRefineError('');
    setStatusMessage('');
    const startedAt = Date.now();

    try {
      const result = await ideasApi.refineIdea(ideaId, controller.signal);
      if (controller.signal.aborted) return;

      setIdeas((prev) =>
        prev.map((item) =>
          item.id === ideaId
            ? {
                ...item,
                title: result.title,
                summary: result.summary,
                tags: result.tags,
                aiStructure: result.aiStructure,
              }
            : item,
        ),
      );
      setStatusMessage(`已完成「${result.title}」的结构化拆解。`);
      setExpandedId(ideaId);
      await loadIdeaDetail(ideaId);
      webEpisodeLogger.record({
        action: 'web_idea_refine',
        tier: 'L2',
        outcome: 'completed',
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      setRefineError(getErrorMessage(err, 'AI 结构化整理失败，请稍后重试。'));
    } finally {
      if (!controller.signal.aborted) {
        setRefiningId(null);
        refineAbortRef.current = null;
      }
    }
  };

  const handleReact = async (ideaId: number, reactionType: IdeaReactionType) => {
    if (!token) {
      navigate('/login');
      return;
    }
    try {
      const result = await ideasApi.reactToIdea(ideaId, reactionType);
      setIdeas((prev) =>
        prev.map((item) =>
          item.id === ideaId ? { ...item, gravityScore: result.gravityScore } : item,
        ),
      );
      await loadIdeaDetail(ideaId);
    } catch (err) {
      setDetailError(getErrorMessage(err, '互动操作失败，请稍后重试。'));
    }
  };

  const handleRespond = async (event: React.FormEvent, ideaId: number) => {
    event.preventDefault();
    if (!token) {
      navigate('/login');
      return;
    }
    if (responseSubmitting) return;
    if (!responseContent.trim()) {
      setResponseError('请输入回应内容。');
      responseInputRef.current?.focus();
      return;
    }

    setResponseError('');
    setResponseSubmitting(true);
    try {
      await ideasApi.respondToIdea(ideaId, {
        response_type: responseType,
        content: responseContent.trim(),
      });
      setResponseContent('');
      await loadIdeaDetail(ideaId);
    } catch (err) {
      setResponseError(getErrorMessage(err, '提交回应失败，请稍后重试。'));
    } finally {
      setResponseSubmitting(false);
    }
  };

  if (!config.features.ideasEnabled) {
    return (
      <div className="mx-auto max-w-reader-max px-4 py-12">
        <EmptyState
          title={`${ideaLabel}模块未开启`}
          description="管理员可在框架配置中重新启用该模块。"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-reader-max overflow-x-hidden px-4 pb-28 pt-8 sm:px-5">
      <section className="web-stage stage-shell">
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-sage">
          <Lightbulb size={15} aria-hidden="true" />
          <span>{config.brand.shortName} · {ideaLabel}孵化器</span>
        </div>
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink sm:text-[34px]">
          捕获与结构化推进{ideaLabel}
        </h1>

        <form id="web-idea-form" noValidate onSubmit={handleSubmitIdea} className="mt-6">
          <div
            className="ux-single-stroke ux-focus-shell space-y-3 bg-bg-subtle p-3.5"
            data-ux-single-stroke="true"
          >
            <label htmlFor="web-idea-input" className="ux-visually-hidden">
              输入初始{ideaLabel}
            </label>
            <textarea
              ref={ideaInputRef}
              id="web-idea-input"
              name="rawInput"
              required
              value={rawInput}
              onChange={(event) => {
                const next = event.target.value;
                rawInputRef.current = next;
                setRawInput(next);
                if (next.trim()) setFormError('');
              }}
              onCompositionStart={() => ideaImeGuardRef.current.onCompositionStart()}
              onCompositionEnd={() => ideaImeGuardRef.current.onCompositionEnd()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && ideaImeGuardRef.current.shouldBlockEnter(event)) {
                  event.preventDefault();
                }
              }}
              aria-invalid={formError ? 'true' : 'false'}
              aria-describedby={formError ? 'web-idea-error' : undefined}
              placeholder={`用一句话记下尚未成熟的${ideaLabel}，提交后可借助 AI 拆解问题、方案与风险...`}
              className="h-24 w-full resize-none rounded-lg bg-white px-3 py-2 text-sm leading-6 text-ink outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                aria-label={`${ideaLabel}来源分类`}
                value={sourceType}
                onChange={(event) => setSourceType(event.target.value)}
                className="h-10 rounded-lg bg-white px-3 text-sm text-ink outline-none"
              >
                {IDEA_SOURCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {SOURCE_TYPE_LABELS[type] ?? type}
                  </option>
                ))}
              </select>
              <button
                id="web-idea-submit"
                type="submit"
                aria-busy={submitting}
                className="ux-btn-squish inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-sage px-4 text-sm font-semibold text-white hover:bg-sage-dark"
              >
                {submitting && <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />}
                提交{ideaLabel}
              </button>
            </div>
            {formError && (
              <div
                id="web-idea-error"
                role="status"
                aria-live="polite"
                className="missing-guidance rounded-lg bg-rose-light px-3 py-2 text-sm text-rose-custom"
              >
                {formError}
              </div>
            )}
          </div>
        </form>

        <pre id="ai-prompt-text" data-ai-prompt="true" hidden>
          {guardedIdeaPrompt}
        </pre>

        {statusMessage && (
          <div role="status" className="mt-3 rounded-lg bg-sage-light px-3 py-2 text-sm text-sage-dark">
            {statusMessage}
          </div>
        )}
        {refineError && (
          <div role="status" className="mt-3 rounded-lg bg-rose-light px-3 py-2 text-sm text-rose-custom">
            {refineError}
          </div>
        )}
      </section>

      <section
        className="mt-8 border-t border-border-light pt-6 ux-hairline"
        aria-label={`${ideaLabel}列表`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-ink-secondary">
              全部{ideaLabel}
            </h2>
            <span className="ux-tabular text-xs text-ink-faint" data-tabular="true">
              {total} 条
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeTag && (
              <button
                type="button"
                onClick={() => setActiveTag('')}
                className="ux-btn-squish inline-flex min-h-9 items-center gap-1 rounded-lg bg-sage-light px-2.5 text-xs font-medium text-sage"
              >
                <Tag size={12} aria-hidden="true" />
                #{activeTag}
                <X size={12} aria-hidden="true" />
              </button>
            )}
            <div className="flex items-center gap-1 rounded-lg bg-bg-subtle p-1">
              <button
                type="button"
                onClick={() => setSort('latest')}
                className={
                  sort === 'latest'
                    ? 'ux-btn-squish rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-ink'
                    : 'ux-btn-squish rounded-md px-2.5 py-1 text-xs text-ink-muted hover:text-ink'
                }
              >
                最新
              </button>
              <button
                type="button"
                onClick={() => setSort('gravity')}
                className={
                  sort === 'gravity'
                    ? 'ux-btn-squish rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-ink'
                    : 'ux-btn-squish rounded-md px-2.5 py-1 text-xs text-ink-muted hover:text-ink'
                }
              >
                引力排序
              </button>
            </div>
          </div>
        </div>

        {loading && <LoadingState label={`正在加载${ideaLabel}...`} />}
        {!loading && error && (
          <ErrorState
            title={`${ideaLabel}加载失败`}
            message={error}
            onRetry={() => setReloadKey((v) => v + 1)}
          />
        )}
        {!loading && !error && ideas.length === 0 && (
          <EmptyState
            title={activeTag ? `标签 #${activeTag} 下暂无${ideaLabel}` : `暂无${ideaLabel}`}
            description="在上方输入框写下第一条想法，开启结构化协作。"
          />
        )}
        {!loading && !error && ideas.length > 0 && (
          <div className="divide-y divide-border-light">
            {ideas.map((idea) => {
              const isExpanded = expandedId === idea.id;
              const isRefining = refiningId === idea.id;
              const detail = detailMap[idea.id];
              const isLoadingDetail = detailLoadingId === idea.id;

              return (
                <article key={idea.id} className="py-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
                        <span>{SOURCE_TYPE_LABELS[idea.sourceType] ?? idea.sourceType}</span>
                        <span className="ux-tabular text-sage" data-tabular="true">
                          引力 {idea.gravityScore}
                        </span>
                      </div>
                      <h3 className="break-words font-display text-[18px] font-bold leading-6 text-ink">
                        {idea.title || idea.rawInput}
                      </h3>
                      {idea.summary && (
                        <p className="mt-1.5 break-words text-sm leading-6 text-ink-muted">
                          {idea.summary}
                        </p>
                      )}
                      {idea.tags.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {idea.tags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => setActiveTag(tag)}
                              className="ux-btn-squish inline-flex min-h-7 items-center rounded-md bg-bg-subtle px-2 text-xs text-ink-secondary hover:bg-sage-light hover:text-sage"
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {aiAssistEnabled &&
                        (isRefining ? (
                          <button
                            type="button"
                            onClick={cancelRefine}
                            className="ux-btn-squish inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-rose-light px-3 text-xs font-medium text-rose-custom"
                          >
                            <Square size={12} aria-hidden="true" />
                            停止整理
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRefine(idea.id)}
                            className="ux-btn-squish inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-sage-light px-3 text-xs font-medium text-sage hover:bg-sage hover:text-white"
                          >
                            <Sparkles size={13} aria-hidden="true" />
                            AI 结构化
                          </button>
                        ))}
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpand(idea.id)}
                        className="ux-btn-squish inline-flex min-h-9 items-center gap-1 rounded-lg bg-bg-subtle px-3 text-xs font-medium text-ink-secondary hover:text-ink"
                      >
                        {isExpanded ? '收起' : '详情与协作'}
                        <ChevronDown
                          size={14}
                          className={isExpanded ? 'rotate-180' : ''}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-4 space-y-4 border-t border-border-light pt-4 ux-hairline">
                      {isLoadingDetail && <LoadingState label="正在加载结构与协作记录..." />}
                      {detailError && (
                        <div role="status" className="text-sm text-rose-custom">
                          {detailError}
                        </div>
                      )}
                      {detail && (
                        <>
                          {detail.aiStructure && (
                            <div className="grid gap-3 rounded-xl bg-bg-subtle p-4 text-sm">
                              <div>
                                <div className="text-xs font-semibold text-ink-muted">核心问题</div>
                                <div className="mt-1 leading-6 text-ink">{detail.aiStructure.problem}</div>
                              </div>
                              <div>
                                <div className="text-xs font-semibold text-ink-muted">目标受众</div>
                                <div className="mt-1 leading-6 text-ink">{detail.aiStructure.targetUsers}</div>
                              </div>
                              {detail.aiStructure.possibleSolutions.length > 0 && (
                                <div>
                                  <div className="text-xs font-semibold text-ink-muted">可行方向</div>
                                  <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-secondary">
                                    {detail.aiStructure.possibleSolutions.map((sol) => (
                                      <li key={sol}>{sol}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {detail.aiStructure.validationSteps.length > 0 && (
                                <div>
                                  <div className="text-xs font-semibold text-ink-muted">验证步骤</div>
                                  <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-secondary">
                                    {detail.aiStructure.validationSteps.map((step) => (
                                      <li key={step}>{step}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {detail.aiStructure.risks.length > 0 && (
                                <div>
                                  <div className="text-xs font-semibold text-ink-muted">潜在风险</div>
                                  <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-secondary">
                                    {detail.aiStructure.risks.map((risk) => (
                                      <li key={risk}>{risk}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}

                          <div>
                            <div className="mb-2 text-xs font-semibold text-ink-muted">引力反馈</div>
                            <div className="flex flex-wrap gap-2">
                              {IDEA_REACTION_TYPES.map((rType) => {
                                const count = detail.reactionSummary.byType[rType] ?? 0;
                                return (
                                  <button
                                    key={rType}
                                    type="button"
                                    onClick={() => handleReact(idea.id, rType)}
                                    className="ux-btn-squish inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-bg-subtle px-3 text-xs font-medium text-ink-secondary hover:bg-sage-light hover:text-sage"
                                  >
                                    <span>{REACTION_LABELS[rType]}</span>
                                    <span className="ux-tabular text-ink-faint" data-tabular="true">
                                      {count}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {detail.edges.length > 0 && (
                            <div>
                              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                                <GitBranch size={13} aria-hidden="true" />
                                关联{ideaLabel}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {detail.edges.map((edge) => {
                                  const linkedId =
                                    edge.sourceIdeaId === idea.id
                                      ? edge.targetIdeaId
                                      : edge.sourceIdeaId;
                                  return (
                                    <button
                                      key={edge.id}
                                      type="button"
                                      onClick={() => toggleExpand(linkedId)}
                                      className="ux-btn-squish inline-flex min-h-9 items-center gap-2 rounded-lg bg-bg-subtle px-3 text-xs text-ink-secondary hover:text-sage"
                                    >
                                      <span className="ux-tabular" data-tabular="true">
                                        #{linkedId}
                                      </span>
                                      {edge.reason && <span>{edge.reason}</span>}
                                      <span className="ux-tabular text-ink-faint" data-tabular="true">
                                        相关度 {edge.score}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div>
                            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                              <MessageSquare size={13} aria-hidden="true" />
                              协作回应
                            </div>
                            {detail.responses.length === 0 ? (
                              <p className="text-xs text-ink-faint">暂无回应，欢迎补充方案、风险或资源线索。</p>
                            ) : (
                              <div className="space-y-2">
                                {detail.responses.map((resp) => (
                                  <div key={resp.id} className="rounded-lg bg-bg-subtle px-3 py-2.5 text-sm">
                                    <span className="mr-2 rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-sage">
                                      {RESPONSE_TYPE_LABELS[resp.responseType as IdeaResponseType] ??
                                        resp.responseType}
                                    </span>
                                    <span className="break-words text-ink">{resp.content}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            <form
                              noValidate
                              onSubmit={(event) => handleRespond(event, idea.id)}
                              className="mt-3"
                            >
                              <div
                                className="ux-single-stroke ux-focus-shell flex flex-col gap-2 bg-bg-subtle p-2 sm:flex-row sm:items-center"
                                data-ux-single-stroke="true"
                              >
                                <select
                                  aria-label="回应类型"
                                  value={responseType}
                                  onChange={(event) =>
                                    setResponseType(event.target.value as IdeaResponseType)
                                  }
                                  className="h-9 rounded-lg bg-white px-2.5 text-xs text-ink outline-none"
                                >
                                  {IDEA_RESPONSE_TYPES.map((rType) => (
                                    <option key={rType} value={rType}>
                                      {RESPONSE_TYPE_LABELS[rType]}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  ref={responseInputRef}
                                  required
                                  value={responseContent}
                                  onChange={(event) => {
                                    setResponseContent(event.target.value);
                                    if (event.target.value.trim()) setResponseError('');
                                  }}
                                  onCompositionStart={() =>
                                    responseImeGuardRef.current.onCompositionStart()
                                  }
                                  onCompositionEnd={() =>
                                    responseImeGuardRef.current.onCompositionEnd()
                                  }
                                  onKeyDown={(event) => {
                                    if (
                                      event.key === 'Enter' &&
                                      responseImeGuardRef.current.shouldBlockEnter(event)
                                    ) {
                                      event.preventDefault();
                                    }
                                  }}
                                  aria-label="回应内容"
                                  aria-invalid={responseError ? 'true' : 'false'}
                                  aria-describedby={
                                    responseError ? 'web-idea-response-error' : undefined
                                  }
                                  placeholder="补充方案、风险判断或可提供的验证资源..."
                                  className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
                                />
                                <button
                                  type="submit"
                                  aria-busy={responseSubmitting}
                                  className="ux-btn-squish inline-flex min-h-9 items-center justify-center rounded-lg bg-sage px-3.5 text-xs font-semibold text-white hover:bg-sage-dark"
                                >
                                  提交回应
                                </button>
                              </div>
                              {responseError && (
                                <div
                                  id="web-idea-response-error"
                                  role="status"
                                  className="missing-guidance mt-2 text-xs text-rose-custom"
                                >
                                  {responseError}
                                </div>
                              )}
                            </form>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
