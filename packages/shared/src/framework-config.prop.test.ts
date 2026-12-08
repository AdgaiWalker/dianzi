import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FRAMEWORK_CONFIG,
  normalizeFrameworkConfig,
  POST_TAG_TONES,
} from './framework-config';
import { ALL_WORKSPACES_ID, DEFAULT_WORKSPACE_ID, isWorkspaceId } from './site';

const EMOJI_RE = /\p{Extended_Pictographic}/u;

describe('FrameworkConfig property tests (fast-check)', () => {
  it('DEFAULT_FRAMEWORK_CONFIG is neutral, emoji-free, and a fixed point of normalizeFrameworkConfig', () => {
    const serialized = JSON.stringify(DEFAULT_FRAMEWORK_CONFIG);
    expect(EMOJI_RE.test(serialized)).toBe(false);
    expect(DEFAULT_FRAMEWORK_CONFIG.workspaces).toHaveLength(1);
    expect(DEFAULT_FRAMEWORK_CONFIG.workspaces[0].id).toBe(DEFAULT_WORKSPACE_ID);
    expect(DEFAULT_FRAMEWORK_CONFIG.verificationFields.map((f) => f.key)).toEqual([
      'organization',
      'identifier',
    ]);

    expect(normalizeFrameworkConfig(undefined)).toEqual(DEFAULT_FRAMEWORK_CONFIG);
    expect(normalizeFrameworkConfig(null)).toEqual(DEFAULT_FRAMEWORK_CONFIG);
    expect(normalizeFrameworkConfig({})).toEqual(DEFAULT_FRAMEWORK_CONFIG);
    expect(normalizeFrameworkConfig(DEFAULT_FRAMEWORK_CONFIG)).toEqual(DEFAULT_FRAMEWORK_CONFIG);
  });

  it('normalizeFrameworkConfig is total across arbitrary inputs, preserves all invariants, and is strictly idempotent', () => {
    const configLikeArb = fc.oneof(
      fc.anything(),
      fc.record({
        brand: fc.option(
          fc.record({
            name: fc.option(fc.string(), { nil: undefined }),
            shortName: fc.option(fc.string(), { nil: undefined }),
            tagline: fc.option(fc.string(), { nil: undefined }),
            footerText: fc.option(fc.string(), { nil: undefined }),
          }),
          { nil: undefined },
        ),
        workspaces: fc.option(
          fc.array(
            fc.record({
              id: fc.oneof(fc.string({ maxLength: 20 }), fc.constant('all'), fc.constant('default')),
              label: fc.string({ maxLength: 40 }),
              domain: fc.option(fc.string({ maxLength: 60 }), { nil: undefined }),
            }),
            { maxLength: 8 },
          ),
          { nil: undefined },
        ),
        postTags: fc.option(
          fc.array(
            fc.record({
              id: fc.string({ maxLength: 20 }),
              label: fc.string({ maxLength: 30 }),
              tone: fc.oneof(fc.constantFrom(...POST_TAG_TONES), fc.string({ maxLength: 15 })),
            }),
            { maxLength: 8 },
          ),
          { nil: undefined },
        ),
        verificationFields: fc.option(
          fc.array(
            fc.record({
              key: fc.string({ maxLength: 20 }),
              label: fc.string({ maxLength: 30 }),
              placeholder: fc.string({ maxLength: 40 }),
              required: fc.oneof(fc.boolean(), fc.string()),
            }),
            { maxLength: 8 },
          ),
          { nil: undefined },
        ),
        ai: fc.option(
          fc.record({
            systemRole: fc.string({ maxLength: 120 }),
            guidelines: fc.array(fc.string({ maxLength: 80 }), { maxLength: 6 }),
          }),
          { nil: undefined },
        ),
        features: fc.option(
          fc.record({
            ideasEnabled: fc.oneof(fc.boolean(), fc.string()),
            discussionsEnabled: fc.oneof(fc.boolean(), fc.integer()),
            verificationEnabled: fc.oneof(fc.boolean(), fc.constant(null)),
            aiAssistEnabled: fc.boolean(),
          }),
          { nil: undefined },
        ),
      }),
    );

    fc.assert(
      fc.property(configLikeArb, (raw) => {
        const normalized = normalizeFrameworkConfig(raw);

        // Brand & labels are always non-empty
        expect(normalized.brand.name.length).toBeGreaterThan(0);
        expect(normalized.brand.shortName.length).toBeGreaterThan(0);
        expect(normalized.brand.tagline.length).toBeGreaterThan(0);
        expect(normalized.brand.footerText.length).toBeGreaterThan(0);
        expect(normalized.labels.heroHeadline.length).toBeGreaterThan(0);
        expect(normalized.labels.searchPlaceholder.length).toBeGreaterThan(0);

        // Workspaces: >= 1 valid concrete slug, unique, never 'all'
        expect(normalized.workspaces.length).toBeGreaterThanOrEqual(1);
        const wsIds = new Set<string>();
        for (const ws of normalized.workspaces) {
          expect(isWorkspaceId(ws.id)).toBe(true);
          expect(ws.id).not.toBe(ALL_WORKSPACES_ID);
          expect(wsIds.has(ws.id)).toBe(false);
          wsIds.add(ws.id);
          expect(ws.label.length).toBeGreaterThan(0);
        }

        // Post tags: >= 1 unique, valid tone
        expect(normalized.postTags.length).toBeGreaterThanOrEqual(1);
        const tagIds = new Set<string>();
        for (const tag of normalized.postTags) {
          expect(tagIds.has(tag.id)).toBe(false);
          tagIds.add(tag.id);
          expect((POST_TAG_TONES as readonly string[]).includes(tag.tone)).toBe(true);
          expect(tag.label.length).toBeGreaterThan(0);
        }

        // Verification fields: >= 1 unique keys, strict boolean required
        expect(normalized.verificationFields.length).toBeGreaterThanOrEqual(1);
        const fieldKeys = new Set<string>();
        for (const field of normalized.verificationFields) {
          expect(fieldKeys.has(field.key)).toBe(false);
          fieldKeys.add(field.key);
          expect(typeof field.required).toBe('boolean');
        }

        // AI & features
        expect(normalized.ai.systemRole.length).toBeGreaterThan(0);
        expect(normalized.ai.guidelines.length).toBeGreaterThanOrEqual(1);
        for (const line of normalized.ai.guidelines) {
          expect(line.length).toBeGreaterThan(0);
        }
        expect(typeof normalized.features.ideasEnabled).toBe('boolean');
        expect(typeof normalized.features.discussionsEnabled).toBe('boolean');
        expect(typeof normalized.features.verificationEnabled).toBe('boolean');
        expect(typeof normalized.features.aiAssistEnabled).toBe('boolean');

        // Strict idempotence: normalize(normalize(x)) === normalize(x)
        expect(normalizeFrameworkConfig(normalized)).toEqual(normalized);
      }),
      { numRuns: 300 },
    );
  });
});
