import type { PostTag } from '@/constants/post';

export const ALLOWED_POST_TAGS: readonly PostTag[] = [
  'share',
  'help',
  'secondhand',
  'event',
  'discussion',
];

export interface ParsedComposerParams {
  writeOpen: boolean;
  tag: PostTag | null;
  helpQuery: string | null;
  prefillContent: string | null;
  prefillKey: string | null;
}

function sanitizeQueryText(raw: string): string {
  // Strip ASCII control characters while preserving normal printable characters
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      out += raw[i];
    }
  }
  return out.trim();
}

export function isAllowedPostTag(value: string | null): value is PostTag {
  return value !== null && (ALLOWED_POST_TAGS as readonly string[]).includes(value);
}

export function parseComposerParams(
  input: URLSearchParams | string,
  canPost: boolean,
): ParsedComposerParams {
  const params = typeof input === 'string' ? new URLSearchParams(input) : input;
  const writeOpen = canPost && params.get('write') === '1';

  if (!writeOpen) {
    return {
      writeOpen: false,
      tag: null,
      helpQuery: null,
      prefillContent: null,
      prefillKey: null,
    };
  }

  const rawTag = params.get('tag');
  const tag = isAllowedPostTag(rawTag) ? rawTag : null;
  const rawQuery = params.get('q');
  const helpQuery = rawQuery ? sanitizeQueryText(rawQuery) : '';

  if (tag === 'help' && helpQuery.length > 0) {
    return {
      writeOpen: true,
      tag,
      helpQuery,
      prefillContent: `我想问：${helpQuery}`,
      prefillKey: `help:${helpQuery}`,
    };
  }

  return {
    writeOpen: true,
    tag,
    helpQuery: null,
    prefillContent: null,
    prefillKey: null,
  };
}
