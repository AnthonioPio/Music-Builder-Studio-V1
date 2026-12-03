import React from 'react';
import type { ProjectData } from '../types/music';
import { SvgMixerView, SvgTimelineView } from './Icons';

interface ToneMixerViewProps {
  project: ProjectData;
  onBackToTimeline: () => void;
}

export const ToneMixerView: React.FC<ToneMixerViewProps> = ({
  project,
  onBackToTimeline,
}) => {
  return (
    <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-8 bg-[#0B0E14] overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#131722] border border-white/[0.08] rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <SvgMixerView className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-semibold text-slate-100">
                Tone Mixer View
              </h1>
              <p className="text-xs text-slate-400 font-mono-tabular">
                {project.name} · {project.layers.length} layer{project.layers.length === 1 ? '' : 's'} · Master {Math.round(project.masterVolume * 100)}%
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

        <div className="bg-[#0B0E14] rounded-xl border border-white/[0.06] p-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {project.layers.map((layer) => (
              <div
                key={layer.id}
                className="p-3 rounded-lg bg-[#131722] border border-white/[0.06] space-y-2"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: layer.color }}
                  />
                  <span className="text-xs font-medium text-slate-200 truncate">
                    {layer.name}
                  </span>
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-400">
                  Vol {Math.round(layer.volume * 100)}% {layer.muted ? '· Muted' : ''}
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-400 text-center pt-2">
            Dedicated Tone Mixer console routing and multi-band meters will be added in the next phase.
          </p>
        </div>
      </div>
    </div>
  );
};
