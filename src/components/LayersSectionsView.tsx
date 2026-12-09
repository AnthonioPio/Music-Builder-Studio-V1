import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getProjectViewMemory, setProjectViewMemory } from '../utils/viewMemory';
import {
  INSTRUMENT_CATEGORIES,
  INSTRUMENTS,
  LAYER_COLORS,
  SECTION_COLORS,
  darkenHexColor,
  isBeatInHiddenSection,
  normalizeHexColor,
} from '../constants/audioCatalog';
import type {
  Layer,
  NoteItem,
  Section,
} from '../types/music';
import {
  SvgArrowDown,
  SvgArrowUp,
  SvgCheck,
  SvgChevronDown,
  SvgClear,
  SvgCopy,
  SvgEye,
  SvgEyeOff,
  SvgLayersView,
  SvgLock,
  SvgPlus,
  SvgSelectAll,
  SvgTimelineView,
  SvgUnlock,
} from './Icons';

interface LayersSectionsViewProps {
  projectId: string;
  bars: number;
  beatsPerBar: number;
  notes: NoteItem[];
  layers: Layer[];
  activeLayerId: string;
  onSelectActiveLayer: (id: string) => void;
  onAddLayer: () => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onMoveLayer: (id: string, direction: 'up' | 'down') => void;
  onCopyLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  sections: Section[];
  onAddSection: (barFrom?: number, barTo?: number) => void;
  onUpdateSection: (id: string, patch: Partial<Section>) => void;
  onMoveSection: (id: string, direction: 'up' | 'down') => void;
  onCopySection: (id: string, targetBar: number) => void;
  onDeleteSection: (id: string) => void;
  onJumpToBar: (bar: number) => void;
  selectedNoteIds: Set<string>;
  onSelectNoteIds: (nextIds: Set<string>) => void;
  onOpenTimeline: () => void;
}

const MUTED_LAYER_COLOR = '#4B5563';

