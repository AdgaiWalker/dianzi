import { useState } from 'react';
import { getErrorMessage } from '@dianzi/shared';
import { api, type EntryDetail } from '@/services/api';

interface UseArticleActionsInput {
  entry: EntryDetail | null;
  setEntry: (entry: EntryDetail) => void;
  token: string | null;
  navigateToLogin: () => void;
}

export function useArticleActions({
  entry,
  setEntry,
  token,
  navigateToLogin,
}: UseArticleActionsInput) {
  const [helpfulDone, setHelpfulDone] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [changeNote, setChangeNote] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  const requireLogin = () => {
    if (token) return false;
    navigateToLogin();
    return true;
  };

  const markHelpful = async () => {
    if (requireLogin()) return;
    if (!entry || helpfulDone) return;
    setActionError('');
    try {
      const result = await api.markEntryHelpful(entry.id);
      setEntry({ ...entry, helpfulCount: result.helpfulCount, confirmedAt: result.confirmedAt });
      setHelpfulDone(true);
      setMessage('已确认有帮助');
    } catch (err) {
      setActionError(getErrorMessage(err, '确认失败，请稍后重试。'));
    }
  };

  const submitChange = async () => {
    if (requireLogin()) return;
    if (!entry || !changeNote.trim()) return;
    setActionError('');
    try {
      const result = await api.markEntryChanged(entry.id, changeNote.trim());
      setEntry({
        ...entry,
        changedCount: result.changedCount,
        changeNotes: [result.feedback, ...entry.changeNotes],
      });
      setChangeNote('');
      setChangeOpen(false);
      setMessage('变化反馈已提交');
    } catch (err) {
      setActionError(getErrorMessage(err, '变化反馈提交失败，请稍后重试。'));
    }
  };

  const submitReport = async () => {
    if (requireLogin()) return;
    if (!entry || !reportReason.trim()) return;
    setActionError('');
    try {
      await api.reportContent({
        targetType: 'entry',
        targetId: entry.id,
        reason: reportReason.trim(),
      });
      setReportReason('');
      setReportOpen(false);
      setMessage('举报已提交');
    } catch (err) {
      setActionError(getErrorMessage(err, '举报提交失败，请稍后重试。'));
    }
  };

  const favoriteEntry = async () => {
    if (requireLogin()) return;
    if (!entry) return;
    setActionError('');
    try {
      await api.favorite({ targetType: 'entry', targetId: entry.id });
      setMessage('已收藏');
    } catch (err) {
      setActionError(getErrorMessage(err, '收藏失败，请稍后重试。'));
    }
  };

  const resolveChanged = async () => {
    if (!token || !entry) return;
    setActionError('');
    try {
      await api.resolveEntryChanged(entry.id);
      setEntry({ ...entry, changedCount: 0, changeNotes: [] });
      setMessage('已确认内容更新，变化标记已解除');
    } catch (err) {
      setActionError(getErrorMessage(err, '解除变化标记失败'));
    }
  };

  const startEdit = () => {
    if (!entry) return;
    setIsEditing(true);
    setEditTitle(entry.title);
    setEditContent(entry.content);
    setEditSummary(entry.summary || '');
    setEditError('');
  };

  const cancelEdit = () => {
    setIsEditing(false);
    setEditTitle('');
    setEditContent('');
    setEditSummary('');
    setEditError('');
  };

  const submitEdit = async () => {
    if (!token || !entry) return;
    if (!editTitle.trim() || !editContent.trim()) {
      setEditError('标题和内容不能为空');
      return;
    }
    setEditError('');
    setEditSubmitting(true);
    try {
      const result = await api.updateEntry(entry.id, {
        title: editTitle.trim(),
        content: editContent.trim(),
        summary: editSummary.trim() || undefined,
      });
      setEntry(result.entry);
      cancelEdit();
      setMessage('内容已更新');
    } catch (err) {
      setEditError(getErrorMessage(err, '更新失败，请稍后重试'));
    } finally {
      setEditSubmitting(false);
    }
  };

  const toggleReportOpen = () => {
    if (requireLogin()) return;
    setReportOpen((value) => !value);
  };

  const toggleChangeOpen = () => {
    if (requireLogin()) return;
    setChangeOpen((value) => !value);
  };

  return {
    helpfulDone,
    changeOpen,
    changeNote,
    setChangeNote,
    reportOpen,
    reportReason,
    setReportReason,
    message,
    actionError,
    isEditing,
    editTitle,
    setEditTitle,
    editContent,
    setEditContent,
    editSummary,
    setEditSummary,
    editSubmitting,
    editError,
    markHelpful,
    submitChange,
    submitReport,
    favoriteEntry,
    resolveChanged,
    startEdit,
    cancelEdit,
    submitEdit,
    toggleReportOpen,
    toggleChangeOpen,
  };
}
