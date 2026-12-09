import React, { useMemo } from 'react';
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
  TimelineTool,
} from '../types/music';
import {
  CHORD_CATEGORY_ORDER,
  CHORD_KEY_ROOTS,
  SCALE_DEFINITIONS,
  getChordsForKeyAndScale,
  getScaleNoteNames,
  resolveChordMidis,
} from '../utils/chords';
import {
  SvgChord,
  SvgClear,
  SvgClose,
  SvgLock,
} from './Icons';

interface TimelineInspectorProps {
  isOpen: boolean;
  onClose: () => void;
  activeTool: TimelineTool;
  selectedNotes: NoteItem[];
  onUpdateSelectedNotes: (
    patch: Partial<NoteItem>,
    options?: { recordHistory?: boolean; coalesceKey?: string },
  ) => void;
  onTransposeOctave: (octaveDelta: -1 | 1) => void;
  onMoveSelectedByBar: (barDelta: -1 | 1) => void;
  onDeleteSelectedNotes: () => void;
  layers: Layer[];
  sections: Section[];
  bars: number;
  beatsPerBar: number;
  chordKeyRoot: number;
  onChangeChordKeyRoot: (root: number) => void;
  chordScaleId: string;
  onChangeChordScaleId: (scaleId: string) => void;
  selectedChordId: string | null;
  onSelectChordId: (chordId: string | null) => void;
  chordInversion: number;
  onChangeChordInversion: (inv: number) => void;
  onAuditionChord?: (midis: number[]) => void;
}

const SCALE_GROUPS: Array<'Diatonic' | 'Minor & Modes' | 'Pentatonic & Blues'> = [
  'Diatonic',
  'Minor & Modes',
  'Pentatonic & Blues',
];

const INVERSION_LABELS = ['Root', '1st', '2nd', '3rd'];

