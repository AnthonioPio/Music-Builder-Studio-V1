import React, { useState } from 'react';
import {
  EFFECTS,
  INSTRUMENTS,
  LAYER_COLORS,
  MAX_MIDI,
  MIN_MIDI,
  SECTION_COLORS,
  darkenHexColor,
  isNoteLocked,
  midiToNoteName,
  normalizeHexColor,
} from '../constants/audioCatalog';
import type {
  BarFade,
  CustomToneEffect,
  IsolationRange,
  Layer,
  NoteItem,
  Section,
} from '../types/music';
import {
  SvgClear,
  SvgClose,
  SvgCopy,
  SvgEye,
  SvgEyeOff,
  SvgIsolation,
  SvgLock,
  SvgMute,
  SvgPlus,
  SvgUnlock,
  SvgVolume,
} from './Icons';

export type InspectorTab = 'note' | 'layers' | 'sections';

const MUTED_LAYER_COLOR = '#4B5563';

interface TimelineInspectorProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  selectedNotes: NoteItem[];
  onUpdateSelectedNotes: (
    patch: Partial<NoteItem>,
    options?: { recordHistory?: boolean; coalesceKey?: string },
  ) => void;
  onDeleteSelectedNotes: () => void;
  layers: Layer[];
  customEffects?: CustomToneEffect[];
  activeLayerId: string;
  onSelectActiveLayer: (id: string) => void;
  onAddLayer: () => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onCopyLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onOpenLayerEffects: (layerId: string) => void;
  masterVolume: number;
  onChangeMasterVolume: (vol: number) => void;
  sections: Section[];
  bars: number;
  beatsPerBar: number;
  onAddSection: (barFrom?: number, barTo?: number) => void;
  onUpdateSection: (id: string, patch: Partial<Section>) => void;
  onCopySection: (id: string, targetBar: number) => void;
  onDeleteSection: (id: string) => void;
  onJumpToBar: (bar: number) => void;
  barFades: BarFade[];
  onUpdateBarFade: (bar: number, patch: Partial<BarFade>) => void;
  isolation: IsolationRange;
  onUpdateIsolation: (patch: Partial<IsolationRange>) => void;
  rulerBeat: number;
}

