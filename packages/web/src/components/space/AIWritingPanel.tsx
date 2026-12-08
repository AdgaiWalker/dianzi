import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle, LoaderCircle, Sparkles, Square } from 'lucide-react';
import {
  bindDirtyInputGuard,
  clearUserDirty,
  createImeEnterGuard,
  getErrorMessage,
  isUserDirty,
  resolveFieldValue,
  UX_BACKGROUND_SYNC_EVENT,
} from '@dianzi/shared';
import type { EntrySummary } from '@/services/api';
import { entriesApi } from '@/services/api';
import { buildWebAiPrompt, webEpisodeLogger } from '@/services/uxGuard';
import { useFrameworkConfig } from '@/store/useFrameworkStore';

interface AIWritingPanelProps {
  spaceId: string;
  spaceTitle: string;
  token: string | null;
  userName: string | null;
  canWrite: boolean;
  onEntryPublished: (entry: EntrySummary) => void;
}

export default function AIWritingPanel({
  spaceId,
  spaceTitle,
  token,
  userName,
  canWrite,
  onEntryPublished,
}: AIWritingPanelProps) {
  const navigate = useNavigate();
  const config = useFrameworkConfig();
  const entryLabel = config.labels.entryLabel;
  const aiAssistEnabled = config.features.aiAssistEnabled;

  const [writingOpen, setWritingOpen] = useState(false);
  const [writingTopic, setWritingTopic] = useState('');
  const [writingReply, setWritingReply] = useState('');
  const [writingDirections, setWritingDirections] = useState<string[]>([]);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [writingLoading, setWritingLoading] = useState(false);
  const [writingError, setWritingError] = useState('');
  const [writingSuccess, setWritingSuccess] = useState('');
  const [publishingEntry, setPublishingEntry] = useState(false);
  const [invalidField, setInvalidField] = useState<'topic' | 'title' | 'content' | null>(null);

  const topicInputRef = useRef<HTMLInputElement>(null);
  const draftTitleRef = useRef<HTMLInputElement>(null);
  const draftContentRef = useRef<HTMLTextAreaElement>(null);
  const draftTitleValRef = useRef(draftTitle);
  const draftContentValRef = useRef(draftContent);
  const imeGuardRef = useRef(createImeEnterGuard());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    draftTitleValRef.current = draftTitle;
  }, [draftTitle]);

  useEffect(() => {
    draftContentValRef.current = draftContent;
  }, [draftContent]);

  useEffect(() => {
    if (!writingOpen || !draftContent) return;
    const unbindTitle = bindDirtyInputGuard(draftTitleRef.current, (next) => {
      draftTitleValRef.current = next;
      setDraftTitle(next);
    });
    const unbindContent = bindDirtyInputGuard(draftContentRef.current, (next) => {
      draftContentValRef.current = next;
      setDraftContent(next);
    });
    return () => {
      unbindTitle();
      unbindContent();
    };
  }, [writingOpen, Boolean(draftContent)]);

  useEffect(() => {
    if (!writingOpen) return;
    const handleSync = () => {
      if (draftTitleRef.current) {
        const nextTitle = resolveFieldValue({
          userValue: draftTitleRef.current.value,
          dirty: isUserDirty(draftTitleRef.current),
          incomingValue: draftTitleValRef.current,
          fallback: '',
        });
        setDraftTitle(nextTitle);
      }
      if (draftContentRef.current) {
        const nextContent = resolveFieldValue({
          userValue: draftContentRef.current.value,
          dirty: isUserDirty(draftContentRef.current),
          incomingValue: draftContentValRef.current,
          fallback: '',
        });
        setDraftContent(nextContent);
      }
    };
    window.addEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(UX_BACKGROUND_SYNC_EVENT, handleSync);
  }, [writingOpen]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const guardedWritePrompt = useMemo(
    () =>
      buildWebAiPrompt({
        stage: 'space_ai_writing',
        context: { space: spaceTitle, topic: writingTopic.trim() || '待输入主题' },
        instruction: `为空间「${spaceTitle}」整理结构清晰的${entryLabel}草稿，并保留待核对事实标记。`,
      }),
    [entryLabel, spaceTitle, writingTopic],
  );

  const cancelGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setWritingLoading(false);
    setWritingReply('已取消 AI 生成，你可以继续手动编辑。');
    webEpisodeLogger.record({
      action: 'web_ai_draft',
      tier: 'L2',
      outcome: 'cancelled',
      durationMs: 0,
      triggers: ['user_abort_ai'],
    });
  };

  const generateDraft = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!token) return navigate('/login');
    if (writingLoading) return;
    if (!writingTopic.trim()) {
      setInvalidField('topic');
      setWritingError(`请先输入想撰写的${entryLabel}主题。`);
      topicInputRef.current?.focus();
      return;
    }

    setInvalidField(null);
    setWritingError('');
    setWritingSuccess('');
    setWritingLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const startedAt = Date.now();

    try {
      const result = await entriesApi.generateEntryDraft({
        topic: writingTopic.trim(),
        spaceTitle,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setWritingReply(result.reply);
      setWritingDirections(result.directions);
      setDraftTitle((current) =>
        resolveFieldValue({
          userValue: current,
          dirty: isUserDirty(draftTitleRef.current),
          incomingValue: result.draft.title,
          fallback: result.draft.title,
        }),
      );
      setDraftContent((current) =>
        resolveFieldValue({
          userValue: current,
          dirty: isUserDirty(draftContentRef.current),
          incomingValue: result.draft.content,
          fallback: result.draft.content,
        }),
      );
      webEpisodeLogger.record({
        action: 'web_ai_draft',
        tier: 'L2',
        outcome: 'completed',
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      setWritingError(getErrorMessage(err, '草稿生成失败，请稍后重试'));
    } finally {
      if (!controller.signal.aborted) {
        setWritingLoading(false);
        abortRef.current = null;
      }
    }
  };

  const publishEntry = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!token) return navigate('/login');
    if (publishingEntry) return;
    if (!draftTitle.trim()) {
      setInvalidField('title');
      setWritingError(`请填写${entryLabel}标题后再发布。`);
      draftTitleRef.current?.focus();
      return;
    }
    if (!draftContent.trim()) {
      setInvalidField('content');
      setWritingError(`请填写${entryLabel}正文后再发布。`);
      draftContentRef.current?.focus();
      return;
    }

    setInvalidField(null);
    setWritingError('');
    setWritingSuccess('');
    setPublishingEntry(true);
    try {
      const result = await entriesApi.createEntry({
        spaceId,
        title: draftTitle.trim(),
        content: `${draftContent.trim()}\n\n> AI 辅助：本文由 AI 草稿辅助生成，发布前请维护者自行核对事实和时效。`,
        authorName: userName ?? config.labels.memberLabel,
      });
      onEntryPublished(result.entry);
      clearUserDirty(draftTitleRef.current);
      clearUserDirty(draftContentRef.current);
      setWritingOpen(false);
      setWritingTopic('');
      setWritingReply('');
      setWritingDirections([]);
      setDraftTitle('');
      setDraftContent('');
      setWritingSuccess(`${entryLabel}已发布，已回到当前${config.labels.spaceLabel}。`);
    } catch (err) {
      setWritingError(getErrorMessage(err, `${entryLabel}发布失败，请检查内容后重试`));
    } finally {
      setPublishingEntry(false);
    }
  };

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink-secondary">知识{entryLabel}</h2>
        {token && canWrite && aiAssistEnabled && (
          <button
            type="button"
            aria-expanded={writingOpen}
            onClick={() => setWritingOpen((v) => !v)}
            className="ux-btn-squish inline-flex min-h-9 items-center rounded-lg bg-sage px-3 text-xs font-medium text-white hover:bg-sage-dark"
          >
            AI 撰写{entryLabel}
          </button>
        )}
      </div>

      {writingSuccess && !writingOpen && (
        <div className="mb-4 flex items-center gap-2 rounded-xl bg-sage-light px-4 py-3 text-sm text-sage-dark" role="status">
          <CheckCircle size={16} className="shrink-0" aria-hidden="true" />
          {writingSuccess}
        </div>
      )}

      {writingOpen && (
        <div className="ux-single-stroke mb-5 bg-bg-subtle p-4" data-ux-single-stroke="true">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-secondary">
              <Sparkles size={16} className="text-sage" aria-hidden="true" />
              AI 辅助起草
            </div>
            {writingLoading && (
              <button
                type="button"
                onClick={cancelGeneration}
                className="ux-btn-squish inline-flex min-h-9 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-medium text-rose-custom"
              >
                <Square size={12} aria-hidden="true" />
                取消生成
              </button>
            )}
          </div>

          <form noValidate onSubmit={generateDraft} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="ai-writing-topic" className="ux-visually-hidden">
              {entryLabel}主题
            </label>
            <input
              ref={topicInputRef}
              id="ai-writing-topic"
              required
              value={writingTopic}
              onChange={(e) => {
                setWritingTopic(e.target.value);
                if (invalidField === 'topic') setInvalidField(null);
              }}
              onCompositionStart={() => imeGuardRef.current.onCompositionStart()}
              onCompositionEnd={() => imeGuardRef.current.onCompositionEnd()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && imeGuardRef.current.shouldBlockEnter(event)) {
                  event.preventDefault();
                }
              }}
              aria-invalid={invalidField === 'topic' ? 'true' : 'false'}
              aria-describedby={invalidField === 'topic' ? 'ai-writing-error' : undefined}
              placeholder={`输入想起草的${entryLabel}主题，例如：快速上手检查清单`}
              className="h-10 min-w-0 flex-1 rounded-lg bg-white px-3 text-sm outline-none"
            />
            <button
              type="submit"
              aria-busy={writingLoading}
              className="ux-btn-squish inline-flex h-10 items-center justify-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
            >
              {writingLoading && <LoaderCircle size={15} className="mr-1.5 animate-spin" aria-hidden="true" />}
              生成草稿
            </button>
          </form>

          {writingError && (
            <div
              id="ai-writing-error"
              role="status"
              aria-live="polite"
              className="missing-guidance mt-3 flex gap-2 rounded-lg bg-rose-light p-3 text-sm leading-6 text-rose-custom"
            >
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              {writingError}
            </div>
          )}

          {writingReply && (
            <div className="mt-3 rounded-lg bg-sage-light p-3 text-sm leading-6 text-sage-dark" role="status">
              {writingReply}
            </div>
          )}

          {writingDirections.length > 0 && (
            <div className="mt-3 rounded-lg bg-white p-3">
              <div className="mb-2 text-xs font-semibold text-ink-secondary">建议方向</div>
              <div className="space-y-1.5">
                {writingDirections.map((direction) => (
                  <div key={direction} className="flex gap-2 text-sm leading-6 text-ink-secondary">
                    <CheckCircle size={15} className="mt-1 shrink-0 text-sage" aria-hidden="true" />
                    <span className="min-w-0 break-words">{direction}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {draftContent && (
            <form noValidate onSubmit={publishEntry} className="mt-3 space-y-2.5">
              <input
                ref={draftTitleRef}
                aria-label="草稿标题"
                required
                value={draftTitle}
                onChange={(e) => {
                  draftTitleValRef.current = e.target.value;
                  setDraftTitle(e.target.value);
                  if (invalidField === 'title') setInvalidField(null);
                }}
                aria-invalid={invalidField === 'title' ? 'true' : 'false'}
                className="h-10 w-full rounded-lg bg-white px-3 text-sm font-semibold outline-none"
              />
              <textarea
                ref={draftContentRef}
                aria-label="草稿正文"
                required
                value={draftContent}
                onChange={(e) => {
                  draftContentValRef.current = e.target.value;
                  setDraftContent(e.target.value);
                  if (invalidField === 'content') setInvalidField(null);
                }}
                aria-invalid={invalidField === 'content' ? 'true' : 'false'}
                className="h-56 w-full resize-none rounded-lg bg-white px-3 py-2 text-sm leading-6 outline-none"
              />
              <button
                type="submit"
                aria-busy={publishingEntry}
                className="ux-btn-squish inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-sage px-4 py-2 text-sm font-medium text-white hover:bg-sage-dark sm:w-auto"
              >
                {publishingEntry && <LoaderCircle size={15} className="mr-1.5 animate-spin" aria-hidden="true" />}
                发布{entryLabel}
              </button>
            </form>
          )}

          <details className="mt-3 text-xs text-ink-muted">
            <summary className="inline-flex min-h-9 cursor-pointer items-center px-1 hover:text-ink">
              查看脱敏写作提示词
            </summary>
            <pre
              id="ai-prompt-text"
              data-ai-prompt="true"
              className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-xs leading-5 text-ink-secondary"
            >
              {guardedWritePrompt}
            </pre>
          </details>
        </div>
      )}
    </>
  );
}
