import React from 'react';
import { SvgClear, SvgClose } from './Icons';

interface ClearConfirmModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirmClearNotes: () => void;
}

export const ClearConfirmModal: React.FC<ClearConfirmModalProps> = ({
  isOpen,
  onCancel,
  onConfirmClearNotes,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Clear All Notes"
    >
      <div className="w-full max-w-sm bg-[#131722] border border-white/[0.12] rounded-2xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-rose-300">
            <SvgClear className="w-5 h-5" />
            <h2 className="text-sm font-semibold text-slate-100">Clear All Notes?</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
          >
            <SvgClose className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          This will remove all notes from the current project timeline. Your layers and project settings will remain intact.
        </p>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 px-4 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] text-xs font-medium text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirmClearNotes}
            className="h-10 px-4 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-semibold cursor-pointer"
          >
            Clear All Notes
          </button>
        </div>
      </div>
    </div>
  );
};
