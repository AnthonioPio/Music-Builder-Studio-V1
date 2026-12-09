import React from 'react';
import {
  MAX_MIDI,
  MIN_MIDI,
  isNoteLocked,
  midiToNoteName,
} from '../constants/audioCatalog';
import type {
  Layer,
  NoteItem,
  Section,
} from '../types/music';
import {
  SvgClear,
  SvgClose,
  SvgLock,
} from './Icons';

interface TimelineInspectorProps {
  isOpen: boolean;
  onClose: () => void;
  selectedNotes: NoteItem[];
  onUpdateSelectedNotes: (
    patch: Partial<NoteItem>,
    options?: { recordHistory?: boolean; coalesceKey?: string },
  ) => void;
  onTransposeOctave: (octaveDelta: -1 | 1) => void;
  onDeleteSelectedNotes: () => void;
  layers: Layer[];
  sections: Section[];
  bars: number;
  beatsPerBar: number;
}

export const TimelineInspector: React.FC<TimelineInspectorProps> = ({
  isOpen,
  onClose,
  selectedNotes,
  onUpdateSelectedNotes,
  onTransposeOctave,
  onDeleteSelectedNotes,
  layers,
  sections,
  bars,
  beatsPerBar,
}) => {
  if (!isOpen) return null;

  const primaryNote = selectedNotes[0] ?? null;
  const layerMap = new Map(layers.map((l) => [l.id, l]));
  const lockedSelectedCount = selectedNotes.filter((n) =>
    isNoteLocked(n, layerMap, sections, beatsPerBar),
  ).length;
  const allSelectedLocked =
    selectedNotes.length > 0 && lockedSelectedCount === selectedNotes.length;

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-[1px] z-30 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Timeline Inspector"
        className="absolute inset-y-0 right-0 w-[88vw] max-w-[340px] lg:static lg:w-[320px] xl:w-[340px] shrink-0 bg-[#131722] border-l border-white/[0.08] flex flex-col z-40 shadow-2xl lg:shadow-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.08] shrink-0">
          <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
            Note Inspector
          </h2>

          <button
            type="button"
            onClick={onClose}
            aria-label="Collapse Inspector"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            <SvgClose className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-5">
          {/* Note Properties Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200 tracking-wide">
                Note Properties
              </h3>
              {selectedNotes.length > 0 && (
                <span className="text-xs font-mono-tabular text-amber-400">
                  {selectedNotes.length} selected
                </span>
              )}
            </div>

            {primaryNote ? (
              <div className="space-y-3 bg-[#0B0E14] rounded-xl p-3 border border-white/[0.07]">
                {lockedSelectedCount > 0 && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300">
                    <SvgLock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {allSelectedLocked
                        ? 'Selected note(s) are locked and read-only.'
                        : `${lockedSelectedCount} selected note(s) are locked and will be skipped.`}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Pitch (MIDI)</span>
                    <select
                      disabled={allSelectedLocked}
                      value={primaryNote.midi}
                      onChange={(e) =>
                        onUpdateSelectedNotes({ midi: parseInt(e.target.value, 10) })
                      }
                      className="w-full h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-45"
                    >
                      {Array.from({ length: MAX_MIDI - MIN_MIDI + 1 }, (_, i) => MAX_MIDI - i).map(
                        (m) => (
                          <option key={m} value={m}>
                            {midiToNoteName(m)} ({m})
                          </option>
                        ),
                      )}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Layer</span>
                    <select
                      disabled={allSelectedLocked}
                      value={primaryNote.layerId}
                      onChange={(e) => onUpdateSelectedNotes({ layerId: e.target.value })}
                      className="w-full h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-45"
                    >
                      {layers.map((l) => (
                        <option key={l.id} value={l.id} disabled={Boolean(l.locked)}>
                          {l.name}
                          {l.locked ? ' (Locked)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Octave Transpose</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={allSelectedLocked}
                      onClick={() => onTransposeOctave(-1)}
                      title="Octave Down (Shift+ArrowDown)"
                      className="h-9 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-mono-tabular font-medium text-slate-100 flex items-center justify-between transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    >
                      <span>-1 Oct</span>
                      <span className="text-[10px] text-slate-400">-12 st</span>
                    </button>
                    <button
                      type="button"
                      disabled={allSelectedLocked}
                      onClick={() => onTransposeOctave(1)}
                      title="Octave Up (Shift+ArrowUp)"
                      className="h-9 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-mono-tabular font-medium text-slate-100 flex items-center justify-between transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    >
                      <span>+1 Oct</span>
                      <span className="text-[10px] text-slate-400">+12 st</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Start Beat</span>
                    <input
                      type="number"
                      disabled={allSelectedLocked}
                      min={0}
                      max={bars * beatsPerBar}
                      step={0.0078125}
                      value={Number(primaryNote.startBeat.toFixed(7))}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isNaN(v) && v >= 0) {
                          onUpdateSelectedNotes({ startBeat: v });
                        }
                      }}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-45"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Duration (Beats)</span>
                    <input
                      type="number"
                      disabled={allSelectedLocked}
                      min={0.0078125}
                      max={64}
                      step={0.0078125}
                      value={Number(primaryNote.duration.toFixed(7))}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isNaN(v) && v >= 0.0078125) {
                          onUpdateSelectedNotes({ duration: v });
                        }
                      }}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-45"
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Velocity</span>
                    <span className="font-mono-tabular text-amber-300">
                      {Math.round(primaryNote.velocity * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      disabled={allSelectedLocked}
                      min={0.05}
                      max={1}
                      step={0.01}
                      value={primaryNote.velocity}
                      onChange={(e) =>
                        onUpdateSelectedNotes(
                          { velocity: parseFloat(e.target.value) },
                          { coalesceKey: 'timeline-note-vel' },
                        )
                      }
                      className="studio-slider flex-1 disabled:opacity-45"
                    />
                    <input
                      type="number"
                      disabled={allSelectedLocked}
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={Number(primaryNote.velocity.toFixed(2))}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isNaN(v) && v >= 0.05 && v <= 1) {
                          onUpdateSelectedNotes({ velocity: v });
                        }
                      }}
                      className="w-16 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-right text-slate-100 disabled:opacity-45"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={allSelectedLocked}
                  onClick={onDeleteSelectedNotes}
                  className="w-full h-9 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  <SvgClear className="w-3.5 h-3.5" />
                  <span>Delete Selected Note{selectedNotes.length > 1 ? 's' : ''}</span>
                </button>
              </div>
            ) : (
              <div className="bg-[#0B0E14] rounded-xl p-4 border border-white/[0.06] text-xs text-slate-400 leading-relaxed">
                Tap or select a note on the timeline grid in Select or Move mode to inspect and edit its pitch, timing, velocity, and layer assignment.
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  );
};
