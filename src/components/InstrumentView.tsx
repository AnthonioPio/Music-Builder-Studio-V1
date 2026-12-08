import React from 'react';
import type { InstrumentSubView, Layer, ProjectData } from '../types/music';
import { GuitarView } from './GuitarView';
import { SvgGuitarView, SvgInstrument, SvgPianoView } from './Icons';
import { PianoView } from './PianoView';

interface InstrumentViewProps {
  subView: InstrumentSubView;
  onChangeSubView: (next: InstrumentSubView) => void;
  project: ProjectData;
  activeLayerId: string;
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  onSetRulerBeat: (beat: number) => void;
  onAuditionNote: (midi: number, layerId?: string) => void;
  onTogglePlayStop: () => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
}

export const InstrumentView: React.FC<InstrumentViewProps> = ({
  subView,
  onChangeSubView,
  project,
  activeLayerId,
  rulerBeat,
  playheadBeat,
  isPlaying,
  onSetRulerBeat,
  onAuditionNote,
  onTogglePlayStop,
  onUpdateLayer,
}) => {
  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#090C12] overflow-hidden">
      {/* Instrument View Sub-View Selector */}
      <div className="shrink-0 bg-[#131722] border-b border-white/[0.08] px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SvgInstrument className="w-4 h-4 text-amber-400 shrink-0" />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap">
            Instrument View
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Instrument Sub Views"
          className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'piano'}
            onClick={() => onChangeSubView('piano')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              subView === 'piano'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgPianoView className="w-3.5 h-3.5" />
            <span>Piano</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'guitar'}
            onClick={() => onChangeSubView('guitar')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              subView === 'guitar'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgGuitarView className="w-3.5 h-3.5" />
            <span>Guitar</span>
          </button>
        </div>
      </div>

      {subView === 'piano' ? (
        <PianoView
          project={project}
          activeLayerId={activeLayerId}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onSetRulerBeat={onSetRulerBeat}
          onAuditionNote={onAuditionNote}
          onTogglePlayStop={onTogglePlayStop}
          onUpdateLayer={onUpdateLayer}
        />
      ) : (
        <GuitarView
          project={project}
          activeLayerId={activeLayerId}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onSetRulerBeat={onSetRulerBeat}
          onAuditionNote={onAuditionNote}
          onTogglePlayStop={onTogglePlayStop}
          onUpdateLayer={onUpdateLayer}
        />
      )}
    </div>
  );
};
