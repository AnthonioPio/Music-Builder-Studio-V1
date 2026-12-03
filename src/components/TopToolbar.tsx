import React from 'react';
import type { ViewMode } from '../types/music';
import {
  SvgClear,
  SvgEffects,
  SvgExportWav,
  SvgFolder,
  SvgInstrument,
  SvgJson,
  SvgLoop,
  SvgMixerView,
  SvgPlay,
  SvgReturn,
  SvgSheetView,
  SvgStop,
  SvgTimelineView,
} from './Icons';

interface TopToolbarProps {
  projectName: string;
  viewMode: ViewMode;
  onChangeView: (view: ViewMode) => void;
  isPlaying: boolean;
  onTogglePlayStop: () => void;
  onReturn: () => void;
  loopEnabled: boolean;
  onToggleLoop: () => void;
  bars: number;
  onChangeBars: (bars: number) => void;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  beatsPerBar: number;
  onChangeBeatsPerBar: (beatsPerBar: number) => void;
  activeEffectLabel: string;
  activeInstrumentLabel: string;
  onOpenEffects: () => void;
  onOpenInstruments: () => void;
  onOpenJson: () => void;
  onExportWav: () => void;
  onOpenProjects: () => void;
  onClearAll: () => void;
  isExporting: boolean;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  projectName,
  viewMode,
  onChangeView,
  isPlaying,
  onTogglePlayStop,
  onReturn,
  loopEnabled,
  onToggleLoop,
  bars,
  onChangeBars,
  bpm,
  onChangeBpm,
  beatsPerBar,
  onChangeBeatsPerBar,
  activeEffectLabel,
  activeInstrumentLabel,
  onOpenEffects,
  onOpenInstruments,
  onOpenJson,
  onExportWav,
  onOpenProjects,
  onClearAll,
  isExporting,
}) => {
  return (
    <header className="shrink-0 bg-[#131722] border-b border-white/[0.08] z-30 select-none">
      {/* Row 1: Studio Brand + View Switcher + Primary File Actions */}
      <div className="flex items-center justify-between gap-3 px-3 sm:px-4 h-12 border-b border-white/[0.06]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-sm sm:text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            Music Builder Studio
          </span>
          <span className="hidden md:inline text-slate-600" aria-hidden="true">/</span>
          <button
            type="button"
            onClick={onOpenProjects}
            className="hidden md:inline-flex items-center text-xs font-medium text-slate-300 hover:text-amber-300 truncate max-w-[160px] transition-colors cursor-pointer"
            title="Open Project Manager"
          >
            {projectName}
          </button>
        </div>

        {/* View Switcher */}
        <nav
          aria-label="Workspace Views"
          className="flex items-center gap-1 p-1 bg-[#0B0E14] rounded-lg border border-white/[0.07] shrink-0"
        >
          <button
            type="button"
            onClick={() => onChangeView('timeline')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              viewMode === 'timeline'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgTimelineView className="w-3.5 h-3.5" />
            <span>Timeline</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('sheet')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              viewMode === 'sheet'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgSheetView className="w-3.5 h-3.5" />
            <span>Music Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeView('mixer')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              viewMode === 'mixer'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgMixerView className="w-3.5 h-4" />
            <span>Tone Mixer</span>
          </button>
        </nav>
      </div>

      {/* Row 2: Transport, Sound Racks, Timing Controls, Project/Export Actions (Horizontally scrollable on narrow mobile) */}
      <div className="flex items-center gap-2 px-3 sm:px-4 py-1.5 overflow-x-auto no-scrollbar">
        {/* Transport Cluster */}
        <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-white/[0.08]">
          <button
            type="button"
            onClick={onTogglePlayStop}
            disabled={isExporting}
            title={isPlaying ? 'Stop and return (Space)' : 'Play from ruler / Point A (Space)'}
            className={`min-h-[40px] min-w-[44px] sm:min-w-[82px] px-3 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isPlaying
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            } disabled:opacity-50`}
          >
            {isPlaying ? <SvgStop className="w-4 h-4" /> : <SvgPlay className="w-4 h-4" />}
            <span className="hidden sm:inline">{isPlaying ? 'Stop' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onReturn}
            disabled={isExporting}
            title="Return ruler to Bar 1 Beat 1 (or Point A if isolation on)"
            className="min-h-[40px] min-w-[42px] px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] text-slate-200 border border-white/[0.08] flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <SvgReturn className="w-4 h-4" />
            <span className="hidden xl:inline">Return</span>
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            disabled={isExporting}
            title="Toggle Loop Playback"
            aria-pressed={loopEnabled}
            className={`min-h-[40px] min-w-[42px] px-2.5 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              loopEnabled
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                : 'bg-[#1A202E] border-white/[0.08] text-slate-300 hover:bg-[#232B3E]'
            }`}
          >
            <SvgLoop className="w-4 h-4" />
            <span className="hidden xl:inline">Loop</span>
          </button>
        </div>

        {/* Instruments & Effects */}
        <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-white/[0.08]">
          <button
            type="button"
            onClick={onOpenInstruments}
            className="min-h-[40px] px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="Select Instrument"
          >
            <SvgInstrument className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Instruments</span>
            <span className="hidden lg:inline text-slate-400 font-normal truncate max-w-[96px]">
              · {activeInstrumentLabel}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenEffects}
            className="min-h-[40px] px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="Configure Audio Effects"
          >
            <SvgEffects className="w-4 h-4 text-sky-400 shrink-0" />
            <span>Effects</span>
            <span className="hidden lg:inline text-slate-400 font-normal truncate max-w-[88px]">
              · {activeEffectLabel}
            </span>
          </button>
        </div>

        {/* Song Timing Inputs: Bars, BPM, Beats/Bar */}
        <div className="flex items-center gap-2 shrink-0 pr-2 border-r border-white/[0.08]">
          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 h-[40px] shrink-0">
            <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">Bars</span>
            <input
              type="number"
              min={1}
              max={256}
              step={0.5}
              value={bars}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isNaN(v) && v >= 1 && v <= 256) onChangeBars(v);
              }}
              aria-label="Number of bars"
              className="w-12 bg-transparent text-xs font-mono-tabular text-slate-100 text-right focus:outline-none"
            />
          </label>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 h-[40px] shrink-0">
            <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">BPM</span>
            <input
              type="number"
              min={20}
              max={320}
              step={1}
              value={bpm}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!Number.isNaN(v) && v >= 20 && v <= 320) onChangeBpm(v);
              }}
              aria-label="Tempo BPM"
              className="w-11 bg-transparent text-xs font-mono-tabular text-amber-300 text-right focus:outline-none"
            />
          </label>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 h-[40px] shrink-0">
            <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">Beats/Bar</span>
            <input
              type="number"
              min={1}
              max={16}
              step={1}
              value={beatsPerBar}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!Number.isNaN(v) && v >= 1 && v <= 16) onChangeBeatsPerBar(v);
              }}
              aria-label="Beats per bar"
              className="w-9 bg-transparent text-xs font-mono-tabular text-slate-100 text-right focus:outline-none"
            />
          </label>
        </div>

        {/* File, Export, Projects & Clear */}
        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <button
            type="button"
            onClick={onOpenJson}
            className="min-h-[40px] px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="Import / Export JSON"
          >
            <SvgJson className="w-4 h-4 text-slate-300" />
            <span>JSON</span>
          </button>

          <button
            type="button"
            onClick={onExportWav}
            disabled={isExporting}
            className="min-h-[40px] px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            title="Export WAV Audio"
          >
            <SvgExportWav className="w-4 h-4 text-emerald-400" />
            <span>Export WAV</span>
          </button>

          <button
            type="button"
            onClick={onOpenProjects}
            className="min-h-[40px] px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="Project Manager"
          >
            <SvgFolder className="w-4 h-4 text-amber-400" />
            <span>Projects</span>
          </button>

          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[40px] px-2.5 rounded-lg bg-[#1A202E] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-slate-300 hover:text-rose-300 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="Clear All Notes"
          >
            <SvgClear className="w-4 h-4" />
            <span className="hidden sm:inline">Clear All</span>
          </button>
        </div>
      </div>
    </header>
  );
};
