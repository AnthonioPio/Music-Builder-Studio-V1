import React from 'react';
import type { Layer, MixerSubView, ProjectData, SpeedPoint, ToneGraph } from '../types/music';
import { SvgMixerView, SvgSpeedControl, SvgVolumeMixerView } from './Icons';
import { SpeedControlView } from './SpeedControlView';
import { ToneMixerView } from './ToneMixerView';
import { VolumeMixerView } from './VolumeMixerView';

interface MixerViewProps {
  subView: MixerSubView;
  onChangeSubView: (next: MixerSubView) => void;
  project: ProjectData;
  activeLayerId: string;
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  onChangeMasterVolume: (vol: number) => void;
  onToggleMasterVolumeLock: () => void;
  onToggleMasterMute: () => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onUpdateSection: VolumeMixerViewSectionUpdater;
  onAddSection: (barFrom?: number, barTo?: number) => void;
  onChangeToneGraph: (
    updater: (prev: ToneGraph) => ToneGraph,
    options?: { recordHistory?: boolean; coalesceKey?: string },
  ) => void;
  onRecordMixerHistory: (snapshotGraph: ToneGraph, coalesceKey?: string) => void;
  onUndoMixer: () => void;
  onRedoMixer: () => void;
  canUndoMixer: boolean;
  canRedoMixer: boolean;
  onAuditionLayer: (layerId: string) => void;
  onDeleteCustomEffect: (id: string) => void;
  onApplyCustomEffectToLayer: (customEffectId: string, layerId: string) => void;
  onTogglePlayStop: () => void;
  onChangeBpm: (bpm: number) => void;
  onChangeSpeedEnvelope: (next: SpeedPoint[]) => void;
}

type VolumeMixerViewSectionUpdater = React.ComponentProps<typeof VolumeMixerView>['onUpdateSection'];

export const MixerView: React.FC<MixerViewProps> = ({
  subView,
  onChangeSubView,
  project,
  activeLayerId,
  rulerBeat,
  playheadBeat,
  isPlaying,
  onChangeMasterVolume,
  onToggleMasterVolumeLock,
  onToggleMasterMute,
  onUpdateLayer,
  onUpdateSection,
  onAddSection,
  onChangeToneGraph,
  onRecordMixerHistory,
  onUndoMixer,
  onRedoMixer,
  canUndoMixer,
  canRedoMixer,
  onAuditionLayer,
  onDeleteCustomEffect,
  onApplyCustomEffectToLayer,
  onTogglePlayStop,
  onChangeBpm,
  onChangeSpeedEnvelope,
}) => {
  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0B0E14] overflow-hidden">
      {/* Mixer View Sub-View Selector */}
      <div className="shrink-0 bg-[#131722] border-b border-white/[0.08] px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SvgMixerView className="w-4 h-4 text-amber-400 shrink-0" />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap">
            Mixer View
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Mixer Sub Views"
          className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/[0.08] overflow-x-auto studio-scroll"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'volume'}
            onClick={() => onChangeSubView('volume')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              subView === 'volume'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgVolumeMixerView className="w-3.5 h-3.5" />
            <span>Volume Mixer</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'tone'}
            onClick={() => onChangeSubView('tone')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              subView === 'tone'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgMixerView className="w-3.5 h-3.5" />
            <span>Tone Mixer</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'speed'}
            onClick={() => onChangeSubView('speed')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              subView === 'speed'
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgSpeedControl className="w-3.5 h-3.5" />
            <span>Speed Control</span>
          </button>
        </div>
      </div>

      {subView === 'volume' ? (
        <VolumeMixerView
          project={project}
          activeLayerId={activeLayerId}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onChangeMasterVolume={onChangeMasterVolume}
          onToggleMasterVolumeLock={onToggleMasterVolumeLock}
          onToggleMasterMute={onToggleMasterMute}
          onUpdateLayer={onUpdateLayer}
          onUpdateSection={onUpdateSection}
          onAddSection={onAddSection}
        />
      ) : subView === 'tone' ? (
        <ToneMixerView
          project={project}
          onChangeToneGraph={onChangeToneGraph}
          onRecordHistory={onRecordMixerHistory}
          onUndo={onUndoMixer}
          onRedo={onRedoMixer}
          canUndo={canUndoMixer}
          canRedo={canRedoMixer}
          onUpdateLayer={onUpdateLayer}
          onAuditionLayer={onAuditionLayer}
          onDeleteCustomEffect={onDeleteCustomEffect}
          onApplyCustomEffectToLayer={onApplyCustomEffectToLayer}
          onTogglePlayStop={onTogglePlayStop}
        />
      ) : (
        <SpeedControlView
          project={project}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onChangeBpm={onChangeBpm}
          onChangeSpeedEnvelope={onChangeSpeedEnvelope}
        />
      )}
    </div>
  );
};
