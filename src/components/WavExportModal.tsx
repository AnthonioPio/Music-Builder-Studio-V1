import React from 'react';
import { SvgClose, SvgDownload, SvgExportWav } from './Icons';

interface WavExportModalProps {
  isOpen: boolean;
  format?: 'wav' | 'mp3';
  progress: number;
  status: 'idle' | 'rendering' | 'done' | 'error';
  errorMessage: string | null;
  downloadUrl: string | null;
  fileName: string;
  activeLayerNames?: string[];
  onClose: () => void;
}

export const WavExportModal: React.FC<WavExportModalProps> = ({
  isOpen,
  format = 'wav',
  progress,
  status,
  errorMessage,
  downloadUrl,
  fileName,
  activeLayerNames = [],
  onClose,
}) => {
  if (!isOpen) return null;

  const isMp3 = format === 'mp3';
  const formatLabel = isMp3 ? 'MP3' : 'WAV';
  const encodingLabel = isMp3 ? '192 kbps MP3' : '16-bit PCM WAV';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Export ${formatLabel} Audio`}
    >
      <div className="w-full max-w-md bg-[#131722] border border-white/[0.12] rounded-2xl shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <SvgExportWav className={`w-5 h-5 ${isMp3 ? 'text-sky-400' : 'text-emerald-400'}`} />
            <h2 className="text-sm font-semibold text-slate-100">
              Export {formatLabel} Audio
            </h2>
          </div>
          {status !== 'rendering' && (
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${formatLabel} Export Modal`}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <SvgClose className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.07] text-[11px] text-slate-300">
          {activeLayerNames.length > 0 ? (
            <span>
              Active layers ({activeLayerNames.length}):{' '}
              <span className={`${isMp3 ? 'text-sky-300' : 'text-emerald-300'} font-medium`}>
                {activeLayerNames.join(', ')}
              </span>
            </span>
          ) : (
            <span className="text-amber-300">
              No active layers (all layers are muted or hidden) — exported {formatLabel} will be silent.
            </span>
          )}
        </div>

        {status === 'rendering' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              Rendering active layers to {encodingLabel}. Playback and live auditioning are paused until rendering completes.
            </p>
            <div className="w-full h-2.5 rounded-full bg-[#0B0E14] overflow-hidden border border-white/[0.06]">
              <div
                className={`h-full transition-all duration-150 ${
                  isMp3 ? 'bg-sky-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(5, progress))}%` }}
              />
            </div>
            <div
              className={`text-right text-xs font-mono-tabular ${
                isMp3 ? 'text-sky-300' : 'text-emerald-300'
              }`}
            >
              {progress}%
            </div>
          </div>
        )}

        {status === 'done' && downloadUrl && (
          <div className="space-y-4">
            <p className="text-xs text-slate-300">
              Your {formatLabel} audio render of the active layers is ready.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] text-xs font-medium text-slate-200 cursor-pointer"
              >
                Close
              </button>
              <a
                href={downloadUrl}
                download={fileName}
                className={`h-10 px-4 rounded-lg text-slate-950 text-xs font-semibold flex items-center gap-1.5 ${
                  isMp3
                    ? 'bg-sky-400 hover:bg-sky-300'
                    : 'bg-emerald-500 hover:bg-emerald-400'
                }`}
              >
                <SvgDownload className="w-4 h-4" />
                <span>Download {formatLabel}</span>
              </a>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-3">
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
              {errorMessage ?? 'Audio rendering failed.'}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-lg bg-[#1A202E] text-xs text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
