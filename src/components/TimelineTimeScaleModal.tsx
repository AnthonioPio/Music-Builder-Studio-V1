import React, { useEffect, useMemo, useState } from 'react';
import type { NoteItem } from '../types/music';
import { SvgClose, SvgTimeScale } from './Icons';

interface TimelineTimeScaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentBpm: number;
  bars: number;
  beatsPerBar: number;
  notes: NoteItem[];
  layerCount: number;
  currentSnapStep: number;
  onApplyScale: (
    factor: number,
    options: {
      newBpm?: number;
      scaleStructure: boolean;
      snapStep?: number | null;
    },
  ) => void;
}

const RATIO_PRESETS: Array<{ label: string; sublabel: string; factor: number }> = [
  { label: '0.25×', sublabel: 'Quarter', factor: 0.25 },
  { label: '0.5×', sublabel: 'Half', factor: 0.5 },
  { label: '0.75×', sublabel: '3/4', factor: 0.75 },
  { label: '1.5×', sublabel: '1.5×', factor: 1.5 },
  { label: '2×', sublabel: 'Double', factor: 2 },
];

const SNAP_MODE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'exact', label: 'Exact proportional (keep relative lengths)' },
  { value: '0.25', label: 'Snap to 1/4 beat' },
  { value: '0.125', label: 'Snap to 1/8 beat' },
  { value: '0.0625', label: 'Snap to 1/16 beat' },
  { value: '0.03125', label: 'Snap to 1/32 beat' },
  { value: '0.015625', label: 'Snap to 1/64 beat' },
  { value: '0.0078125', label: 'Snap to 1/128 beat' },
];

function formatBeat(value: number): string {
  return Number(value.toFixed(7)).toString();
}

