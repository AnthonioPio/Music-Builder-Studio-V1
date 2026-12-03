import React from 'react';
import type { ProjectData } from '../types/music';
import { SvgSheetView, SvgTimelineView } from './Icons';

interface MusicSheetViewProps {
  project: ProjectData;
  onBackToTimeline: () => void;
}

export const MusicSheetView: React.FC<MusicSheetViewProps> = ({
  project,
  onBackToTimeline,
}) => {
  return (
    <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-8 bg-[#0B0E14] overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#131722] border border-white/[0.08] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <SvgSheetView className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-semibold text-slate-100">
                Music Sheet View
              </h1>
              <p className="text-xs text-slate-400 font-mono-tabular">
                {project.name} · {project.bpm} BPM · {project.beatsPerBar}/4 · {project.notes.length} notes
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToTimeline}
            className="h-10 px-3.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <SvgTimelineView className="w-4 h-4 text-amber-400" />
            <span>Back to Timeline</span>
          </button>
        </div>

        {/* Clean Grand Staff Canvas Shell */}
        <div className="bg-[#0B0E14] rounded-xl border border-white/[0.06] p-6 space-y-6">
          {[0, 1].map((staff) => (
            <div key={staff} className="space-y-2.5 py-1">
              {[0, 1, 2, 3, 4].map((line) => (
                <div key={line} className="h-px w-full bg-white/[0.12]" />
              ))}
            </div>
          ))}
          <p className="text-xs text-slate-400 text-center">
            Music Sheet notation layout and engraving controls will be added in the next phase.
          </p>
        </div>
      </div>
    </div>
  );
};
