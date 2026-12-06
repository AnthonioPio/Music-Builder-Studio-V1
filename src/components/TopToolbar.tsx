import React from 'react';
import type { ViewMode } from '../types/music';
import {
  SvgClear,
  SvgEffects,
  SvgFolder,
  SvgInstrument,
  SvgLoop,
  SvgMixerView,
  SvgPause,
  SvgPianoView,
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
  isPaused: boolean;
  onTogglePlayStop: () => void;
  onTogglePause: () => void;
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
  onOpenProjects: () => void;
  onClearAll: () => void;
  isExporting: boolean;
}

interface ToolbarNumberFieldProps {
  label: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  allowDecimal?: boolean;
  widthClass: string;
  valueColorClass?: string;
  onCommit: (next: number) => void;
}

const ToolbarNumberField: React.FC<ToolbarNumberFieldProps> = ({
  label,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  allowDecimal = false,
  widthClass,
  valueColorClass = 'text-slate-100',
  onCommit,
}) => {
  const [draft, setDraft] = React.useState<string>(() => String(value));
  const focusedRef = React.useRef(false);

  React.useEffect(() => {
    if (!focusedRef.current) {
      setDraft(String(value));
    }
  }, [value]);

  const clampValue = (num: number): number => {
    const clamped = Math.max(min, Math.min(max, num));
    return allowDecimal ? Math.round(clamped * 100) / 100 : Math.round(clamped);
  };

  const commitDraft = (raw: string) => {
    const parsed = allowDecimal ? parseFloat(raw) : parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = clampValue(parsed);
    setDraft(String(next));
    if (next !== value) {
      onCommit(next);
    }
  };

  return (
    <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] focus-within:border-amber-500/70 rounded-lg px-2.5 h-[40px] shrink-0">
      <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
        {label}
      </span>
      <input
        type="text"
        inputMode={allowDecimal ? 'decimal' : 'numeric'}
        value={draft}
        aria-label={ariaLabel}
        onFocus={(e) => {
          focusedRef.current = true;
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const parsed = allowDecimal ? parseFloat(raw) : parseInt(raw, 10);
          if (!Number.isNaN(parsed) && parsed >= min && parsed <= max) {
            const normalized = allowDecimal
              ? Math.round(parsed * 100) / 100
              : Math.round(parsed);
            onCommit(normalized);
          }
        }}
        onBlur={() => {
          focusedRef.current = false;
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            focusedRef.current = false;
            commitDraft(draft);
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            focusedRef.current = false;
            setDraft(String(value));
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const delta = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 5 : 1);
            const current = allowDecimal ? parseFloat(draft) : parseInt(draft, 10);
            const base = Number.isNaN(current) ? value : current;
            const next = clampValue(base + delta);
            setDraft(String(next));
            onCommit(next);
          }
        }}
        className={`${widthClass} bg-transparent text-xs font-mono-tabular ${valueColorClass} text-right focus:outline-none select-text`}
      />
    </label>
  );
};

export const TopToolbar: React.FC<TopToolbarProps> = ({
  projectName,
  viewMode,
  onChangeView,
  isPlaying,
  isPaused,
  onTogglePlayStop,
  onTogglePause,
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
          className="flex items-center gap-1 p-1 bg-[#0B0E14] rounded-lg border border-white/[0.07] min-w-0 overflow-x-auto no-scrollbar"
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
          <button
            type="button"
            onClick={() => onChangeView('piano')}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              viewMode === 'piano'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <SvgPianoView className="w-3.5 h-3.5" />
            <span>Piano</span>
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
            title={isPlaying ? 'Stop and return (Space)' : isPaused ? 'Resume from pause (Space)' : 'Play from ruler / Point A (Space)'}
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
            onClick={onTogglePause}
            disabled={isExporting || (!isPlaying && !isPaused)}
            aria-pressed={isPaused}
            title={isPaused ? 'Resume from paused beat' : 'Pause at current playhead'}
            className={`min-h-[40px] min-w-[42px] px-2.5 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
              isPaused
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300 hover:bg-amber-500/30'
                : 'bg-[#1A202E] border-white/[0.08] text-slate-200 hover:bg-[#232B3E]'
            }`}
          >
            <SvgPause className="w-4 h-4" />
            <span className="hidden sm:inline">{isPaused ? 'Paused' : 'Pause'}</span>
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
          <ToolbarNumberField
            label="Bars"
            ariaLabel="Number of bars"
            value={bars}
            min={1}
            max={256}
            step={0.5}
            allowDecimal
            widthClass="w-11"
            onCommit={onChangeBars}
          />

          <ToolbarNumberField
            label="BPM"
            ariaLabel="Tempo BPM"
            value={bpm}
            min={20}
            max={320}
            step={1}
            widthClass="w-11"
            valueColorClass="text-amber-300"
            onCommit={onChangeBpm}
          />

          <ToolbarNumberField
            label="Beats/Bar"
            ariaLabel="Beats per bar"
            value={beatsPerBar}
            min={1}
            max={16}
            step={1}
            widthClass="w-8"
            onCommit={onChangeBeatsPerBar}
          />
        </div>

        {/* Projects & Clear */}
        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <button
            type="button"
            onClick={onOpenProjects}
            className="min-h-[40px] px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="Project Manager (Projects, JSON Import/Export, WAV Export)"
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
