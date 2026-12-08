import { describe, expect, it } from 'vitest';
import { DEFAULT_POST_TAGS, getDefaultPostTagId, isSolvablePostTag, tagLabel } from '../post';

describe('tagLabel', () => {
  it('返回默认框架标签名', () => {
    expect(tagLabel('question')).toBe('#讨论');
    expect(tagLabel('proposal')).toBe('#提案');
    expect(tagLabel('note')).toBe('#记录');
    expect(tagLabel('resource')).toBe('#资源');
  });

  it('支持自定义 FrameworkConfig postTags 配置', () => {
    const customTags = [
      { id: 'issue', label: '缺陷', tone: 'warning' as const },
      { id: 'rfc', label: 'RFC 提案', tone: 'accent' as const },
    ];
    expect(tagLabel('issue', customTags)).toBe('#缺陷');
    expect(tagLabel('rfc', customTags)).toBe('#RFC 提案');
    expect(getDefaultPostTagId(customTags)).toBe('issue');
    expect(isSolvablePostTag('issue', customTags)).toBe(true);
  });

  it('未知标签返回 #tag 格式', () => {
    expect(tagLabel('unknown')).toBe('#unknown');
    expect(tagLabel('custom')).toBe('#custom');
  });
});

describe('DEFAULT_POST_TAGS', () => {
  it('包含 4 种场景中立默认标签', () => {
    expect(DEFAULT_POST_TAGS).toHaveLength(4);
  });

  it('每个标签有 id、label 和 tone', () => {
    for (const tag of DEFAULT_POST_TAGS) {
      expect(tag.id).toBeTruthy();
      expect(tag.label).toBeTruthy();
      expect(tag.tone).toBeTruthy();
    }
  });
});
