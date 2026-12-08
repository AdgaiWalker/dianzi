import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '@dianzi/shared';
import { api, type EntryDetail, type EntrySummary } from '@/services/api';

export function useArticleDetail(id: string | undefined, reloadKey: number) {
  const [entry, setEntry] = useState<EntryDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previousEntryId, setPreviousEntryId] = useState<string | null>(null);
  const [nextEntryId, setNextEntryId] = useState<string | null>(null);
  const [spaceEntries, setSpaceEntries] = useState<EntrySummary[]>([]);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!id) return;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    let cancelled = false;

    setLoading(true);
    setError('');

    api
      .getEntry(id)
      .then((result) => {
        if (cancelled || requestIdRef.current !== requestId) return;
        setEntry(result.entry);
        setPreviousEntryId(result.previousEntryId);
        setNextEntryId(result.nextEntryId);
        api
          .getSpace(result.entry.space.id)
          .then((spaceResult) => {
            if (!cancelled && requestIdRef.current === requestId) {
              setSpaceEntries(spaceResult.entries);
            }
          })
          .catch(() => undefined);
      })
      .catch((err) => {
        if (!cancelled && requestIdRef.current === requestId) {
          setError(getErrorMessage(err, '条目加载失败'));
        }
      })
      .finally(() => {
        if (!cancelled && requestIdRef.current === requestId) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      requestIdRef.current += 1;
    };
  }, [id, reloadKey]);

  return {
    entry,
    setEntry,
    spaceEntries,
    previousEntryId,
    nextEntryId,
    loading,
    error,
  };
}