export const TimelineTimeScaleModal: React.FC<TimelineTimeScaleModalProps> = ({
  isOpen,
  onClose,
  currentBpm,
  bars,
  beatsPerBar,
  notes,
  layerCount,
  currentSnapStep,
  onApplyScale,
}) => {
  const [factorInput, setFactorInput] = useState<string>('0.5');
  const [targetBpmInput, setTargetBpmInput] = useState<string>(() =>
    String(Math.max(20, Math.round(currentBpm * 0.5))),
  );
  const [updateBpm, setUpdateBpm] = useState<boolean>(true);
  const [scaleStructure, setScaleStructure] = useState<boolean>(true);
  const [snapMode, setSnapMode] = useState<string>('exact');

  useEffect(() => {
    if (!isOpen) return;
    setFactorInput('0.5');
    setTargetBpmInput(String(Math.max(20, Math.min(400, Math.round(currentBpm * 0.5)))));
    setUpdateBpm(true);
    setScaleStructure(true);
    setSnapMode('exact');
  }, [isOpen, currentBpm]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const parsedFactor = useMemo(() => {
    const val = parseFloat(factorInput);
    if (!Number.isFinite(val) || val <= 0) return 1;
    return Math.max(0.05, Math.min(16, val));
  }, [factorInput]);

  const parsedTargetBpm = useMemo(() => {
    const val = parseFloat(targetBpmInput);
    if (!Number.isFinite(val)) return currentBpm;
    return Math.max(20, Math.min(400, Math.round(val)));
  }, [targetBpmInput, currentBpm]);

  const activeSnapStep = useMemo(() => {
    if (snapMode === 'exact') return null;
    if (snapMode === 'grid') return currentSnapStep;
    const v = parseFloat(snapMode);
    return Number.isFinite(v) && v > 0 ? v : null;
  }, [snapMode, currentSnapStep]);

  const previewStats = useMemo(() => {
    const roundVal = (raw: number, minVal: number) => {
      const snapped = activeSnapStep ? Math.round(raw / activeSnapStep) * activeSnapStep : raw;
      return Math.max(minVal, Number(snapped.toFixed(7)));
    };

    const sampleNote =
      notes.find((n) => n.startBeat > 0) ??
      notes[0] ?? {
        startBeat: 4,
        duration: 1,
      };

    const beforeStart = sampleNote.startBeat;
    const beforeDur = sampleNote.duration;
    const afterStart = roundVal(beforeStart * parsedFactor, 0);
    const afterDur = roundVal(beforeDur * parsedFactor, 0.0078125);

    let maxEnd = 0;
    for (const n of notes) {
      const end = roundVal(n.startBeat * parsedFactor, 0) + roundVal(n.duration * parsedFactor, 0.0078125);
      if (end > maxEnd) maxEnd = end;
    }
    const notesNeededBars = Math.max(1, Math.ceil(maxEnd / Math.max(1, beatsPerBar)));
    const projectedBars = scaleStructure
      ? Math.max(1, Math.round(bars * parsedFactor), notesNeededBars)
      : Math.max(bars, notesNeededBars);

    return {
      beforeStart,
      beforeDur,
      afterStart,
      afterDur,
      projectedBars,
    };
  }, [activeSnapStep, bars, beatsPerBar, notes, parsedFactor, scaleStructure]);

  if (!isOpen) return null;

  const handleFactorChange = (raw: string) => {
    setFactorInput(raw);
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      const clampedFactor = Math.max(0.05, Math.min(16, parsed));
      const linkedBpm = Math.max(20, Math.min(400, Math.round(currentBpm * clampedFactor)));
      setTargetBpmInput(String(linkedBpm));
    }
  };

  const handleTargetBpmChange = (raw: string) => {
    setTargetBpmInput(raw);
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0 && currentBpm > 0) {
      const clampedBpm = Math.max(20, Math.min(400, parsed));
      const ratio = Math.max(0.05, Math.min(16, clampedBpm / currentBpm));
      setFactorInput(String(Number(ratio.toFixed(4))));
    }
  };

  const handlePresetClick = (factor: number) => {
    setFactorInput(String(factor));
    const linkedBpm = Math.max(20, Math.min(400, Math.round(currentBpm * factor)));
    setTargetBpmInput(String(linkedBpm));
  };

  const isValidFactor = Number.isFinite(parseFloat(factorInput)) && parseFloat(factorInput) > 0;
  const isNoOp = Math.abs(parsedFactor - 1) < 0.0001 && (!updateBpm || parsedTargetBpm === currentBpm);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidFactor) return;
    onApplyScale(parsedFactor, {
      newBpm: updateBpm ? parsedTargetBpm : undefined,
      scaleStructure,
      snapStep: activeSnapStep,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-[#131722] border border-white/[0.12] rounded-2xl shadow-2xl overflow-hidden text-slate-100"
      >
        <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between bg-[#0F131D]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 flex items-center justify-center">
              <SvgTimeScale className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Scale Project Notes &amp; BPM</h2>
              <p className="text-[11px] text-slate-400">
                Proportionally shrink or stretch every note&apos;s position &amp; length
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Scale Project modal"
            className="w-8 h-8 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <SvgClose className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Quick Ratio Presets */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-slate-400 block">
              Quick Scale Presets
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {RATIO_PRESETS.map((preset) => {
                const isActive = Math.abs(parsedFactor - preset.factor) < 0.001;
                return (
                  <button
                    key={preset.factor}
                    type="button"
                    onClick={() => handlePresetClick(preset.factor)}
                    className={`py-1.5 px-1 rounded-lg border text-center transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                        : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:bg-[#1A202E] hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-semibold font-mono-tabular">{preset.label}</div>
                    <div className="text-[10px] text-slate-400">{preset.sublabel}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Synchronized Ratio & Target BPM Inputs */}
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-300 block">
                Scale Ratio (×)
              </span>
              <input
                type="number"
                min={0.05}
                max={16}
                step="any"
                value={factorInput}
                onChange={(e) => handleFactorChange(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-sm font-mono-tabular text-amber-300 focus:outline-none focus:border-amber-500"
              />
              <span className="text-[10px] text-slate-500 block">
                &lt; 1 shrinks notes · &gt; 1 stretches
              </span>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-slate-300 block">
                Target BPM (from {currentBpm})
              </span>
              <input
                type="number"
                min={20}
                max={400}
                step={1}
                value={targetBpmInput}
                onChange={(e) => handleTargetBpmChange(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-sm font-mono-tabular text-sky-300 focus:outline-none focus:border-sky-500"
              />
              <span className="text-[10px] text-slate-500 block">
                Keeps real-time playback speed
              </span>
            </label>
          </div>

          {/* Snap Precision */}
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-slate-300 block">
              Timing Precision
            </span>
            <select
              value={snapMode}
              onChange={(e) => setSnapMode(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-200 focus:outline-none focus:border-amber-500"
            >
              {SNAP_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              <option value="grid">
                Snap to current timeline grid ({formatBeat(currentSnapStep)} beat)
              </option>
            </select>
          </label>

          {/* Options Checkboxes */}
          <div className="space-y-2 bg-[#0B0E14] rounded-xl p-3 border border-white/[0.07]">
            <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-200">
              <input
                type="checkbox"
                checked={updateBpm}
                onChange={(e) => setUpdateBpm(e.target.checked)}
                className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
              />
              <span>
                Update project BPM to <strong className="text-sky-300 font-mono-tabular">{parsedTargetBpm} BPM</strong>
              </span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-200">
              <input
                type="checkbox"
                checked={scaleStructure}
                onChange={(e) => setScaleStructure(e.target.checked)}
                className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
              />
              <span>Scale bars, sections, fades &amp; A–B markers proportionally</span>
            </label>
          </div>

          {/* Live Preview Summary */}
          <div className="rounded-xl bg-[#0B0E14] border border-white/[0.07] p-3 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between text-slate-400">
              <span>Scope</span>
              <span className="font-mono-tabular text-slate-200">
                {notes.length} note{notes.length === 1 ? '' : 's'} across {layerCount} layer{layerCount === 1 ? '' : 's'}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>Tempo &amp; Ratio</span>
              <span className="font-mono-tabular text-amber-300">
                {updateBpm ? `${currentBpm} → ${parsedTargetBpm} BPM` : `${currentBpm} BPM (unchanged)`} · {formatBeat(parsedFactor)}×
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>Example Note</span>
              <span className="font-mono-tabular text-slate-200">
                B{formatBeat(previewStats.beforeStart)} ({formatBeat(previewStats.beforeDur)}b) → B{formatBeat(previewStats.afterStart)} ({formatBeat(previewStats.afterDur)}b)
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>Total Bars</span>
              <span className="font-mono-tabular text-slate-200">
                {bars} → {previewStats.projectedBars} bars
              </span>
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-white/[0.08] bg-[#0F131D] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] text-xs font-medium text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!isValidFactor || isNoOp}
            className="h-9 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
          >
            Apply Scale
          </button>
        </div>
      </form>
    </div>
  );
};