export const LayersSectionsView: React.FC<LayersSectionsViewProps> = ({
  projectId,
  bars,
  beatsPerBar,
  notes,
  layers,
  activeLayerId,
  onSelectActiveLayer,
  onAddLayer,
  onUpdateLayer,
  onMoveLayer,
  onCopyLayer,
  onDeleteLayer,
  sections,
  onAddSection,
  onUpdateSection,
  onMoveSection,
  onCopySection,
  onDeleteSection,
  onJumpToBar,
  selectedNoteIds,
  onSelectNoteIds,
  onOpenTimeline,
}) => {
  const savedMemory = useMemo(() => getProjectViewMemory(projectId).layers, [projectId]);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const scrollTopRef = useRef<number>(savedMemory?.scrollTop ?? 0);
  const restoredScrollRef = useRef<boolean>(false);

  const [mobilePanel, setMobilePanel] = useState<'layers' | 'sections'>(
    () => savedMemory?.mobilePanel ?? 'layers',
  );
  const [assignBarInput, setAssignBarInput] = useState<number>(
    () => savedMemory?.assignBarInput ?? 1,
  );
  const [assignSectionId, setAssignSectionId] = useState<string>(
    () => savedMemory?.assignSectionId ?? '',
  );
  const [copyTargetBars, setCopyTargetBars] = useState<Record<string, number>>({});
  const [selectionStatus, setSelectionStatus] = useState<string | null>(null);
  const [collapsedLayerIds, setCollapsedLayerIds] = useState<Record<string, boolean>>({});
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<Record<string, boolean>>({});

  const toggleLayerCollapsed = useCallback((id: string) => {
    setCollapsedLayerIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  }, []);

  const toggleSectionCollapsed = useCallback((id: string) => {
    setCollapsedSectionIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  }, []);

  const persistLayersMemory = useCallback(
    (scrollTopVal: number) => {
      setProjectViewMemory(projectId, 'layers', {
        scrollTop: scrollTopVal,
        mobilePanel,
        assignBarInput,
        assignSectionId,
      });
    },
    [assignBarInput, assignSectionId, mobilePanel, projectId],
  );

  useLayoutEffect(() => {
    const el = scrollWrapRef.current;
    if (el && savedMemory && savedMemory.scrollTop > 0) {
      el.scrollTop = savedMemory.scrollTop;
    }
    restoredScrollRef.current = true;
  }, [savedMemory]);

  useEffect(() => {
    persistLayersMemory(scrollTopRef.current);
  }, [persistLayersMemory]);

  useEffect(() => {
    return () => {
      persistLayersMemory(scrollTopRef.current);
    };
  }, [persistLayersMemory]);

  const maxBar = Math.max(1, Math.ceil(bars));
  const layerMap = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);

  // Precompute unhidden notes per layer
  const unhiddenNotesByLayer = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const layer of layers) {
      map.set(layer.id, []);
    }
    for (const note of notes) {
      const layer = layerMap.get(note.layerId);
      if (!layer || layer.hidden) continue;
      if (isBeatInHiddenSection(note.startBeat, sections, beatsPerBar)) continue;
      const arr = map.get(layer.id);
      if (arr) arr.push(note.id);
    }
    return map;
  }, [beatsPerBar, layerMap, layers, notes, sections]);

  // Total notes per layer (including hidden) for context
  const totalNotesByLayer = useMemo(() => {
    const map = new Map<string, number>();
    for (const note of notes) {
      map.set(note.layerId, (map.get(note.layerId) ?? 0) + 1);
    }
    return map;
  }, [notes]);

  // Precompute unhidden notes per section
  const unhiddenNotesBySection = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const sec of sections) {
      if (sec.hidden) {
        map.set(sec.id, []);
        continue;
      }
      const startBeat = (sec.barFrom - 1) * beatsPerBar;
      const endBeat = sec.barTo * beatsPerBar;
      const ids: string[] = [];
      for (const note of notes) {
        if (note.startBeat < startBeat - 0.0001 || note.startBeat >= endBeat - 0.0001) {
          continue;
        }
        const layer = layerMap.get(note.layerId);
        if (!layer || layer.hidden) continue;
        if (isBeatInHiddenSection(note.startBeat, sections, beatsPerBar)) continue;
        ids.push(note.id);
      }
      map.set(sec.id, ids);
    }
    return map;
  }, [beatsPerBar, layerMap, notes, sections]);

  const handleSelectLayerUnhiddenNotes = (layer: Layer, additive: boolean) => {
    const ids = unhiddenNotesByLayer.get(layer.id) ?? [];
    const next = additive ? new Set(selectedNoteIds) : new Set<string>();
    for (const id of ids) next.add(id);
    onSelectNoteIds(next);
    setSelectionStatus(
      ids.length > 0
        ? `Selected ${ids.length} unhidden note${ids.length === 1 ? '' : 's'} in "${layer.name}".`
        : `"${layer.name}" has no unhidden notes to select.`,
    );
  };

  const handleSelectSectionUnhiddenNotes = (sec: Section, additive: boolean) => {
    const ids = unhiddenNotesBySection.get(sec.id) ?? [];
    const next = additive ? new Set(selectedNoteIds) : new Set<string>();
    for (const id of ids) next.add(id);
    onSelectNoteIds(next);
    setSelectionStatus(
      ids.length > 0
        ? `Selected ${ids.length} unhidden note${ids.length === 1 ? '' : 's'} in "${sec.name}".`
        : `"${sec.name}" has no unhidden notes to select.`,
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0B0E14] overflow-hidden">
      {/* Top Bar */}
      <div className="shrink-0 bg-[#131722] border-b border-white/[0.08] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <SvgLayersView className="w-4 h-4 text-amber-400 shrink-0" />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap">
            Layers &amp; Sections
          </h2>
          <span className="text-xs text-slate-400 font-mono-tabular whitespace-nowrap">
            {layers.length} {layers.length === 1 ? 'Layer' : 'Layers'} · {sections.length}{' '}
            {sections.length === 1 ? 'Section' : 'Sections'}
          </span>
        </div>

        {/* Mobile switcher between Layers and Sections */}
        <div className="flex lg:hidden items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/[0.07]">
          <button
            type="button"
            onClick={() => setMobilePanel('layers')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              mobilePanel === 'layers'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Layers ({layers.length})
          </button>
          <button
            type="button"
            onClick={() => setMobilePanel('sections')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              mobilePanel === 'sections'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Sections ({sections.length})
          </button>
        </div>

        {/* Active Timeline Selection Controls */}
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {selectionStatus && (
            <span className="hidden xl:inline-flex items-center gap-1.5 text-xs text-emerald-300">
              <SvgCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{selectionStatus}</span>
            </span>
          )}

          <div className="flex items-center gap-1.5 px-2.5 h-9 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular">
            <SvgSelectAll className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-slate-300">
              <strong className="text-amber-300 font-semibold">{selectedNoteIds.size}</strong>{' '}
              selected
            </span>
          </div>

          {selectedNoteIds.size > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  onSelectNoteIds(new Set());
                  setSelectionStatus(null);
                }}
                className="h-9 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={onOpenTimeline}
                className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <SvgTimelineView className="w-3.5 h-3.5" />
                <span>View in Timeline</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Split Grid: Layers + Sections */}
      <div
        ref={scrollWrapRef}
        onScroll={(e) => {
          if (!restoredScrollRef.current) return;
          const top = e.currentTarget.scrollTop;
          scrollTopRef.current = top;
          persistLayersMemory(top);
        }}
        className="flex-1 min-h-0 overflow-y-auto studio-scroll p-3 sm:p-5"
      >
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* LEFT COLUMN: LAYERS */}
          <section
            aria-label="Layers Manager"
            className={`${
              mobilePanel === 'layers' ? 'block' : 'hidden lg:block'
            } space-y-3`}
          >
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/[0.08]">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Layers</h3>
                <p className="text-xs text-slate-400">
                  Create, lock, hide, recolor, and select unhidden layer notes.
                </p>
              </div>
              <button
                type="button"
                onClick={onAddLayer}
                className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <SvgPlus className="w-3.5 h-3.5" />
                <span>Add Layer</span>
              </button>
            </div>

            <div className="space-y-3">
              {layers.map((layer, layerIdx) => {
                const isActive = layer.id === activeLayerId;
                const isLocked = Boolean(layer.locked);
                const isHidden = Boolean(layer.hidden);
                const isMuted = Boolean(layer.muted);
                const isLayerCollapsed = collapsedLayerIds[layer.id] ?? true;
                const normalizedHex = normalizeHexColor(layer.color);
                const displayColor = isMuted
                  ? isLocked
                    ? darkenHexColor(MUTED_LAYER_COLOR, 0.25)
                    : MUTED_LAYER_COLOR
                  : isLocked
                    ? darkenHexColor(layer.color, 0.38)
                    : layer.color;

                const unhiddenCount = unhiddenNotesByLayer.get(layer.id)?.length ?? 0;
                const totalCount = totalNotesByLayer.get(layer.id) ?? 0;

                return (
                  <div
                    key={layer.id}
                    className={`rounded-xl p-3.5 border transition-colors ${
                      isHidden
                        ? 'bg-[#10131C] border-white/[0.05] opacity-75'
                        : isActive
                          ? 'bg-[#171D2B] border-amber-500/50'
                          : 'bg-[#131722] border-white/[0.08]'
                    } ${isLocked ? 'border-amber-500/35' : ''}`}
                  >
                    {/* Header Row: Reorder + Active Radio + Name + Lock + Hide + Collapse */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2">
                      {layers.length > 1 && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={layerIdx === 0}
                            onClick={() => onMoveLayer(layer.id, 'up')}
                            title="Move layer up"
                            aria-label={`Move ${layer.name} up`}
                            className="w-7 h-9 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                          >
                            <SvgArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={layerIdx === layers.length - 1}
                            onClick={() => onMoveLayer(layer.id, 'down')}
                            title="Move layer down"
                            aria-label={`Move ${layer.name} down`}
                            className="w-7 h-9 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                          >
                            <SvgArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectActiveLayer(layer.id)}
                        title={isActive ? 'Active drawing layer' : 'Set as active layer'}
                        aria-label={`Set ${layer.name} as active layer`}
                        className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer transition-transform hover:scale-105"
                        style={{
                          borderColor: displayColor,
                          backgroundColor: isActive ? displayColor : 'transparent',
                        }}
                      >
                        {isActive && (
                          <span className="w-2 h-2 rounded-full bg-slate-950" />
                        )}
                      </button>

                      <input
                        type="text"
                        disabled={isLocked}
                        value={layer.name}
                        onChange={(e) => onUpdateLayer(layer.id, { name: e.target.value })}
                        aria-label="Layer name"
                        className={`flex-1 min-w-[96px] h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-medium focus:outline-none focus:border-amber-500 disabled:opacity-60 ${
                          isHidden ? 'text-slate-400 line-through' : 'text-slate-100'
                        }`}
                      />

                      <span className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap shrink-0">
                        {totalCount}n
                      </span>

                      <button
                        type="button"
                        onClick={() => onUpdateLayer(layer.id, { locked: !isLocked })}
                        title={isLocked ? 'Unlock layer' : 'Lock layer'}
                        aria-pressed={isLocked}
                        aria-label={isLocked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          isLocked
                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                            : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                        }`}
                      >
                        {isLocked ? (
                          <SvgLock className="w-4 h-4" />
                        ) : (
                          <SvgUnlock className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onUpdateLayer(layer.id, { hidden: !isHidden })}
                        title={isHidden ? 'Unhide layer' : 'Hide layer'}
                        aria-pressed={isHidden}
                        aria-label={isHidden ? `Unhide ${layer.name}` : `Hide ${layer.name}`}
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors ${
                          isHidden
                            ? 'bg-slate-700/80 border-slate-500/50 text-slate-200'
                            : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                        }`}
                      >
                        {isHidden ? (
                          <SvgEyeOff className="w-4 h-4" />
                        ) : (
                          <SvgEye className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleLayerCollapsed(layer.id)}
                        aria-expanded={!isLayerCollapsed}
                        aria-label={
                          isLayerCollapsed
                            ? `Expand ${layer.name} details`
                            : `Collapse ${layer.name} details`
                        }
                        title={isLayerCollapsed ? 'Expand layer' : 'Collapse layer'}
                        className="w-9 h-9 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      >
                        <SvgChevronDown
                          className={`w-4 h-4 transition-transform ${
                            isLayerCollapsed ? '-rotate-90' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {!isLayerCollapsed && (
                      <div className="mt-3 space-y-3">
                        {/* Color Swatches & Custom Picker */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400 shrink-0">
                            Color{isActive ? ' · Active' : ''}
                            {isHidden ? ' · Hidden' : ''}
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap justify-end">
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
                                onChange={(e) => onUpdateLayer(layer.id, { color: e.target.value })}
                                aria-label={`Custom color for ${layer.name}`}
                                className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                              />
                            </label>
                          </div>
                        </div>

                        {/* Instrument Selector (Tone FX handled in Tone Mixer View) */}
                        <div>
                          <select
                            disabled={isLocked}
                            value={layer.instrumentId}
                            onChange={(e) =>
                              onUpdateLayer(layer.id, {
                                instrumentId: e.target.value as Layer['instrumentId'],
                              })
                            }
                            aria-label={`Instrument for ${layer.name}`}
                            className="w-full h-8 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-[11px] text-slate-200 focus:outline-none disabled:opacity-45"
                          >
                            {INSTRUMENT_CATEGORIES.map((category) => (
                              <optgroup key={category} label={category}>
                                {INSTRUMENTS.filter((inst) => inst.category === category).map((inst) => (
                                  <option key={inst.id} value={inst.id}>
                                    {inst.name}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </div>

                        {/* Bottom Row: Select Unhidden Notes + Duplicate + Delete */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                          <button
                            type="button"
                            disabled={unhiddenCount === 0}
                            onClick={(e) => handleSelectLayerUnhiddenNotes(layer, e.shiftKey)}
                            title={
                              isHidden
                                ? 'Unhide this layer to select its notes'
                                : 'Select all unhidden notes in this layer (Shift+Click to add)'
                            }
                            className="h-8 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
                          >
                            <SvgSelectAll className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {isHidden
                                ? 'Layer Hidden'
                                : `Select Unhidden (${unhiddenCount})`}
                            </span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onCopyLayer(layer.id)}
                              title="Duplicate layer and all its notes"
                              className="h-8 px-2.5 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 hover:text-white flex items-center gap-1.5 text-[11px] font-medium cursor-pointer"
                            >
                              <SvgCopy className="w-3.5 h-3.5" />
                              <span>Duplicate</span>
                            </button>

                            {layers.length > 1 && (
                              <button
                                type="button"
                                disabled={isLocked}
                                onClick={() => onDeleteLayer(layer.id)}
                                title={isLocked ? 'Unlock layer to delete' : 'Delete layer'}
                                className="h-8 px-2.5 rounded-lg bg-[#0B0E14] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-slate-400 hover:text-rose-300 flex items-center gap-1.5 text-[11px] font-medium disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                              >
                                <SvgClear className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* RIGHT COLUMN: SECTIONS */}
          <section
            aria-label="Sections Manager"
            className={`${
              mobilePanel === 'sections' ? 'block' : 'hidden lg:block'
            } space-y-3`}
          >
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/[0.08]">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Sections</h3>
                <p className="text-xs text-slate-400">
                  Organize bar ranges, lock, hide, recolor, and select unhidden section notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onAddSection()}
                className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <SvgPlus className="w-3.5 h-3.5" />
                <span>Add Section</span>
              </button>
            </div>

            {/* Quick Assign Bar to Section */}
            {sections.length > 0 && (
              <div className="bg-[#131722] rounded-xl p-3 border border-white/[0.08] space-y-2">
                <span className="text-[11px] font-medium text-slate-400 block">
                  Assign Bar to Section
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={maxBar}
                    value={assignBarInput}
                    onChange={(e) =>
                      setAssignBarInput(Math.max(1, parseInt(e.target.value, 10) || 1))
                    }
                    aria-label="Bar number to assign"
                    className="w-16 h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-slate-100"
                  />
                  <select
                    value={assignSectionId || sections[0]?.id || ''}
                    onChange={(e) => setAssignSectionId(e.target.value)}
                    aria-label="Target section for bar assignment"
                    className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-100"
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
                    className="h-8 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/30 text-sky-300 text-xs font-medium cursor-pointer shrink-0"
                  >
                    Assign
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {sections.length === 0 ? (
                <div className="bg-[#131722] rounded-xl p-6 border border-white/[0.08] text-center space-y-2">
                  <p className="text-xs text-slate-400">
                    No sections yet. Create a section to group bars, control visibility, and select notes by phrase.
                  </p>
                  <button
                    type="button"
                    onClick={() => onAddSection()}
                    className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SvgPlus className="w-3.5 h-3.5" />
                    <span>Add First Section</span>
                  </button>
                </div>
              ) : (
                sections.map((sec, secIdx) => {
                  const defaultCopyDest = Math.min(maxBar, sec.barTo + 1);
                  const destBar = copyTargetBars[sec.id] ?? defaultCopyDest;
                  const isEnabled = sec.enabled !== false;
                  const isSkipped = Boolean(sec.skip);
                  const isHidden = Boolean(sec.hidden);
                  const isLocked = Boolean(sec.locked);
                  const isSectionCollapsed = collapsedSectionIds[sec.id] ?? true;
                  const normalizedSecColor = normalizeHexColor(sec.color, '#38BDF8');
                  const unhiddenCount = unhiddenNotesBySection.get(sec.id)?.length ?? 0;

                  return (
                    <div
                      key={sec.id}
                      className={`rounded-xl p-3.5 border transition-opacity ${
                        isHidden
                          ? 'bg-[#10131C] border-white/[0.05] opacity-75'
                          : isLocked
                            ? 'bg-[#131722] border-amber-500/35'
                            : isSkipped
                              ? 'bg-[#131722] border-rose-500/35'
                              : isEnabled
                                ? 'bg-[#131722] border-white/[0.08]'
                                : 'bg-[#131722] border-white/[0.06] opacity-80'
                      }`}
                    >
                      {/* Top Row: Reorder + Color Indicator + Name + Lock + Hide + Go + Collapse */}
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                        {sections.length > 1 && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={secIdx === 0}
                              onClick={() => onMoveSection(sec.id, 'up')}
                              title="Move section up"
                              aria-label={`Move ${sec.name} up`}
                              className="w-7 h-9 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            >
                              <SvgArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={secIdx === sections.length - 1}
                              onClick={() => onMoveSection(sec.id, 'down')}
                              title="Move section down"
                              aria-label={`Move ${sec.name} down`}
                              className="w-7 h-9 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            >
                              <SvgArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <span
                          className={`w-3.5 h-3.5 rounded-sm shrink-0 transition-opacity ${
                            isEnabled && !isSkipped && !isHidden ? 'opacity-100' : 'opacity-35'
                          }`}
                          style={{ backgroundColor: normalizedSecColor }}
                        />
                        <input
                          type="text"
                          disabled={isLocked}
                          value={sec.name}
                          onChange={(e) => onUpdateSection(sec.id, { name: e.target.value })}
                          aria-label="Section name"
                          className={`flex-1 min-w-[96px] h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-medium disabled:opacity-60 ${
                            isHidden || !isEnabled || isSkipped
                              ? 'text-slate-400 line-through'
                              : 'text-slate-100'
                          }`}
                        />

                        <button
                          type="button"
                          onClick={() => onUpdateSection(sec.id, { locked: !isLocked })}
                          title={isLocked ? 'Unlock section' : 'Lock section'}
                          aria-pressed={isLocked}
                          aria-label={isLocked ? `Unlock ${sec.name}` : `Lock ${sec.name}`}
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                            isLocked
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                              : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                          }`}
                        >
                          {isLocked ? (
                            <SvgLock className="w-4 h-4" />
                          ) : (
                            <SvgUnlock className="w-4 h-4" />
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => onUpdateSection(sec.id, { hidden: !isHidden })}
                          title={isHidden ? 'Unhide section notes' : 'Hide section notes'}
                          aria-pressed={isHidden}
                          aria-label={isHidden ? `Unhide ${sec.name}` : `Hide ${sec.name}`}
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors ${
                            isHidden
                              ? 'bg-slate-700/80 border-slate-500/50 text-slate-200'
                              : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                          }`}
                        >
                          {isHidden ? (
                            <SvgEyeOff className="w-4 h-4" />
                          ) : (
                            <SvgEye className="w-4 h-4" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onJumpToBar(sec.barFrom);
                            onOpenTimeline();
                          }}
                          title="Jump timeline ruler to this section"
                          className="h-9 px-2.5 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-amber-300 cursor-pointer shrink-0"
                        >
                          Go
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleSectionCollapsed(sec.id)}
                          aria-expanded={!isSectionCollapsed}
                          aria-label={
                            isSectionCollapsed
                              ? `Expand ${sec.name} details`
                              : `Collapse ${sec.name} details`
                          }
                          title={isSectionCollapsed ? 'Expand section' : 'Collapse section'}
                          className="w-9 h-9 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                        >
                          <SvgChevronDown
                            className={`w-4 h-4 transition-transform ${
                              isSectionCollapsed ? '-rotate-90' : ''
                            }`}
                          />
                        </button>
                      </div>

                      {!isSectionCollapsed && (
                        <div className="mt-3 space-y-3">
                      {/* Audio / Skip Controls + Bar Range */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <label className="space-y-1">
                          <span className="text-[11px] text-slate-400 block">Bar From</span>
                          <input
                            type="number"
                            disabled={isLocked}
                            min={1}
                            max={maxBar}
                            value={sec.barFrom}
                            onChange={(e) => {
                              const v = Math.max(1, parseInt(e.target.value, 10) || 1);
                              onUpdateSection(sec.id, {
                                barFrom: v,
                                barTo: Math.max(v, sec.barTo),
                              });
                            }}
                            className="w-full h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-slate-100 disabled:opacity-45"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-[11px] text-slate-400 block">Bar To</span>
                          <input
                            type="number"
                            disabled={isLocked}
                            min={sec.barFrom}
                            max={maxBar}
                            value={sec.barTo}
                            onChange={(e) => {
                              const v = Math.max(
                                sec.barFrom,
                                parseInt(e.target.value, 10) || sec.barFrom,
                              );
                              onUpdateSection(sec.id, { barTo: v });
                            }}
                            className="w-full h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-slate-100 disabled:opacity-45"
                          />
                        </label>

                        <div className="flex items-end">
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onUpdateSection(sec.id, { enabled: !isEnabled })}
                            aria-pressed={isEnabled}
                            className={`w-full h-8 px-2 rounded-lg border text-[11px] font-semibold disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors ${
                              isEnabled
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                                : 'bg-[#0B0E14] border-white/[0.08] text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {isEnabled ? 'Audio: On' : 'Audio: Muted'}
                          </button>
                        </div>

                        <div className="flex items-end">
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onUpdateSection(sec.id, { skip: !isSkipped })}
                            aria-pressed={isSkipped}
                            className={`w-full h-8 px-2 rounded-lg border text-[11px] font-semibold disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors ${
                              isSkipped
                                ? 'bg-rose-500/20 border-rose-500/45 text-rose-300 hover:bg-rose-500/30'
                                : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white hover:border-white/20'
                            }`}
                          >
                            {isSkipped ? 'Skipped' : 'Skip on Play'}
                          </button>
                        </div>
                      </div>

                      {/* Section Color Swatches & Custom Picker */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400 shrink-0">
                          Color{isHidden ? ' · Hidden' : ''}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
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
                              onChange={(e) => onUpdateSection(sec.id, { color: e.target.value })}
                              aria-label={`Custom color for ${sec.name}`}
                              className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Bottom Row: Select Unhidden Notes + Copy to Bar + Delete */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
                        <button
                          type="button"
                          disabled={unhiddenCount === 0}
                          onClick={(e) => handleSelectSectionUnhiddenNotes(sec, e.shiftKey)}
                          title={
                            isHidden
                              ? 'Unhide this section to select its notes'
                              : 'Select all unhidden notes in this section (Shift+Click to add)'
                          }
                          className="h-8 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
                        >
                          <SvgSelectAll className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isHidden
                              ? 'Section Hidden'
                              : `Select Unhidden (${unhiddenCount})`}
                          </span>
                        </button>

                        <div className="flex flex-wrap items-center gap-1.5">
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
                            aria-label={`Copy ${sec.name} destination bar`}
                            className="w-14 h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => onCopySection(sec.id, destBar)}
                            className="h-8 px-2.5 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-[11px] font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            <SvgCopy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </button>

                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onDeleteSection(sec.id)}
                            title={isLocked ? 'Unlock section to delete' : 'Delete section'}
                            aria-label={isLocked ? `Unlock ${sec.name} to delete` : `Delete ${sec.name}`}
                            className="h-8 px-2.5 rounded-lg bg-[#0B0E14] hover:bg-rose-500/20 border border-white/[0.08] hover:border-rose-500/40 text-slate-400 hover:text-rose-300 flex items-center gap-1.5 text-[11px] font-medium disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                          >
                            <SvgClear className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
