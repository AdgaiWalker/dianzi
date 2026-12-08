import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getErrorMessage } from '@dianzi/shared';
import { getDefaultPostTagId, type PostTag } from '@/constants/post';
import { api, type SpaceSummary } from '@/services/api';
import { webEpisodeLogger } from '@/services/uxGuard';
import { useFrameworkConfig } from '@/store/useFrameworkStore';
import { parseComposerParams } from './composerParams';

interface UseHomeComposerInput {
  searchParams: URLSearchParams;
  canPost: boolean;
  userName: string | null;
  onPosted: (spaceId: string) => void;
}

export function useHomeComposer({
  searchParams,
  canPost,
  userName,
  onPosted,
}: UseHomeComposerInput) {
  const config = useFrameworkConfig();
  const allowedTagIds = useMemo(() => config.postTags.map((t) => t.id), [config.postTags]);
  const defaultTagId = getDefaultPostTagId(config.postTags);

  const [writeOpen, setWriteOpen] = useState(false);
  const [postContent, setPostContent] = useState('');
  const [postSpaceId, setPostSpaceId] = useState('');
  const [postTag, setPostTag] = useState<PostTag>(defaultTagId);
  const [spaces, setSpaces] = useState<SpaceSummary[]>([]);
  const [spacesError, setSpacesError] = useState('');
  const [postError, setPostError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const prefillKeyRef = useRef<string | null>(null);

  const homeSpaces = spaces.slice(0, 4);

  const loadSpaces = useCallback(() => {
    setSpacesError('');
    api
      .listSpaces()
      .then((result) => {
        setSpaces(result.spaces);
        if (result.spaces[0]) {
          setPostSpaceId((current) =>
            current && result.spaces.some((s) => s.id === current) ? current : result.spaces[0].id,
          );
        }
      })
      .catch((err) => {
        setSpaces([]);
        setSpacesError(getErrorMessage(err, '空间列表加载失败，请稍后重试。'));
      });
  }, []);

  useEffect(() => {
    loadSpaces();
  }, [loadSpaces]);

  useEffect(() => {
    if (spaces.length > 0 && !spaces.some((space) => space.id === postSpaceId)) {
      setPostSpaceId(spaces[0].id);
    }
  }, [postSpaceId, spaces]);

  useEffect(() => {
    if (!allowedTagIds.includes(postTag)) {
      setPostTag(defaultTagId);
    }
  }, [allowedTagIds, defaultTagId, postTag]);

  useEffect(() => {
    if (postContent.trim()) {
      setPostError('');
    }
  }, [postContent]);

  useEffect(() => {
    const parsed = parseComposerParams(searchParams, canPost, allowedTagIds);
    if (!parsed.writeOpen) return;

    setWriteOpen(true);

    if (parsed.tag) {
      setPostTag(parsed.tag);
    }

    if (parsed.prefillKey && parsed.prefillContent && prefillKeyRef.current !== parsed.prefillKey) {
      setPostContent(parsed.prefillContent);
      prefillKeyRef.current = parsed.prefillKey;
    }
  }, [allowedTagIds, canPost, searchParams]);

  const publishPost = async (): Promise<boolean> => {
    if (submitting) return false;
    const content = postContent.trim();
    if (!content) {
      setPostError(`请先填写想发布的${config.labels.feedLabel}内容。`);
      webEpisodeLogger.record({
        action: 'web_composer_publish',
        tier: 'L2',
        outcome: 'recovered',
        durationMs: 0,
        triggers: ['empty_composer_validation'],
      });
      return false;
    }
    if (!postSpaceId) {
      setPostError(`${config.labels.spaceLabel}列表尚未加载完成，请稍后重试。`);
      return false;
    }
    setPostError('');
    setSubmitting(true);
    const startedAt = Date.now();
    try {
      const result = await api.createPost({
        spaceId: postSpaceId,
        content,
        tags: [postTag],
        authorName: userName ?? config.labels.memberLabel,
      });
      webEpisodeLogger.record({
        action: 'web_composer_publish',
        tier: 'L2',
        outcome: 'completed',
        durationMs: Date.now() - startedAt,
        meta: { spaceId: result.post.spaceId, tag: postTag },
      });
      setPostContent('');
      setWriteOpen(false);
      onPosted(result.post.spaceId);
      return true;
    } catch (err) {
      webEpisodeLogger.record({
        action: 'web_composer_publish',
        tier: 'L2',
        outcome: 'abandoned',
        durationMs: Date.now() - startedAt,
        infraCode: 'server_5xx',
      });
      setPostError(getErrorMessage(err, '发布失败，请稍后重试。'));
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  return {
    writeOpen,
    setWriteOpen,
    postContent,
    setPostContent,
    postSpaceId,
    setPostSpaceId,
    postTag,
    setPostTag,
    spaces,
    spacesError,
    postError,
    setPostError,
    submitting,
    homeSpaces,
    loadSpaces,
    publishPost,
  };
}