export const TimelineInspector: React.FC<TimelineInspectorProps> = ({
  isOpen,
  onClose,
  activeTool,
  selectedNotes,
  onUpdateSelectedNotes,
  onTransposeOctave,
  onMoveSelectedByBar,
  onDeleteSelectedNotes,
  layers,
  sections,
  bars,
  beatsPerBar,
  chordKeyRoot,
  onChangeChordKeyRoot,
  chordScaleId,
  onChangeChordScaleId,
  selectedChordId,
  onSelectChordId,
  chordInversion,
  onChangeChordInversion,
  onAuditionChord,
}) => {
  const chordOptions = useMemo(
    () => getChordsForKeyAndScale(chordKeyRoot, chordScaleId),
    [chordKeyRoot, chordScaleId],
  );

  const scaleNotes = useMemo(
    () => getScaleNoteNames(chordKeyRoot, chordScaleId),
    [chordKeyRoot, chordScaleId],
  );

  const selectedChord = useMemo(
    () => chordOptions.find((c) => c.id === selectedChordId) ?? null,
    [chordOptions, selectedChordId],
  );

  const chordsByCategory = useMemo(() => {
    const grouped = new Map<string, typeof chordOptions>();
    for (const cat of CHORD_CATEGORY_ORDER) {
      const items = chordOptions.filter((c) => c.category === cat);
      if (items.length > 0) {
        grouped.set(cat, items);
      }
    }
    return grouped;
  }, [chordOptions]);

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
            {activeTool === 'chord' ? 'Chord & Note Inspector' : 'Note Inspector'}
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
          {/* Write Chord Options Section (shown whenever Write Chord mode is active) */}
          {activeTool === 'chord' && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-200 tracking-wide flex items-center gap-1.5">
                  <SvgChord className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Chord Options</span>
                </h3>
                {selectedChord ? (
                  <button
                    type="button"
                    onClick={() => onSelectChordId(null)}
                    className="text-[11px] font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Clear ({selectedChord.name})
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">None selected</span>
                )}
              </div>

              <div className="space-y-3 bg-[#0B0E14] rounded-xl p-3 border border-white/[0.07]">
                {/* Key & Scale Type selectors */}
                <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Key</span>
                    <select
                      aria-label="Chord Key"
                      value={chordKeyRoot}
                      onChange={(e) => onChangeChordKeyRoot(parseInt(e.target.value, 10))}
                      className="w-full h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-slate-100 focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                      {CHORD_KEY_ROOTS.map((k) => (
                        <option key={k.pitchClass} value={k.pitchClass}>
                          {k.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">Scale Type</span>
                    <select
                      aria-label="Chord Scale Type"
                      value={chordScaleId}
                      onChange={(e) => onChangeChordScaleId(e.target.value)}
                      className="w-full h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-slate-100 focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                      {SCALE_GROUPS.map((group) => (
                        <optgroup key={group} label={group}>
                          {SCALE_DEFINITIONS.filter((s) => s.group === group).map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Scale notes metadata line */}
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="truncate font-mono-tabular">
                    {scaleNotes.join(' · ')}
                  </span>
                </div>

                {/* Voicing Inversion segmented control */}
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Inversion</span>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#131722] border border-white/[0.06]">
                    {INVERSION_LABELS.map((label, idx) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => onChangeChordInversion(idx)}
                        className={`h-7 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          chordInversion === idx
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Status guidance */}
                <div className="text-[11px] text-slate-400 leading-snug pt-0.5">
                  {selectedChord ? (
                    <span>
                      Hover the note graph to preview{' '}
                      <strong className="text-amber-300 font-semibold">
                        {selectedChord.name}
                      </strong>{' '}
                      ({selectedChord.noteNames.join(' · ')}), click to write.
                    </span>
                  ) : (
                    <span>
                      Select a chord below to preview it on the grid and click to write.
                    </span>
                  )}
                </div>

                {/* Chords categorized by chord family for the active Key & Scale Type */}
                <div className="space-y-3 pt-1 border-t border-white/[0.07]">
                  {Array.from(chordsByCategory.entries()).map(([category, items]) => (
                    <div key={category} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-semibold text-slate-300">{category}</span>
                        <span className="font-mono-tabular">{items.length}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {items.map((chord) => {
                          const isSelected = chord.id === selectedChordId;
                          return (
                            <button
                              key={chord.id}
                              type="button"
                              aria-pressed={isSelected}
                              title={`${chord.name} (${chord.qualityLabel}) — ${chord.noteNames.join(', ')}`}
                              onClick={() => {
                                if (isSelected) {
                                  onSelectChordId(null);
                                } else {
                                  onSelectChordId(chord.id);
                                  onAuditionChord?.(
                                    resolveChordMidis(chord, 60, chordInversion),
                                  );
                                }
                              }}
                              className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                                  : 'bg-[#1A202E] border-white/[0.07] text-slate-200 hover:bg-[#232B3E] hover:border-white/[0.18]'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-1">
                                <span className="text-xs font-semibold truncate">
                                  {chord.name}
                                </span>
                                <span
                                  className={`text-[10px] font-mono-tabular shrink-0 ${
                                    isSelected ? 'text-amber-300' : 'text-slate-400'
                                  }`}
                                >
                                  {chord.roman}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono-tabular text-slate-400 truncate mt-0.5">
                                {chord.noteNames.join(' · ')}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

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

                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Move by Bar</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={allSelectedLocked}
                      onClick={() => onMoveSelectedByBar(-1)}
                      title="Move 1 Bar Earlier (Shift+ArrowLeft)"
                      className="h-9 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-mono-tabular font-medium text-slate-100 flex items-center justify-between transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    >
                      <span>-1 Bar</span>
                      <span className="text-[10px] text-slate-400">-{beatsPerBar} bt</span>
                    </button>
                    <button
                      type="button"
                      disabled={allSelectedLocked}
                      onClick={() => onMoveSelectedByBar(1)}
                      title="Move 1 Bar Later (Shift+ArrowRight)"
                      className="h-9 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-mono-tabular font-medium text-slate-100 flex items-center justify-between transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                    >
                      <span>+1 Bar</span>
                      <span className="text-[10px] text-slate-400">+{beatsPerBar} bt</span>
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
