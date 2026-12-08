import { useState } from 'react';
import {
  getErrorMessage,
  type AccountDeletionRequestRecord,
  type DataExportResponse,
  type FrameworkVerificationField,
} from '@dianzi/shared';
import { api } from '@/services/api';
import { useUIStore } from '@/store/useUIStore';
import type { VerificationStatus } from './useProfileData';

export function useProfileActions(
  setVerificationStatus: (status: VerificationStatus) => void,
) {
  const markNotificationRead = useUIStore((state) => state.markNotificationRead);
  const [notificationError, setNotificationError] = useState('');
  const [exportResult, setExportResult] = useState<DataExportResponse | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState('');
  const [deletionReason, setDeletionReason] = useState('');
  const [deletionRequest, setDeletionRequest] = useState<AccountDeletionRequestRecord | null>(null);
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [deletionError, setDeletionError] = useState('');
  const [verifyDialogOpen, setVerifyDialogOpen] = useState(false);
  const [verifyValues, setVerifyValues] = useState<Record<string, string>>({});
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  const setVerifyField = (key: string, value: string) => {
    setVerifyValues((current) => ({ ...current, [key]: value }));
  };

  const exportData = async () => {
    setExportLoading(true);
    setExportError('');

    try {
      setExportResult(await api.exportUserData());
    } catch (err) {
      setExportError(getErrorMessage(err, '数据导出失败，请稍后重试。'));
    } finally {
      setExportLoading(false);
    }
  };

  const requestDeletion = async () => {
    setDeletionLoading(true);
    setDeletionError('');

    try {
      const result = await api.requestAccountDeletion({
        reason: deletionReason,
      });
      setDeletionRequest(result);
      setDeletionReason('');
    } catch (err) {
      setDeletionError(getErrorMessage(err, '注销申请提交失败，请稍后重试。'));
    } finally {
      setDeletionLoading(false);
    }
  };

  const submitVerificationApplication = async (
    fields: readonly FrameworkVerificationField[],
  ): Promise<boolean> => {
    const cleaned: Record<string, string> = {};
    for (const field of fields) {
      const val = (verifyValues[field.key] ?? '').trim();
      if (field.required && !val) {
        setVerifyError(`请填写${field.label}。`);
        return false;
      }
      if (val) {
        cleaned[field.key] = val;
      }
    }

    setVerifyError('');
    setVerifySubmitting(true);
    try {
      await api.submitVerification({ fields: cleaned });
      setVerificationStatus('pending');
      setVerifyDialogOpen(false);
      setVerifyValues({});
      return true;
    } catch (err) {
      setVerifyError(getErrorMessage(err, '核验申请提交失败，请稍后重试。'));
      return false;
    } finally {
      setVerifySubmitting(false);
    }
  };

  const markNotificationAsRead = async (id: string) => {
    setNotificationError('');
    try {
      await api.markNotificationRead(id);
      markNotificationRead(id);
    } catch (err) {
      setNotificationError(getErrorMessage(err, '通知标记已读失败，请稍后重试。'));
    }
  };

  const closeVerifyDialog = () => {
    setVerifyDialogOpen(false);
    setVerifyValues({});
    setVerifyError('');
  };

  return {
    notificationError,
    exportResult,
    exportLoading,
    exportError,
    deletionReason,
    setDeletionReason,
    deletionRequest,
    deletionLoading,
    deletionError,
    verifyDialogOpen,
    setVerifyDialogOpen,
    verifyValues,
    setVerifyField,
    verifySubmitting,
    verifyError,
    setVerifyError,
    exportData,
    requestDeletion,
    submitVerificationApplication,
    markNotificationAsRead,
    closeVerifyDialog,
  };
}
