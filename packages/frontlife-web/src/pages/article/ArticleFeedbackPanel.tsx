interface ArticleFeedbackPanelProps {
  reportOpen: boolean;
  reportReason: string;
  changeOpen: boolean;
  changeNote: string;
  onReportReasonChange: (value: string) => void;
  onChangeNoteChange: (value: string) => void;
  onSubmitReport: () => void;
  onSubmitChange: () => void;
}

export function ArticleFeedbackPanel({
  reportOpen,
  reportReason,
  changeOpen,
  changeNote,
  onReportReasonChange,
  onChangeNoteChange,
  onSubmitReport,
  onSubmitChange,
}: ArticleFeedbackPanelProps) {
  return (
    <>
      {reportOpen && (
        <div className="ux-single-stroke mt-5 bg-bg-subtle p-4" data-ux-single-stroke="true">
          <textarea
            value={reportReason}
            onChange={(event) => onReportReasonChange(event.target.value)}
            placeholder="请说明举报原因"
            className="h-20 w-full resize-none rounded-lg bg-white px-3 py-2 text-sm outline-none"
          />
          <button
            type="button"
            onClick={onSubmitReport}
            className="ux-btn-squish mt-2 inline-flex min-h-9 items-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
          >
            提交举报
          </button>
        </div>
      )}

      {changeOpen && (
        <div className="ux-single-stroke mt-4 bg-bg-subtle p-4" data-ux-single-stroke="true">
          <input
            value={changeNote}
            onChange={(event) => onChangeNoteChange(event.target.value)}
            placeholder="什么变了？"
            className="h-10 w-full rounded-lg bg-white px-3 text-sm outline-none"
          />
          <button
            type="button"
            onClick={onSubmitChange}
            className="ux-btn-squish mt-3 inline-flex min-h-9 items-center rounded-lg bg-sage px-4 text-sm font-medium text-white hover:bg-sage-dark"
          >
            提交反馈
          </button>
        </div>
      )}
    </>
  );
}
