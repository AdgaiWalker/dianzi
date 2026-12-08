import { useMemo, useRef, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import {
  DEFAULT_FRAMEWORK_CONFIG,
  getErrorMessage,
  type CreateContentRequest,
  type DirectoryCategory,
  type DirectoryContentRecord,
  type DirectoryContentType,
} from "@dianzi/shared";
import { shouldPreventImeEnter, useDirtyInput, useImeGuard } from "../lib/ux";
import { createDirectoryContent, updateDirectoryContent } from "../services/api";
import type { PageProps } from "../types";

const directoryContentTypes: Array<{ value: DirectoryContentType; label: string }> = [
  { value: "resource", label: "资源 (resource)" },
  { value: "collection", label: "合集 (collection)" },
  { value: "guide", label: "指南 (guide)" },
  { value: "update", label: "动态 (update)" },
];

export function ContentEditor({
  mode,
  site,
  token,
  frameworkConfig,
  record,
  onSaved,
}: PageProps & {
  mode: "create" | "edit";
  record?: DirectoryContentRecord;
  onSaved: () => void;
}) {
  const recordCategory = record?.category;
  const categoryOptions = useMemo(() => {
    const categories = (frameworkConfig ?? DEFAULT_FRAMEWORK_CONFIG).spaceCategories;
    const list = categories.map((cat) => ({ value: cat.slug, label: `${cat.name} (${cat.slug})` }));
    if (recordCategory && !list.some((item) => item.value === recordCategory)) {
      list.unshift({ value: recordCategory, label: recordCategory });
    }
    if (list.length === 0) {
      list.push({ value: "general", label: "通用 (general)" });
    }
    return list;
  }, [frameworkConfig, recordCategory]);

  const [contentType, setContentType] = useState<DirectoryContentType>(record?.contentType ?? "guide");
  const [title, setTitle] = useState(record?.title ?? "");
  const [summary, setSummary] = useState(record?.summary ?? "");
  const [body, setBody] = useState(record?.body ?? "");
  const [category, setCategory] = useState<DirectoryCategory>(
    record?.category ?? categoryOptions[0]?.value ?? "general",
  );
  const [metadata, setMetadata] = useState(() => JSON.stringify(record?.metadata ?? { tags: [] }, null, 2));
  const [titleError, setTitleError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const imeGuard = useImeGuard();
  const titleRef = useRef<HTMLInputElement | null>(null);
  const summaryRef = useRef<HTMLTextAreaElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const metadataRef = useRef<HTMLTextAreaElement | null>(null);

  const titleDirty = useDirtyInput(titleRef, {
    value: title,
    onChange: (nextVal) => {
      setTitle(nextVal);
      if (nextVal.trim()) setTitleError(null);
    },
    incomingValue: record?.title,
    fallback: "",
  });

  const summaryDirty = useDirtyInput(summaryRef, {
    value: summary,
    onChange: setSummary,
    incomingValue: record?.summary,
    fallback: "",
  });

  const bodyDirty = useDirtyInput(bodyRef, {
    value: body,
    onChange: setBody,
    incomingValue: record?.body,
    fallback: "",
  });

  const metadataDirty = useDirtyInput(metadataRef, {
    value: metadata,
    onChange: setMetadata,
    incomingValue: record ? JSON.stringify(record.metadata ?? { tags: [] }, null, 2) : undefined,
    fallback: '{\n  "tags": []\n}',
  });

  const directoryLabel = frameworkConfig?.labels.directoryLabel ?? "目录";

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const currentTitle = (titleRef.current?.value ?? title).trim();
    if (!currentTitle) {
      setTitleError("请输入内容标题");
      titleRef.current?.focus();
      return;
    }

    setSaving(true);
    setMessage(null);
    setTitleError(null);

    try {
      const parsedMetadata = JSON.parse(metadata) as Record<string, unknown>;
      const payload: CreateContentRequest = {
        contentType,
        title: currentTitle,
        summary,
        body,
        category,
        metadata: parsedMetadata,
      };

      if (mode === "create") {
        await createDirectoryContent(site, token, payload);
        setMessage("内容已创建");
      } else if (record) {
        await updateDirectoryContent(site, token, record.id, {
          title: currentTitle,
          summary,
          body,
          category,
          metadata: parsedMetadata,
        });
        setMessage("内容已保存");
      }
      titleDirty.resetDirty();
      summaryDirty.resetDirty();
      bodyDirty.resetDirty();
      metadataDirty.resetDirty();
      onSaved();
    } catch (err) {
      setMessage(getErrorMessage(err, "内容保存失败"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="detail-panel mb-6" noValidate onSubmit={save}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-ink">
          {mode === "create" ? `新建${directoryLabel}内容` : `编辑${directoryLabel}内容`}
        </h2>
        <button className="primary-button ux-btn-squish" type="submit" aria-busy={saving}>
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {saving ? "保存中" : "保存"}
        </button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="field-label">
          内容类型
          <select
            className="select-input mt-1.5 w-full"
            value={contentType}
            onChange={(event) => setContentType(event.target.value as DirectoryContentType)}
          >
            {directoryContentTypes.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          分类
          <select
            className="select-input mt-1.5 w-full"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {categoryOptions.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mb-4">
        <label htmlFor="admin-content-title" className="block text-sm font-medium text-neutral-700">
          标题
        </label>
        <input
          id="admin-content-title"
          ref={titleRef}
          required
          className="text-input"
          value={title}
          aria-invalid={titleError ? "true" : "false"}
          aria-describedby={titleError ? "admin-content-title-error" : undefined}
          onCompositionStart={imeGuard.onCompositionStart}
          onCompositionEnd={() => imeGuard.onCompositionEnd()}
          onKeyDown={(event) => {
            if (shouldPreventImeEnter(imeGuard, event)) event.preventDefault();
          }}
          onChange={(event) => {
            titleDirty.markDirty();
            setTitle(event.target.value);
            if (event.target.value.trim()) setTitleError(null);
          }}
        />
        {titleError && (
          <p id="admin-content-title-error" className="error-msg" role="alert">
            {titleError}
          </p>
        )}
      </div>
      <label className="field-label">
        摘要
        <textarea
          ref={summaryRef}
          className="json-editor mt-1.5 min-h-24 font-sans"
          value={summary}
          onChange={(event) => {
            summaryDirty.markDirty();
            setSummary(event.target.value);
          }}
        />
      </label>
      <label className="field-label">
        正文
        <textarea
          ref={bodyRef}
          className="json-editor mt-1.5 min-h-56 font-sans"
          value={body}
          onChange={(event) => {
            bodyDirty.markDirty();
            setBody(event.target.value);
          }}
        />
      </label>
      <label className="field-label">
        Metadata
        <textarea
          ref={metadataRef}
          className="json-editor mt-1.5"
          value={metadata}
          onChange={(event) => {
            metadataDirty.markDirty();
            setMetadata(event.target.value);
          }}
        />
      </label>
      {message && (
        <div role="status" className="mt-3 text-sm text-neutral-600">
          {message}
        </div>
      )}
    </form>
  );
}
