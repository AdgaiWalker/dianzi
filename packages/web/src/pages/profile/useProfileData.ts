import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getErrorMessage,
  type MemberVerificationRecord,
  type ProfileResponse,
} from '@dianzi/shared';
import { api } from '@/services/api';
import { useUIStore } from '@/store/useUIStore';

type VerificationStatus = MemberVerificationRecord['status'];

export function useProfileData(token: string | null) {
  const notifications = useUIStore((state) => state.notifications);
  const setNotifications = useUIStore((state) => state.setNotifications);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState('');
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>('none');
  const [reloadKey, setReloadKey] = useState(0);
  const requestIdRef = useRef(0);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    let cancelled = false;

    setLoading(true);
    setError('');
    Promise.all([api.getProfile(), api.getNotifications(), api.getVerificationStatus()])
      .then(([profileResult, notificationResult, verificationResult]) => {
        if (cancelled || requestIdRef.current !== requestId) return;
        setProfile(profileResult);
        setNotifications(notificationResult.notifications);
        setVerificationStatus(verificationResult.verification?.status ?? 'none');
      })
      .catch((err) => {
        if (!cancelled && requestIdRef.current === requestId) {
          setError(getErrorMessage(err, '个人页加载失败'));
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
  }, [reloadKey, setNotifications, token]);

  return {
    profile,
    notifications,
    verificationStatus,
    setVerificationStatus,
    loading,
    error,
    reload,
  };
}

export type { VerificationStatus };
