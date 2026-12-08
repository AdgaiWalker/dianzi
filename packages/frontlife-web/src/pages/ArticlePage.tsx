import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { AlertTriangle, Bookmark, CheckCircle, ExternalLink, FileText, Flag, Pencil, ShieldCheck, X } from 'lucide-react';
import { ErrorState, LoadingState } from '@/components/LoadingState';
import { trackCampusEvent } from '@/services/analyticsService';
import CodeBlock from '@/components/CodeBlock';
import ImageRenderer from '@/components/ImageRenderer';
import Callout, { extractCalloutFromBlockquote } from '@/components/Callout';
import { cn } from '@/lib/utils';
import { useUserStore } from '@/store/useUserStore';
import { ArticleEditorPanel } from './article/ArticleEditorPanel';
import { ArticleFeedbackPanel } from './article/ArticleFeedbackPanel';
import { useArticleActions } from './article/useArticleActions';
import { useArticleDetail } from './article/useArticleDetail';

export default function ArticlePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const token = useUserStore((state) => state.token);
  const [reloadKey, setReloadKey] = useState(0);
  const { article, setArticle, spaceArticles, previousArticleId, nextArticleId, loading, error } = useArticleDetail(id, reloadKey);
  const {
    helpfulDone,
    changeOpen,
    changeNote,
    setChangeNote,
    reportOpen,
    reportReason,
    setReportReason,
    message,
    actionError,
    isEditing,
    editTitle,
    setEditTitle,
    editContent,
    setEditContent,
    editSummary,
    setEditSummary,
    editSubmitting,
    editError,
    markHelpful,
    submitChange,
    submitReport,
    favoriteArticle,
    resolveChanged,
    startEdit,
    cancelEdit,
    submitEdit,
    toggleReportOpen,
    toggleChangeOpen,
  } = useArticleActions({ article, setArticle, token, navigateToLogin: () => navigate('/login') });

  const userId = useUserStore((state) => state.userId);
  const isAuthor = article && userId && article.author.id === String(userId);
  const headings = article ? extractHeadings(article.content) : [];

  return (
    <div className="mx-auto max-w-content-max overflow-x-hidden px-4 py-6 sm:px-5 sm:py-8">
      {loading && <LoadingState label="正在加载文章..." />}
      {!loading && error && (
        <ErrorState
          title="文章加载失败"
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
          onBack={() => navigate('/')}
          backLabel="返回首页"
        />
      )}
      {!loading && !error && article && (
        <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)_190px] lg:gap-6 xl:grid-cols-[210px_minmax(0,1fr)_200px] xl:gap-8">
          <aside className="sticky top-[72px] hidden max-h-[calc(100vh-88px)] overflow-y-auto border-r border-border-light pr-4 ux-hairline lg:block">
            <div className="mb-3 text-xs font-semibold tracking-wider text-ink-muted">同空间</div>
            <div className="space-y-1">
              {spaceArticles.length === 0 && (
                <div className="rounded-lg bg-bg-subtle px-3 py-2 text-sm font-medium text-sage">{article.title}</div>
              )}
              {spaceArticles.map((item) => (
                <Link
                  key={item.id}
                  to={`/article/${item.id}`}
                  className={cn(
                    'ux-paint-transition block min-h-9 rounded-lg px-3 py-2 text-sm',
                    item.id === article.id
                      ? 'bg-sage-light font-medium text-sage'
                      : 'text-ink-secondary hover:bg-bg-subtle hover:text-sage',
                  )}
                >
                  {item.title}
                </Link>
              ))}
            </div>
          </aside>

          <article className="stage-shell min-w-0">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sage-light text-sage" aria-hidden="true">
                <FileText size={18} />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1">
                {isAuthor && (
                  <button
                    type="button"
                    onClick={isEditing ? cancelEdit : startEdit}
                    className="ux-btn-squish inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs text-ink-faint hover:bg-bg-subtle hover:text-sage"
                  >
                    {isEditing ? (
                      <>
                        <X size={14} aria-hidden="true" />
                        取消
                      </>
                    ) : (
                      <>
                        <Pencil size={14} aria-hidden="true" />
                        编辑
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleReportOpen}
                  className="ux-btn-squish inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs text-ink-faint hover:bg-bg-subtle hover:text-rose-custom"
                >
                  <Flag size={14} aria-hidden="true" />
                  举报
                </button>
                <button
                  type="button"
                  onClick={favoriteArticle}
                  className="ux-btn-squish inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs text-ink-faint hover:bg-bg-subtle hover:text-sage"
                >
                  <Bookmark size={14} aria-hidden="true" />
                  收藏
                </button>
              </div>
            </div>

            {isEditing ? (
              <ArticleEditorPanel
                title={editTitle}
                summary={editSummary}
                content={editContent}
                submitting={editSubmitting}
                error={editError}
                onTitleChange={setEditTitle}
                onSummaryChange={setEditSummary}
                onContentChange={setEditContent}
                onSubmit={submitEdit}
                onCancel={cancelEdit}
              />
            ) : (
              <>
                <h1 className="break-words font-display text-[28px] font-bold leading-tight text-ink sm:text-[32px]">
                  {article.title}
                </h1>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-ink-faint">
                  <span className="font-medium text-ink-secondary">{article.author.name}</span>
                  {article.author.helpedCount != null && article.author.helpedCount > 0 && (
                    <span className="ux-tabular flex items-center gap-1 text-sage" data-tabular="true">
                      <ShieldCheck size={12} aria-hidden="true" />
                      累计帮助 {article.author.helpedCount} 人
                    </span>
                  )}
                  <span className="ux-tabular" data-tabular="true">{article.helpfulCount} 人确认</span>
                  {article.confirmedAt && (
                    <span className="ux-tabular" data-tabular="true">
                      确认于 {new Date(article.confirmedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>

                {article.changedCount > 0 && (
                  <div className="mt-5 rounded-xl bg-amber-light p-4 text-sm leading-6 text-amber-custom">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="ux-tabular" data-tabular="true">
                        <AlertTriangle size={15} className="mr-1 inline" aria-hidden="true" />
                        {article.changedCount} 人反馈可能有变化
                      </span>
                      {isAuthor && (
                        <button
                          type="button"
                          onClick={resolveChanged}
                          className="ux-btn-squish inline-flex min-h-9 items-center rounded-lg bg-amber-custom px-3 text-xs font-medium text-white hover:opacity-90"
                        >
                          已更新，解除标记
                        </button>
                      )}
                    </div>
                    {article.changeNotes[0] && <div className="mt-1 text-xs">{article.changeNotes[0].note}</div>}
                  </div>
                )}

                <ArticleFeedbackPanel
                  reportOpen={reportOpen}
                  reportReason={reportReason}
                  changeOpen={false}
                  changeNote=""
                  onReportReasonChange={setReportReason}
                  onChangeNoteChange={setChangeNote}
                  onSubmitReport={submitReport}
                  onSubmitChange={submitChange}
                />

                <div className="markdown-body mt-7 min-w-0 break-words text-[16px] leading-[1.9] text-ink">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    rehypePlugins={[rehypeRaw, rehypeSanitize]}
                    components={{
                      p: ({ node: _node, ...props }) => <p className="mb-4 break-words" {...props} />,
                      h2: ({ node: _node, children, ...props }) => {
                        const headingId = String(children).toLowerCase().replace(/[^\w\u4e00-\u9fa5]+/g, '-');
                        return (
                          <h2
                            id={headingId}
                            className="mb-4 mt-9 border-b border-border-light pb-2 font-display text-[22px] font-bold text-ink ux-hairline"
                            {...props}
                          >
                            {children}
                          </h2>
                        );
                      },
                      blockquote: ({ node: _node, children, ...props }) => {
                        const callout = extractCalloutFromBlockquote(children);
                        if (callout) return <Callout type={callout.type}>{callout.content}</Callout>;
                        return (
                          <blockquote
                            className="my-4 rounded-r-md border-l-[3px] border-sage bg-sage-light px-4 py-3 text-[14px] text-ink-secondary"
                            {...props}
                          >
                            {children}
                          </blockquote>
                        );
                      },
                      code: ({ node: _node, inline, className, children, ...props }: any) => (
                        <CodeBlock inline={inline} className={className} {...props}>
                          {children}
                        </CodeBlock>
                      ),
                      img: ({ node: _node, ...props }: any) => <ImageRenderer {...props} />,
                      table: ({ node: _node, ...props }) => (
                        <div className="my-4 overflow-x-auto">
                          <table className="w-full min-w-[520px] border-collapse text-[14px]" {...props} />
                        </div>
                      ),
                      th: ({ node: _node, ...props }) => (
                        <th className="border border-border bg-bg-subtle px-3.5 py-2.5 text-left font-semibold ux-hairline" {...props} />
                      ),
                      td: ({ node: _node, ...props }) => (
                        <td className="border border-border px-3.5 py-2.5 ux-hairline" {...props} />
                      ),
                    }}
                  >
                    {article.content}
                  </ReactMarkdown>
                </div>

                <div className="mt-8 border-t border-border-light pt-5 ux-hairline">
                  <div className="font-display text-base font-bold text-ink">这篇内容对你有帮助吗？</div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={markHelpful}
                      className={cn(
                        'ux-btn-squish inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-medium',
                        helpfulDone
                          ? 'bg-sage text-white'
                          : 'bg-bg-subtle text-ink-secondary hover:text-sage',
                      )}
                    >
                      <CheckCircle size={14} className="mr-1.5" aria-hidden="true" />
                      有帮助
                    </button>
                    <button
                      type="button"
                      onClick={toggleChangeOpen}
                      className="ux-btn-squish inline-flex min-h-10 items-center rounded-lg bg-bg-subtle px-4 text-sm font-medium text-ink-secondary hover:text-sage"
                    >
                      <Pencil size={14} className="mr-1.5" aria-hidden="true" />
                      有变化
                    </button>
                  </div>
                  <ArticleFeedbackPanel
                    reportOpen={false}
                    reportReason=""
                    changeOpen={changeOpen}
                    changeNote={changeNote}
                    onReportReasonChange={setReportReason}
                    onChangeNoteChange={setChangeNote}
                    onSubmitReport={submitReport}
                    onSubmitChange={submitChange}
                  />
                  {message && (
                    <div role="status" className="mt-3 text-sm text-sage">
                      {message}
                    </div>
                  )}
                  {actionError && (
                    <div role="status" className="mt-3 text-sm text-rose-custom">
                      {actionError}
                    </div>
                  )}
                </div>
              </>
            )}

            {!isEditing && (
              <nav className="mt-8 flex flex-col justify-between gap-3 border-t border-border-light pt-5 ux-hairline sm:flex-row">
                {previousArticleId ? (
                  <Link
                    to={`/article/${previousArticleId}`}
                    className="ux-paint-transition inline-flex min-h-10 items-center rounded-lg bg-bg-subtle px-4 text-sm text-ink-secondary hover:text-sage"
                  >
                    上一篇
                  </Link>
                ) : (
                  <div />
                )}
                {nextArticleId && (
                  <Link
                    to={`/article/${nextArticleId}`}
                    className="ux-paint-transition inline-flex min-h-10 items-center rounded-lg bg-bg-subtle px-4 text-sm text-ink-secondary hover:text-sage"
                  >
                    下一篇
                  </Link>
                )}
              </nav>
            )}

            {!isEditing && (
              <div className="mt-6 border-t border-border-light pt-4 text-center ux-hairline">
                <a
                  href="https://xyzidea.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackCampusEvent('campus_to_compass_click', { source: 'article_completion', articleId: article.id })}
                  className="ux-paint-transition inline-flex min-h-9 items-center gap-1.5 text-xs text-ink-faint hover:text-sage"
                >
                  AI 还能做什么？看看全球站
                  <ExternalLink size={10} aria-hidden="true" />
                </a>
              </div>
            )}
          </article>

          <aside className="sticky top-[72px] hidden max-h-[calc(100vh-88px)] overflow-y-auto border-l border-border-light pl-4 ux-hairline lg:block">
            <div className="mb-3 text-xs font-semibold tracking-wider text-ink-muted">目录</div>
            {headings.length === 0 && <div className="text-sm text-ink-faint">暂无目录</div>}
            {headings.map((heading) => (
              <a
                key={heading.id}
                href={`#${heading.id}`}
                className="ux-paint-transition block min-h-9 rounded-lg px-2 py-2 text-sm text-ink-secondary hover:bg-bg-subtle hover:text-sage"
              >
                {heading.text}
              </a>
            ))}
            <div className="mt-4 border-t border-border-light pt-3 text-xs leading-6 text-ink-muted ux-hairline">
              <div className="ux-tabular" data-tabular="true">{article.helpfulCount} 人确认</div>
              <div className="ux-tabular" data-tabular="true">更新于 {new Date(article.updatedAt).toLocaleDateString()}</div>
              {article.changedCount > 0 && (
                <div className="ux-tabular text-amber-custom" data-tabular="true">
                  {article.changedCount} 条变化反馈
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function extractHeadings(content: string) {
  return content
    .split('\n')
    .map((line) => line.match(/^##\s+(.+)$/)?.[1])
    .filter((text): text is string => Boolean(text))
    .map((text) => ({ text, id: text.toLowerCase().replace(/[^\w\u4e00-\u9fa5]+/g, '-') }));
}
