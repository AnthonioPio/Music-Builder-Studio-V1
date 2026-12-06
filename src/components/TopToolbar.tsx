import React, { useEffect, useRef, useState } from 'react';
import type { ViewMode } from '../types/music';
import {
  SvgChevronDown,
  SvgClear,
  SvgEffects,
  SvgFolder,
  SvgInstrument,
  SvgLayersView,
  SvgLoop,
  SvgMixerView,
  SvgPause,
  SvgPianoView,
  SvgPlay,
  SvgReturn,
  SvgSheetView,
  SvgStop,
  SvgTimelineView,
  SvgVolumeMixerView,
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
  fullWidth?: boolean;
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
  fullWidth = false,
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
    <label
      className={`flex items-center ${
        fullWidth ? 'justify-between w-full' : 'gap-1.5 shrink-0'
      } bg-[#0B0E14] border border-white/[0.08] focus-within:border-amber-500/70 rounded-lg px-2.5 h-[40px]`}
    >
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
  const [trackMenuOpen, setTrackMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; right: number }>({
    top: 98,
    right: 16,
  });
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);

  const updateMenuPosition = () => {
    const btn = menuButtonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const right = Math.max(12, window.innerWidth - rect.right);
    setMenuPosition({
      top: rect.bottom + 6,
      right,
    });
  };

  useEffect(() => {
    setTrackMenuOpen(false);
  }, [viewMode]);

  useEffect(() => {
    if (!trackMenuOpen) return;
    updateMenuPosition();

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuPanelRef.current?.contains(target) ||
        menuButtonRef.current?.contains(target)
      ) {
        return;
      }
      setTrackMenuOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTrackMenuOpen(false);
      }
    };

    const handleResize = () => {
      updateMenuPosition();
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [trackMenuOpen]);

  return (
    <header className="shrink-0 bg-[#131722] border-b border-white/[0.08] z-30 select-none">
      {/* Row 1: Studio Brand + Project Manager beside Views Switcher */}
      <div className="flex items-center justify-between gap-3 px-3 sm:px-4 h-12 border-b border-white/[0.06]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-sm sm:text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            Music Builder Studio
          </span>
          <span className="hidden md:inline text-slate-600" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            onClick={onOpenProjects}
            className="hidden md:inline-flex items-center text-xs font-medium text-slate-300 hover:text-amber-300 truncate max-w-[160px] transition-colors cursor-pointer"
            title="Open Project Manager"
          >
            {projectName}
          </button>
        </div>

        {/* Views Switcher + Project Manager on the Right */}
        <div className="flex items-center gap-2 min-w-0">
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
              onClick={() => onChangeView('layers')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                viewMode === 'layers'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <SvgLayersView className="w-3.5 h-3.5" />
              <span>Layers &amp; Sections</span>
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
              onClick={() => onChangeView('volume')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                viewMode === 'volume'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <SvgVolumeMixerView className="w-3.5 h-3.5" />
              <span>Volume Mixer</span>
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

          <button
            type="button"
            onClick={onOpenProjects}
            className="h-9 px-2.5 sm:px-3 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] hover:border-amber-400/50 text-slate-200 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title="Project Manager (Projects, JSON Import/Export, WAV Export)"
          >
            <SvgFolder className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="hidden sm:inline">Projects</span>
          </button>
        </div>
      </div>

      {/* Row 2: Transport & Grouped Track/Timing Menu */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 overflow-x-auto no-scrollbar">
        {/* Transport Cluster */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePlayStop}
            disabled={isExporting}
            title={
              isPlaying
                ? 'Stop and return (Space)'
                : isPaused
                  ? 'Resume from pause (Space)'
                  : 'Play from ruler / Point A (Space)'
            }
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

        {/* Grouped Dropdown Menu for Instruments, Effects, Bars, BPM, Beats/Bar & Clear All Notes */}
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={trackMenuOpen}
            aria-haspopup="true"
            onClick={() => {
              if (!trackMenuOpen) updateMenuPosition();
              setTrackMenuOpen((open) => !open);
            }}
            className={`min-h-[40px] px-3 rounded-lg border flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              trackMenuOpen
                ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                : 'bg-[#1A202E] hover:bg-[#232B3E] border-white/[0.08] text-slate-200'
            }`}
            title="Instruments, Effects, Bars, BPM, Beats/Bar & Clear All Notes"
          >
            <SvgInstrument className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Track & Timing</span>
            <span className="hidden md:inline text-slate-400 font-normal font-mono-tabular">
              · {activeInstrumentLabel} · {bars}b · {bpm} BPM · {beatsPerBar}/4
            </span>
            <SvgChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                trackMenuOpen ? 'rotate-180 text-amber-300' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Track & Timing Dropdown Panel (fixed-positioned to prevent horizontal-scroll clipping) */}
      {trackMenuOpen && (
        <div
          ref={menuPanelRef}
          role="menu"
          aria-label="Track and Timing Controls"
          style={{ top: menuPosition.top, right: menuPosition.right }}
          className="fixed z-50 w-[300px] sm:w-[320px] rounded-xl bg-[#131722] border border-white/[0.12] shadow-2xl p-3 space-y-3"
        >
          {/* Sound Racks */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-0.5">
              Sound & Effects
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setTrackMenuOpen(false);
                  onOpenInstruments();
                }}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center justify-between gap-2 text-xs font-medium transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <SvgInstrument className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Instruments</span>
                </span>
                <span className="text-[11px] text-amber-300 truncate max-w-[130px]">
                  {activeInstrumentLabel}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setTrackMenuOpen(false);
                  onOpenEffects();
                }}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center justify-between gap-2 text-xs font-medium transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <SvgEffects className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Effects</span>
                </span>
                <span className="text-[11px] text-sky-300 truncate max-w-[130px]">
                  {activeEffectLabel}
                </span>
              </button>
            </div>
          </div>

          {/* Timing Inputs */}
          <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-0.5">
              Song Timing
            </div>
            <div className="space-y-1.5">
              <ToolbarNumberField
                label="Bars"
                ariaLabel="Number of bars"
                value={bars}
                min={1}
                max={256}
                step={0.5}
                allowDecimal
                widthClass="w-16"
                fullWidth
                onCommit={onChangeBars}
              />

              <ToolbarNumberField
                label="BPM"
                ariaLabel="Tempo BPM"
                value={bpm}
                min={20}
                max={320}
                step={1}
                widthClass="w-16"
                valueColorClass="text-amber-300"
                fullWidth
                onCommit={onChangeBpm}
              />

              <ToolbarNumberField
                label="Beats / Bar"
                ariaLabel="Beats per bar"
                value={beatsPerBar}
                min={1}
                max={16}
                step={1}
                widthClass="w-16"
                fullWidth
                onCommit={onChangeBeatsPerBar}
              />
            </div>
          </div>

          {/* Clear All Notes */}
          <div className="pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setTrackMenuOpen(false);
                onClearAll();
              }}
              className="w-full min-h-[40px] px-3 rounded-lg bg-[#1A202E] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-slate-200 hover:text-rose-300 flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer"
            >
              <SvgClear className="w-4 h-4 shrink-0" />
              <span>Clear All Notes</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
