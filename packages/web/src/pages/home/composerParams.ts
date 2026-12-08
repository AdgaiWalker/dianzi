import { DEFAULT_FRAMEWORK_CONFIG } from '@dianzi/shared';
import type { PostTag } from '@/constants/post';

export const ALLOWED_POST_TAGS: readonly PostTag[] = DEFAULT_FRAMEWORK_CONFIG.postTags.map(
  (tag) => tag.id,
);

export interface ParsedComposerParams {
  writeOpen: boolean;
  tag: PostTag | null;
  prefillQuery: string | null;
  prefillContent: string | null;
  prefillKey: string | null;
}

function sanitizeQueryText(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += raw[i];
    }
  }
  return out.trim();
}

export function isAllowedPostTag(
  value: string | null,
  allowedTags: readonly string[] = ALLOWED_POST_TAGS,
): value is PostTag {
  return value !== null && allowedTags.includes(value);
}

export function parseComposerParams(
  input: URLSearchParams | string,
  canPost: boolean,
  allowedTags: readonly string[] = ALLOWED_POST_TAGS,
): ParsedComposerParams {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  const writeOpen = canPost && params.get('write') === '1';

  if (!writeOpen) {
    return {
      writeOpen: false,
      tag: null,
      prefillQuery: null,
      prefillContent: null,
      prefillKey: null,
    };
  }

  const rawTag = params.get('tag');
  const tag = isAllowedPostTag(rawTag, allowedTags) ? rawTag : null;
  const rawQuery = params.get('q');
  const prefillQuery = rawQuery ? sanitizeQueryText(rawQuery) : '';
  const primaryQuestionTag = allowedTags[0] ?? 'question';

  if (tag === primaryQuestionTag && prefillQuery.length > 0) {
    return {
      writeOpen: true,
      tag,
      prefillQuery,
      prefillContent: `我想问：${prefillQuery}`,
      prefillKey: `${tag}:${prefillQuery}`,
    };
  }

  return {
    writeOpen: true,
    tag,
    prefillQuery: null,
    prefillContent: null,
    prefillKey: null,
  };
}