export const TimelineInspector: React.FC<TimelineInspectorProps> = ({
  isOpen,
  onClose,
  activeTab,
  onChangeTab,
  selectedNotes,
  onUpdateSelectedNotes,
  onDeleteSelectedNotes,
  layers,
  customEffects = [],
  activeLayerId,
  onSelectActiveLayer,
  onAddLayer,
  onUpdateLayer,
  onCopyLayer,
  onDeleteLayer,
  onOpenLayerEffects,
  masterVolume,
  onChangeMasterVolume,
  sections,
  bars,
  beatsPerBar,
  onAddSection,
  onUpdateSection,
  onCopySection,
  onDeleteSection,
  onJumpToBar,
  barFades,
  onUpdateBarFade,
  isolation,
  onUpdateIsolation,
  rulerBeat,
}) => {
  const [fadeBarInput, setFadeBarInput] = useState<number>(1);
  const [assignBarInput, setAssignBarInput] = useState<number>(1);
  const [assignSectionId, setAssignSectionId] = useState<string>('');
  const [copyTargetBars, setCopyTargetBars] = useState<Record<string, number>>({});

  if (!isOpen) return null;

  const primaryNote = selectedNotes[0] ?? null;
  const layerMap = new Map(layers.map((l) => [l.id, l]));
  const lockedSelectedCount = selectedNotes.filter((n) =>
    isNoteLocked(n, layerMap, sections, beatsPerBar),
  ).length;
  const allSelectedLocked =
    selectedNotes.length > 0 && lockedSelectedCount === selectedNotes.length;

  const maxFadeBar = Math.max(1, Math.ceil(bars));
  const safeFadeBar = Math.max(1, Math.min(maxFadeBar, fadeBarInput));
  const currentBarFade: BarFade = barFades.find((b) => b.bar === safeFadeBar) ?? {
    bar: safeFadeBar,
    fadeIn: false,
    fadeInBeats: 1,
    fadeOut: false,
    fadeOutBeats: 1,
  };

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-30 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Timeline Inspector"
        className="fixed right-0 top-[97px] bottom-0 w-[88vw] max-w-[340px] lg:static lg:w-[320px] xl:w-[340px] shrink-0 bg-[#131722] border-l border-white/[0.08] flex flex-col z-40 shadow-2xl lg:shadow-none"
      >
        {/* Header & Tabs */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-1 bg-[#0B0E14] p-1 rounded-lg border border-white/[0.06]">
            {(['note', 'layers', 'sections'] as InspectorTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => onChangeTab(tab)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === tab
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab === 'layers' ? 'Layers & Mix' : tab === 'sections' ? 'Sections & Fade' : 'Note & A-B'}
              </button>
            ))}
          </div>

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
          {activeTab === 'note' && (
            <>
              {/* Note Properties Section */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-200 tracking-wide">
                    Note Properties
                  </h2>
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
                              {l.name}{l.locked ? ' (Locked)' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400 block">Start Beat</span>
                        <input
                          type="number"
                          disabled={allSelectedLocked}
                          min={0}
                          max={bars * beatsPerBar}
                          step={0.03125}
                          value={Number(primaryNote.startBeat.toFixed(5))}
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
                          min={0.03125}
                          max={64}
                          step={0.03125}
                          value={Number(primaryNote.duration.toFixed(5))}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isNaN(v) && v >= 0.03125) {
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

              {/* Point A to Point B Isolation */}
              <section className="space-y-3 pt-3 border-t border-white/[0.08]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <SvgIsolation className="w-4 h-4 text-sky-400" />
                    <h2 className="text-xs font-semibold text-slate-200">
                      Point A – B Isolation
                    </h2>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isolation.enabled}
                      onChange={(e) => onUpdateIsolation({ enabled: e.target.checked })}
                      className="w-4 h-4 accent-sky-400 rounded cursor-pointer"
                    />
                    <span className="text-xs text-slate-300">Active</span>
                  </label>
                </div>

                <div className="bg-[#0B0E14] rounded-xl p-3 border border-white/[0.07] space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="text-[11px] text-sky-300 block">Point A (Beat)</label>
                      <input
                        type="number"
                        min={0}
                        max={bars * beatsPerBar}
                        step={0.03125}
                        value={Number(isolation.pointABeat.toFixed(5))}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v) && v >= 0) {
                            onUpdateIsolation({ pointABeat: v });
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateIsolation({ pointABeat: Number(rulerBeat.toFixed(5)) })}
                        className="w-full h-8 rounded-md bg-[#1A202E] hover:bg-[#232B3E] text-[11px] text-sky-300 border border-white/[0.06] cursor-pointer"
                      >
                        Set A to Ruler
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] text-sky-300 block">Point B (Beat)</label>
                      <input
                        type="number"
                        min={0.03125}
                        max={bars * beatsPerBar}
                        step={0.03125}
                        value={Number(isolation.pointBBeat.toFixed(5))}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v) && v > 0) {
                            onUpdateIsolation({ pointBBeat: v });
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateIsolation({ pointBBeat: Number(rulerBeat.toFixed(5)) })}
                        className="w-full h-8 rounded-md bg-[#1A202E] hover:bg-[#232B3E] text-[11px] text-sky-300 border border-white/[0.06] cursor-pointer"
                      >
                        Set B to Ruler
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === 'layers' && (
            <>
              {/* Master Volume Mixer */}
              <section className="space-y-2.5 bg-[#0B0E14] rounded-xl p-3 border border-white/[0.07]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">Master Volume</span>
                  <span className="text-xs font-mono-tabular text-amber-300">
                    {Math.round(masterVolume * 100)}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={1.2}
                    step={0.01}
                    value={masterVolume}
                    onChange={(e) => onChangeMasterVolume(parseFloat(e.target.value))}
                    aria-label="Master Volume"
                    className="studio-slider flex-1"
                  />
                  <input
                    type="number"
                    min={0}
                    max={120}
                    step={1}
                    value={Math.round(masterVolume * 100)}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (!Number.isNaN(v)) onChangeMasterVolume(Math.max(0, Math.min(120, v)) / 100);
                    }}
                    className="w-14 h-8 px-1.5 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-right text-slate-100"
                  />
                </div>
              </section>

              {/* Note Layers & Volume Mixer */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-200">Note Layers</h2>
                  <button
                    type="button"
                    onClick={onAddLayer}
                    className="h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <SvgPlus className="w-3.5 h-3.5" />
                    <span>Add Layer</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {layers.map((layer) => {
                    const isActive = layer.id === activeLayerId;
                    const isLocked = Boolean(layer.locked);
                    const isMuted = Boolean(layer.muted);
                    const displayColor = isMuted
                      ? isLocked
                        ? darkenHexColor(MUTED_LAYER_COLOR, 0.25)
                        : MUTED_LAYER_COLOR
                      : isLocked
                        ? darkenHexColor(layer.color, 0.38)
                        : layer.color;
                    const normalizedHex = normalizeHexColor(layer.color);
                    const effName =
                      layer.effectId === 'custom' && layer.customEffectId
                        ? customEffects.find((c) => c.id === layer.customEffectId)?.name ??
                          'Custom FX'
                        : EFFECTS.find((e) => e.id === layer.effectId)?.name ?? 'No Effect';

                    return (
                      <div
                        key={layer.id}
                        className={`rounded-xl p-3 border transition-colors space-y-2.5 ${
                          isMuted
                            ? isActive
                              ? 'bg-[#1D212B] border-amber-500/45'
                              : 'bg-[#151820] border-slate-600/45'
                            : isActive
                              ? 'bg-[#1A202E] border-amber-500/50'
                              : 'bg-[#0B0E14] border-white/[0.07]'
                        } ${isLocked ? 'border-amber-500/30' : ''}`}
                      >
                        {/* Top Row: Active Selector + Name + Mute / Hide / Lock */}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectActiveLayer(layer.id)}
                            title="Set as active layer for new notes"
                            className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer"
                            style={{
                              borderColor: displayColor,
                              backgroundColor: isActive ? displayColor : 'transparent',
                            }}
                            aria-label={`Select ${layer.name} as active layer`}
                          />

                          <input
                            type="text"
                            disabled={isLocked}
                            value={layer.name}
                            onChange={(e) => onUpdateLayer(layer.id, { name: e.target.value })}
                            aria-label="Layer name"
                            className={`flex-1 min-w-0 h-8 px-2 rounded-md bg-[#131722] border border-white/[0.07] text-xs font-medium focus:outline-none focus:border-amber-500 disabled:opacity-60 ${
                              isMuted ? 'text-slate-400' : 'text-slate-100'
                            }`}
                          />

                          <button
                            type="button"
                            onClick={() => onUpdateLayer(layer.id, { locked: !isLocked })}
                            title={isLocked ? 'Unlock layer' : 'Lock layer'}
                            aria-pressed={isLocked}
                            aria-label={isLocked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                            className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                              isLocked
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'bg-[#131722] text-slate-300 hover:text-white'
                            }`}
                          >
                            {isLocked ? (
                              <SvgLock className="w-3.5 h-3.5" />
                            ) : (
                              <SvgUnlock className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onUpdateLayer(layer.id, { muted: !layer.muted })}
                            title={layer.muted ? 'Unmute layer' : 'Mute layer'}
                            className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${
                              layer.muted
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-[#131722] text-slate-300 hover:text-white'
                            }`}
                          >
                            {layer.muted ? <SvgMute className="w-4 h-4" /> : <SvgVolume className="w-4 h-4" />}
                          </button>

                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onUpdateLayer(layer.id, { hidden: !layer.hidden })}
                            title={layer.hidden ? 'Show layer' : 'Hide layer'}
                            className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${
                              layer.hidden
                                ? 'bg-slate-700 text-slate-400'
                                : 'bg-[#131722] text-slate-300 hover:text-white'
                            }`}
                          >
                            {layer.hidden ? <SvgEyeOff className="w-4 h-4" /> : <SvgEye className="w-4 h-4" />}
                          </button>
                        </div>

                        {/* Layer Color Swatches & Custom Color Picker */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400 shrink-0">
                            Color{isMuted ? ' (Muted)' : ''}
                          </span>
                          <div
                            className={`flex items-center gap-1 flex-wrap justify-end transition-opacity ${
                              isMuted ? 'opacity-45' : ''
                            }`}
                          >
                            {LAYER_COLORS.map((hex) => {
                              const activeHex = normalizedHex.toLowerCase() === hex.toLowerCase();
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => onUpdateLayer(layer.id, { color: hex })}
                                  title={`Set color ${hex}`}
                                  aria-label={`Set ${layer.name} color ${hex}`}
                                  className={`w-4 h-4 rounded-full border transition-transform disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${
                                    activeHex
                                      ? 'border-white scale-110'
                                      : 'border-white/20 hover:scale-110'
                                  }`}
                                  style={{ backgroundColor: hex }}
                                />
                              );
                            })}
                            <label
                              title="Pick custom layer color"
                              className={`relative w-6 h-5 rounded border border-white/20 overflow-hidden cursor-pointer shrink-0 ${
                                isLocked ? 'opacity-40 pointer-events-none' : ''
                              }`}
                              style={{ backgroundColor: normalizedHex }}
                            >
                              <input
                                type="color"
                                disabled={isLocked}
                                value={normalizedHex}
                                onChange={(e) =>
                                  onUpdateLayer(layer.id, { color: e.target.value })
                                }
                                aria-label={`Custom color for ${layer.name}`}
                                className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                              />
                            </label>
                          </div>
                        </div>

                        {/* Instrument & Tone Effect */}
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            disabled={isLocked}
                            value={layer.instrumentId}
                            onChange={(e) =>
                              onUpdateLayer(layer.id, {
                                instrumentId: e.target.value as Layer['instrumentId'],
                              })
                            }
                            aria-label="Layer instrument"
                            className="h-8 px-2 rounded-md bg-[#131722] border border-white/[0.07] text-[11px] text-slate-200 focus:outline-none disabled:opacity-45"
                          >
                            {INSTRUMENTS.map((inst) => (
                              <option key={inst.id} value={inst.id}>
                                {inst.name}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onOpenLayerEffects(layer.id)}
                            className="h-8 px-2 rounded-md bg-[#131722] hover:bg-[#232B3E] border border-white/[0.07] text-[11px] text-sky-300 truncate text-left disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
                            title="Configure Layer Tone Effect"
                          >
                            FX: {effName}
                          </button>
                        </div>

                        {/* Layer Volume Fader + Copy/Delete */}
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            disabled={isLocked}
                            min={0}
                            max={1.2}
                            step={0.01}
                            value={layer.volume}
                            onChange={(e) =>
                              onUpdateLayer(layer.id, { volume: parseFloat(e.target.value) })
                            }
                            aria-label={`${layer.name} volume`}
                            className="studio-slider flex-1 disabled:opacity-45"
                          />
                          <span className="w-10 text-right text-[11px] font-mono-tabular text-slate-300">
                            {Math.round(layer.volume * 100)}%
                          </span>

                          <button
                            type="button"
                            onClick={() => onCopyLayer(layer.id)}
                            title="Duplicate layer and all its notes"
                            className="w-8 h-8 rounded-md bg-[#131722] hover:bg-[#232B3E] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                          >
                            <SvgCopy className="w-3.5 h-3.5" />
                          </button>

                          {layers.length > 1 && (
                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => onDeleteLayer(layer.id)}
                              title={isLocked ? 'Unlock layer to delete' : 'Delete layer'}
                              className="w-8 h-8 rounded-md bg-[#131722] hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                            >
                              <SvgClear className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {activeTab === 'sections' && (
            <>
              {/* Note Sections */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-200">Note Sections</h2>
                  <button
                    type="button"
                    onClick={() => onAddSection()}
                    className="h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <SvgPlus className="w-3.5 h-3.5" />
                    <span>Add Section</span>
                  </button>
                </div>

                {/* Quick Assign Bar to Section */}
                {sections.length > 0 && (
                  <div className="bg-[#0B0E14] rounded-xl p-2.5 border border-white/[0.07] space-y-2">
                    <span className="text-[11px] text-slate-400 block">
                      Assign Bar to Section
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={maxFadeBar}
                        value={assignBarInput}
                        onChange={(e) => setAssignBarInput(Math.max(1, parseInt(e.target.value, 10) || 1))}
                        aria-label="Bar number to assign"
                        className="w-14 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100"
                      />
                      <select
                        value={assignSectionId || sections[0]?.id || ''}
                        onChange={(e) => setAssignSectionId(e.target.value)}
                        className="flex-1 min-w-0 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100"
                      >
                        {sections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} (B{s.barFrom}–{s.barTo})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = assignSectionId || sections[0]?.id;
                          const sec = sections.find((s) => s.id === targetId);
                          if (!sec || sec.locked) return;
                          onUpdateSection(sec.id, {
                            barFrom: Math.min(sec.barFrom, assignBarInput),
                            barTo: Math.max(sec.barTo, assignBarInput),
                          });
                        }}
                        className="h-8 px-2.5 rounded-md bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-xs font-medium cursor-pointer shrink-0"
                      >
                        Assign
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  {sections.length === 0 ? (
                    <div className="bg-[#0B0E14] rounded-xl p-4 border border-white/[0.06] text-xs text-slate-400">
                      No sections yet. Add a section to group bars and copy entire musical phrases.
                    </div>
                  ) : (
                    sections.map((sec) => {
                      const defaultCopyDest = Math.min(maxFadeBar, sec.barTo + 1);
                      const destBar = copyTargetBars[sec.id] ?? defaultCopyDest;
                      const isEnabled = sec.enabled !== false;
                      const isSkipped = Boolean(sec.skip);
                      const isLocked = Boolean(sec.locked);
                      const sectionVolume = typeof sec.volume === 'number' ? sec.volume : 1;
                      const normalizedSecColor = normalizeHexColor(sec.color, '#38BDF8');

                      return (
                        <div
                          key={sec.id}
                          className={`bg-[#0B0E14] rounded-xl p-3 border space-y-2.5 transition-opacity ${
                            isLocked
                              ? 'border-amber-500/35'
                              : isSkipped
                                ? 'border-rose-500/35 opacity-80'
                                : isEnabled
                                  ? 'border-white/[0.07]'
                                  : 'border-white/[0.04] opacity-70'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-3 h-3 rounded-sm shrink-0 transition-opacity ${
                                isEnabled && !isSkipped ? 'opacity-100' : 'opacity-35'
                              }`}
                              style={{ backgroundColor: normalizedSecColor }}
                            />
                            <input
                              type="text"
                              disabled={isLocked}
                              value={sec.name}
                              onChange={(e) => onUpdateSection(sec.id, { name: e.target.value })}
                              aria-label="Section name"
                              className={`flex-1 min-w-0 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-medium disabled:opacity-60 ${
                                isEnabled && !isSkipped ? 'text-slate-100' : 'text-slate-400 line-through'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => onUpdateSection(sec.id, { locked: !isLocked })}
                              title={isLocked ? 'Unlock section' : 'Lock section'}
                              aria-pressed={isLocked}
                              aria-label={isLocked ? `Unlock ${sec.name}` : `Lock ${sec.name}`}
                              className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                isLocked
                                  ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300'
                                  : 'bg-[#1A202E] text-slate-300 hover:text-white'
                              }`}
                            >
                              {isLocked ? (
                                <SvgLock className="w-3.5 h-3.5" />
                              ) : (
                                <SvgUnlock className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onJumpToBar(sec.barFrom)}
                              className="h-8 px-2 rounded-md bg-[#1A202E] hover:bg-[#232B3E] text-[11px] text-amber-300 cursor-pointer shrink-0"
                            >
                              Go
                            </button>
                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => onDeleteSection(sec.id)}
                              className="w-8 h-8 rounded-md bg-[#1A202E] hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center disabled:opacity-35 disabled:pointer-events-none cursor-pointer shrink-0"
                              title={isLocked ? 'Unlock section to delete' : 'Delete section'}
                            >
                              <SvgClear className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => onUpdateSection(sec.id, { enabled: !isEnabled })}
                              aria-pressed={isEnabled}
                              title={isEnabled ? 'Mute notes in this section' : 'Enable notes in this section'}
                              className={`h-8 px-2.5 rounded-md border text-[11px] font-semibold disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors ${
                                isEnabled
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                                  : 'bg-[#1A202E] border-white/[0.08] text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {isEnabled ? 'Audio: On' : 'Audio: Muted'}
                            </button>
                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => onUpdateSection(sec.id, { skip: !isSkipped })}
                              aria-pressed={isSkipped}
                              title={
                                isSkipped
                                  ? 'Include this section in playback and WAV render'
                                  : 'Skip this section completely during playback and WAV render'
                              }
                              className={`h-8 px-2.5 rounded-md border text-[11px] font-semibold disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors ${
                                isSkipped
                                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-300 hover:bg-rose-500/30'
                                  : 'bg-[#1A202E] border-white/[0.08] text-slate-300 hover:text-white hover:border-white/20'
                              }`}
                            >
                              {isSkipped ? 'Skipped' : 'Skip on Play'}
                            </button>
                          </div>

                          {/* Section Color Swatches & Custom Color Picker */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-400 shrink-0">Color</span>
                            <div className="flex items-center gap-1 flex-wrap justify-end">
                              {SECTION_COLORS.map((hex) => {
                                const activeHex =
                                  normalizedSecColor.toLowerCase() === hex.toLowerCase();
                                return (
                                  <button
                                    key={hex}
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => onUpdateSection(sec.id, { color: hex })}
                                    title={`Set section color ${hex}`}
                                    aria-label={`Set ${sec.name} color ${hex}`}
                                    className={`w-4 h-4 rounded-full border transition-transform disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${
                                      activeHex
                                        ? 'border-white scale-110'
                                        : 'border-white/20 hover:scale-110'
                                    }`}
                                    style={{ backgroundColor: hex }}
                                  />
                                );
                              })}
                              <label
                                title="Pick custom section color"
                                className={`relative w-6 h-5 rounded border border-white/20 overflow-hidden cursor-pointer shrink-0 ${
                                  isLocked ? 'opacity-40 pointer-events-none' : ''
                                }`}
                                style={{ backgroundColor: normalizedSecColor }}
                              >
                                <input
                                  type="color"
                                  disabled={isLocked}
                                  value={normalizedSecColor}
                                  onChange={(e) =>
                                    onUpdateSection(sec.id, { color: e.target.value })
                                  }
                                  aria-label={`Custom color for ${sec.name}`}
                                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                                />
                              </label>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400 block">Bar From</span>
                              <input
                                type="number"
                                disabled={isLocked}
                                min={1}
                                max={maxFadeBar}
                                value={sec.barFrom}
                                onChange={(e) => {
                                  const v = Math.max(1, parseInt(e.target.value, 10) || 1);
                                  onUpdateSection(sec.id, {
                                    barFrom: v,
                                    barTo: Math.max(v, sec.barTo),
                                  });
                                }}
                                className="w-full h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100 disabled:opacity-45"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400 block">Bar To</span>
                              <input
                                type="number"
                                disabled={isLocked}
                                min={sec.barFrom}
                                max={maxFadeBar}
                                value={sec.barTo}
                                onChange={(e) => {
                                  const v = Math.max(sec.barFrom, parseInt(e.target.value, 10) || sec.barFrom);
                                  onUpdateSection(sec.id, { barTo: v });
                                }}
                                className="w-full h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100 disabled:opacity-45"
                              />
                            </label>
                          </div>

                          <div className="space-y-1 pt-1 border-t border-white/[0.06]">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-400">Section Volume</span>
                              <span className="font-mono-tabular text-amber-300">
                                {Math.round(sectionVolume * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              disabled={isLocked}
                              min={0}
                              max={1.5}
                              step={0.01}
                              value={sectionVolume}
                              aria-label={`${sec.name} volume`}
                              onChange={(e) =>
                                onUpdateSection(sec.id, { volume: parseFloat(e.target.value) })
                              }
                              className="w-full accent-amber-500 cursor-pointer disabled:opacity-45"
                            />
                          </div>

                          <div className="flex items-center gap-2 pt-1 border-t border-white/[0.06]">
                            <span className="text-[11px] text-slate-400 whitespace-nowrap">
                              Copy to Bar
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={256}
                              value={destBar}
                              onChange={(e) =>
                                setCopyTargetBars((prev) => ({
                                  ...prev,
                                  [sec.id]: Math.max(1, parseInt(e.target.value, 10) || 1),
                                }))
                              }
                              className="w-14 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => onCopySection(sec.id, destBar)}
                              className="flex-1 h-8 px-2.5 rounded-md bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <SvgCopy className="w-3.5 h-3.5" />
                              <span>Copy Section</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              {/* Bar Volume Fade In / Fade Out */}
              <section className="space-y-3 pt-3 border-t border-white/[0.08]">
                <h2 className="text-xs font-semibold text-slate-200">
                  Bar Volume Fade In / Out
                </h2>

                <div className="bg-[#0B0E14] rounded-xl p-3 border border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-300">Configure Bar</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setFadeBarInput((b) => Math.max(1, b - 1))}
                        className="w-8 h-8 rounded-md bg-[#1A202E] text-slate-300 hover:text-white cursor-pointer"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={maxFadeBar}
                        value={safeFadeBar}
                        onChange={(e) =>
                          setFadeBarInput(Math.max(1, Math.min(maxFadeBar, parseInt(e.target.value, 10) || 1)))
                        }
                        className="w-14 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-center text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setFadeBarInput((b) => Math.min(maxFadeBar, b + 1))}
                        className="w-8 h-8 rounded-md bg-[#1A202E] text-slate-300 hover:text-white cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Fade In */}
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-xs text-slate-200 font-medium">Fade In</span>
                      <input
                        type="checkbox"
                        checked={currentBarFade.fadeIn}
                        onChange={(e) =>
                          onUpdateBarFade(safeFadeBar, { fadeIn: e.target.checked })
                        }
                        className="w-4 h-4 accent-amber-500 cursor-pointer"
                      />
                    </label>
                    {currentBarFade.fadeIn && (
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={0.25}
                          max={beatsPerBar}
                          step={0.25}
                          value={currentBarFade.fadeInBeats}
                          onChange={(e) =>
                            onUpdateBarFade(safeFadeBar, { fadeInBeats: parseFloat(e.target.value) })
                          }
                          className="studio-slider flex-1"
                        />
                        <span className="w-16 text-right text-[11px] font-mono-tabular text-amber-300">
                          {currentBarFade.fadeInBeats} beats
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Fade Out */}
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-xs text-slate-200 font-medium">Fade Out</span>
                      <input
                        type="checkbox"
                        checked={currentBarFade.fadeOut}
                        onChange={(e) =>
                          onUpdateBarFade(safeFadeBar, { fadeOut: e.target.checked })
                        }
                        className="w-4 h-4 accent-amber-500 cursor-pointer"
                      />
                    </label>
                    {currentBarFade.fadeOut && (
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={0.25}
                          max={beatsPerBar}
                          step={0.25}
                          value={currentBarFade.fadeOutBeats}
                          onChange={(e) =>
                            onUpdateBarFade(safeFadeBar, { fadeOutBeats: parseFloat(e.target.value) })
                          }
                          className="studio-slider flex-1"
                        />
                        <span className="w-16 text-right text-[11px] font-mono-tabular text-amber-300">
                          {currentBarFade.fadeOutBeats} beats
                        </span>
                      </div>
                    )}
                  </div>

                  {barFades.some((b) => b.fadeIn || b.fadeOut) && (
                    <div className="pt-2 border-t border-white/[0.06] space-y-1">
                      <span className="text-[11px] text-slate-400 block">Active Bar Fades</span>
                      <div className="flex flex-wrap gap-1.5">
                        {barFades
                          .filter((b) => b.fadeIn || b.fadeOut)
                          .sort((a, b) => a.bar - b.bar)
                          .map((b) => (
                            <button
                              key={b.bar}
                              type="button"
                              onClick={() => setFadeBarInput(b.bar)}
                              className="px-2 py-1 rounded bg-[#1A202E] hover:bg-[#232B3E] text-[11px] font-mono-tabular text-slate-200 border border-white/[0.08] cursor-pointer"
                            >
                              B{b.bar} {b.fadeIn ? 'In' : ''}
                              {b.fadeIn && b.fadeOut ? '/' : ''}
                              {b.fadeOut ? 'Out' : ''}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </aside>
    </>
  );
};
