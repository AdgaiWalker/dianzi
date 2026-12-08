import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import {
  getErrorMessage,
  type CompassContentRecord,
  type CompassContentType,
  type Domain,
  type CreateContentRequest,
} from "@dianzi/shared";
import { shouldPreventImeEnter, useDirtyInput, useImeGuard } from "../lib/ux";
import { createCompassContent, updateCompassContent } from "../services/api";
import type { PageProps } from "../types";

const compassContentTypes: CompassContentType[] = ["tool", "topic", "article", "news"];
const compassDomains: Domain[] = ["creative", "dev", "work"];

export function ContentEditor({
  mode,
  site,
  token,
  record,
  onSaved,
}: PageProps & {
  mode: "create" | "edit";
  record?: CompassContentRecord;
  onSaved: () => void;
}) {
  const [contentType, setContentType] = useState<CompassContentType>(record?.contentType ?? "article");
  const [title, setTitle] = useState(record?.title ?? "");
  const [summary, setSummary] = useState(record?.summary ?? "");
  const [body, setBody] = useState(record?.body ?? "");
  const [domain, setDomain] = useState<Domain>(record?.domain ?? "creative");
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
        domain,
        metadata: parsedMetadata,
      };

      if (mode === "create") {
        await createCompassContent(site, token, payload);
        setMessage("内容已创建");
      } else if (record) {
        await updateCompassContent(site, token, record.id, {
          title: currentTitle,
          summary,
          body,
          domain,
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
        <h2 className="font-semibold text-ink">{mode === "create" ? "新建全球站内容" : "编辑全球站内容"}</h2>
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
            onChange={(event) => setContentType(event.target.value as CompassContentType)}
          >
            {compassContentTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          领域
          <select
            className="select-input mt-1.5 w-full"
            value={domain}
            onChange={(event) => setDomain(event.target.value as Domain)}
          >
            {compassDomains.map((item) => (
              <option key={item} value={item}>
                {item}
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
