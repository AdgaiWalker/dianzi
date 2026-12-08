import { DEFAULT_FRAMEWORK_CONFIG, type FrameworkPostTag } from '@dianzi/shared';

export type PostTag = string;

export const DEFAULT_POST_TAGS: readonly FrameworkPostTag[] = DEFAULT_FRAMEWORK_CONFIG.postTags;

export function getDefaultPostTagId(postTags: readonly FrameworkPostTag[] = DEFAULT_POST_TAGS): string {
  return postTags[0]?.id ?? 'question';
}

export function isSolvablePostTag(
  tagId: string,
  postTags: readonly FrameworkPostTag[] = DEFAULT_POST_TAGS,
): boolean {
  const firstTagId = postTags[0]?.id ?? 'question';
  return tagId === 'question' || tagId === firstTagId;
}

export function tagLabel(
  tagId: string,
  postTags: readonly FrameworkPostTag[] = DEFAULT_POST_TAGS,
): string {
  const matched = postTags.find((item) => item.id === tagId);
  if (matched) {
    return matched.label.startsWith('#') ? matched.label : `#${matched.label}`;
  }
  return tagId.startsWith('#') ? tagId : `#${tagId}`;
}
