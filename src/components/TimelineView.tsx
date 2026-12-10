import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_MIDI,
  MIN_MIDI,
  TOTAL_ROWS,
  darkenHexColor,
  isBeatInDisabledSection,
  isBeatInLockedSection,
  isBeatInSkippedSection,
  isBlackKey,
  isNoteHidden,
  isNoteLocked,
  isNoteSelectable,
  midiToEnharmonicNoteName,
  midiToNoteName,
  normalizeHexColor,
} from '../constants/audioCatalog';
import type {
  IsolationRange,
  Layer,
  NoteItem,
  Section,
  SelectSubMode,
  SpeedPoint,
  TimelineTool,
} from '../types/music';
import { getChordsForKeyAndScale, resolveChordMidis } from '../utils/chords';
import { makeId } from '../utils/projectStorage';
import { getProjectViewMemory, setProjectViewMemory } from '../utils/viewMemory';
import {
  SvgChevronDown,
  SvgClose,
  SvgDeleteColumn,
  SvgEye,
  SvgEyeOff,
  SvgLock,
  SvgMute,
  SvgUnlock,
  SvgVolume,
} from './Icons';
import { TimelineFloatingToolbar } from './TimelineFloatingToolbar';
import { TimelineInspector } from './TimelineInspector';
import { TimelineTimeScaleModal } from './TimelineTimeScaleModal';
import {
  TimelineVolumePanel,
  type VolumeGraphTab,
  type VolumeGraphTool,
} from './TimelineVolumePanel';

interface TimelineViewProps {
  projectId: string;
  bars: number;
  bpm: number;
  beatsPerBar: number;
  notes: NoteItem[];
  onChangeNotes: (
    updater: (prev: NoteItem[]) => NoteItem[],
    options?: { recordHistory?: boolean; coalesceKey?: string },
  ) => void;
  onRecordHistory: (snapshotNotes: NoteItem[], coalesceKey?: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  layers: Layer[];
  activeLayerId: string;
  onSelectActiveLayer: (id: string) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  sections: Section[];
  onUpdateSection: (id: string, patch: Partial<Section>) => void;
  isolation: IsolationRange;
  onUpdateIsolation: (patch: Partial<IsolationRange>) => void;
  speedEnvelope?: SpeedPoint[];
  onChangeBpm: (bpm: number) => void;
  onChangeSpeedEnvelope: (next: SpeedPoint[]) => void;
  selectedIds: Set<string>;
  onChangeSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  onSetRulerBeat: (beat: number) => void;
  onAuditionNote: (midi: number, layerId?: string) => void;
  onTogglePlayStop: () => void;
  onTimeScaleProject: (
    factor: number,
    options: {
      newBpm?: number;
      scaleStructure: boolean;
      snapStep?: number | null;
    },
  ) => void;
  followPlayhead: boolean;
  onToggleFollowPlayhead: () => void;
  returnScrollNonce?: number;
}

const RULER_HEIGHT = 48;
const ROW_HEIGHT = 22;
const LABEL_WIDTH_DESKTOP = 96;
const LABEL_WIDTH_MOBILE = 76;
const MIN_BEAT_STEP = 0.0078125;
const MAX_BEAT_WIDTH = 6144;
const MUTED_LAYER_COLOR = '#4B5563';
const SNAP_STEPS: Array<{ value: number; label: string }> = [
  { value: 1, label: '1 Bt' },
  { value: 0.5, label: '1/2' },
  { value: 0.25, label: '1/4' },
  { value: 0.125, label: '1/8' },
  { value: 0.0625, label: '1/16' },
  { value: 0.03125, label: '1/32' },
  { value: 0.015625, label: '1/64' },
  { value: 0.0078125, label: '1/128' },
];

function getContrastTextColor(hex: string): string {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 145 ? '#0B0E14' : '#F8FAFC';
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  projectId,
  bars,
  bpm,
  beatsPerBar,
  notes,
  onChangeNotes,
  onRecordHistory,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  layers,
  activeLayerId,
  onSelectActiveLayer,
  onUpdateLayer,
  sections,
  onUpdateSection,
  isolation,
  onUpdateIsolation,
  speedEnvelope,
  onChangeBpm,
  onChangeSpeedEnvelope,
  selectedIds,
  onChangeSelectedIds: setSelectedIds,
  rulerBeat,
  playheadBeat,
  isPlaying,
  onSetRulerBeat,
  onAuditionNote,
  onTogglePlayStop,
  onTimeScaleProject,
  followPlayhead,
  onToggleFollowPlayhead,
  returnScrollNonce = 0,
}) => {
  const savedMemory = useMemo(() => getProjectViewMemory(projectId).timeline, [projectId]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const noteViewportRef = useRef<HTMLDivElement | null>(null);
  const rulerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const keysCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const layerMenuWrapRef = useRef<HTMLDivElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 900, height: 600 });
  const [noteViewportHeight, setNoteViewportHeight] = useState<number>(400);
  const [beatWidth, setBeatWidth] = useState<number>(() => savedMemory?.beatWidth ?? 48);
  const [scrollX, setScrollX] = useState<number>(() =>
    savedMemory ? savedMemory.scrollX : Math.max(0, rulerBeat * 48 - 120),
  );
  // Start centered around C4 (MIDI 60) when no saved position exists
  const [scrollY, setScrollY] = useState<number>(() =>
    savedMemory ? savedMemory.scrollY : Math.max(0, (MAX_MIDI - 72) * ROW_HEIGHT),
  );
  const [snapStep, setSnapStep] = useState<number>(() => savedMemory?.snapStep ?? 0.25);

  const [activeTool, setActiveTool] = useState<TimelineTool>(
    () => savedMemory?.activeTool ?? 'pan',
  );
  const [selectSubMode, setSelectSubMode] = useState<SelectSubMode>(
    () => savedMemory?.selectSubMode ?? 'replace',
  );
  const [columnSelectMode, setColumnSelectMode] = useState<boolean>(
    () => savedMemory?.columnSelectMode ?? false,
  );
  const [selectedColRange, setSelectedColRange] = useState<{
    startBeat: number;
    endBeat: number;
  } | null>(() => savedMemory?.selectedColRange ?? null);
  const [colMarquee, setColMarquee] = useState<{
    startBeat: number;
    endBeat: number;
  } | null>(null);
  const [clipboard, setClipboard] = useState<NoteItem[]>([]);

  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() =>
    savedMemory
      ? savedMemory.inspectorOpen
      : typeof window !== 'undefined'
        ? window.innerWidth >= 1024
        : true,
  );
  const [volumeViewState, setVolumeViewState] = useState<{
    collapsed: boolean;
    activeTab: VolumeGraphTab;
    tool: VolumeGraphTool;
  }>(() => ({
    collapsed: savedMemory?.volumeCollapsed ?? true,
    activeTab: savedMemory?.volumeTab ?? 'layers',
    tool: savedMemory?.volumeTool ?? 'add',
  }));
  const [layerMenuOpen, setLayerMenuOpen] = useState<boolean>(false);
  const [timeScaleModalOpen, setTimeScaleModalOpen] = useState<boolean>(false);
  const [deleteColOpen, setDeleteColOpen] = useState<boolean>(false);
  const [deleteColStart, setDeleteColStart] = useState<number>(0);
  const [deleteColEnd, setDeleteColEnd] = useState<number>(0.25);
  const [deleteColActiveLayerOnly, setDeleteColActiveLayerOnly] = useState<boolean>(false);

  const [chordKeyRoot, setChordKeyRoot] = useState<number>(
    () => savedMemory?.chordKeyRoot ?? 0,
  );
  const [chordScaleId, setChordScaleId] = useState<string>(
    () => savedMemory?.chordScaleId ?? 'major',
  );
  const [chordInversion, setChordInversion] = useState<number>(
    () => savedMemory?.chordInversion ?? 0,
  );
  const [selectedChordId, setSelectedChordId] = useState<string | null>(() =>
    savedMemory?.selectedChordId !== undefined ? savedMemory.selectedChordId : 'deg0-maj',
  );

  const availableChords = useMemo(
    () => getChordsForKeyAndScale(chordKeyRoot, chordScaleId),
    [chordKeyRoot, chordScaleId],
  );
  const selectedChord = useMemo(
    () => availableChords.find((c) => c.id === selectedChordId) ?? null,
    [availableChords, selectedChordId],
  );

  const handleChangeChordKeyRoot = useCallback(
    (nextRoot: number) => {
      setChordKeyRoot(nextRoot);
      const nextChords = getChordsForKeyAndScale(nextRoot, chordScaleId);
      setSelectedChordId((prev) => {
        if (prev === null) return null;
        return nextChords.some((c) => c.id === prev) ? prev : (nextChords[0]?.id ?? null);
      });
    },
    [chordScaleId],
  );

  const handleChangeChordScaleId = useCallback(
    (nextScaleId: string) => {
      setChordScaleId(nextScaleId);
      const nextChords = getChordsForKeyAndScale(chordKeyRoot, nextScaleId);
      setSelectedChordId((prev) => {
        if (prev === null) return null;
        return nextChords.some((c) => c.id === prev) ? prev : (nextChords[0]?.id ?? null);
      });
    },
    [chordKeyRoot],
  );

  const handleChangeTool = useCallback(
    (nextTool: TimelineTool) => {
      setActiveTool(nextTool);
      if (nextTool === 'chord') {
        setInspectorOpen(true);
        setSelectedChordId((prev) => prev ?? (availableChords[0]?.id ?? null));
      }
    },
    [availableChords],
  );

  const [hoverCell, setHoverCell] = useState<{ midi: number | null; beat: number | null }>({
    midi: null,
    beat: null,
  });
  const [marquee, setMarquee] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const isMobile = viewportSize.width < 640;
  const labelWidth = isMobile ? LABEL_WIDTH_MOBILE : LABEL_WIDTH_DESKTOP;

  const totalBeats = Math.max(1, bars * beatsPerBar);
  const gridViewportWidth = Math.max(100, viewportSize.width - labelWidth);
  const contentWidth = Math.max(gridViewportWidth, totalBeats * beatWidth + gridViewportWidth);
  const contentHeight = TOTAL_ROWS * ROW_HEIGHT;

  const maxScrollX = Math.max(0, contentWidth - gridViewportWidth);
  const maxScrollY = Math.max(0, contentHeight - Math.max(100, noteViewportHeight));

  const layerMap = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);

  // Persist view position, zoom, tools & volume panel state per project across view switches
  useEffect(() => {
    setProjectViewMemory(projectId, 'timeline', {
      beatWidth,
      scrollX,
      scrollY,
      snapStep,
      followPlayhead,
      activeTool,
      selectSubMode,
      columnSelectMode,
      inspectorOpen,
      selectedColRange,
      volumeCollapsed: volumeViewState.collapsed,
      volumeTab: volumeViewState.activeTab,
      volumeTool: volumeViewState.tool,
      chordKeyRoot,
      chordScaleId,
      selectedChordId,
      chordInversion,
    });
  }, [
    activeTool,
    beatWidth,
    chordInversion,
    chordKeyRoot,
    chordScaleId,
    columnSelectMode,
    followPlayhead,
    inspectorOpen,
    projectId,
    scrollX,
    scrollY,
    selectSubMode,
    selectedChordId,
    selectedColRange,
    snapStep,
    volumeViewState,
  ]);

  useEffect(() => {
    if (!layerMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!layerMenuWrapRef.current?.contains(e.target as Node)) {
        setLayerMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLayerMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [layerMenuOpen]);

  // Ensure selectedIds never retain deleted notes or notes belonging to hidden layers/sections
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        const note = notes.find((n) => n.id === id);
        if (!note || isNoteHidden(note, layerMap, sections, beatsPerBar)) {
          changed = true;
          continue;
        }
        next.add(id);
      }
      return changed ? next : prev;
    });
  }, [notes, layerMap, sections, beatsPerBar, setSelectedIds]);

  const selectedNotes = useMemo(
    () => notes.filter((n) => selectedIds.has(n.id)),
    [notes, selectedIds],
  );

  // Detect overlapping notes per MIDI pitch so they render transparently inside their row without overflowing
  const { overlappingNoteIds, sortedRenderNotes } = useMemo(() => {
    const visible = notes.filter((n) => !isNoteHidden(n, layerMap, sections, beatsPerBar));
    const layerOrder = new Map(layers.map((l, idx) => [l.id, idx]));

    const byMidi = new Map<number, NoteItem[]>();
    for (const n of visible) {
      const arr = byMidi.get(n.midi);
      if (arr) arr.push(n);
      else byMidi.set(n.midi, [n]);
    }

    const overlaps = new Set<string>();
    const EPS = 1e-4;

    for (const rowNotes of byMidi.values()) {
      if (rowNotes.length <= 1) continue;
      const sorted = [...rowNotes].sort((a, b) => a.startBeat - b.startBeat);
      for (let i = 0; i < sorted.length; i++) {
        const a = sorted[i];
        const aEnd = a.startBeat + a.duration;
        for (let j = i + 1; j < sorted.length; j++) {
          const b = sorted[j];
          if (b.startBeat >= aEnd - EPS) break;
          overlaps.add(a.id);
          overlaps.add(b.id);
        }
      }
    }

    const renderOrder = [...visible].sort((a, b) => {
      const aSel = selectedIds.has(a.id) ? 1 : 0;
      const bSel = selectedIds.has(b.id) ? 1 : 0;
      if (aSel !== bSel) return aSel - bSel;
      const aAct = a.layerId === activeLayerId ? 1 : 0;
      const bAct = b.layerId === activeLayerId ? 1 : 0;
      if (aAct !== bAct) return aAct - bAct;
      const la = layerOrder.get(a.layerId) ?? 0;
      const lb = layerOrder.get(b.layerId) ?? 0;
      if (la !== lb) return la - lb;
      if (Math.abs(a.startBeat - b.startBeat) > EPS) return a.startBeat - b.startBeat;
      return b.duration - a.duration;
    });

    return { overlappingNoteIds: overlaps, sortedRenderNotes: renderOrder };
  }, [notes, layers, layerMap, sections, beatsPerBar, selectedIds, activeLayerId]);

  const playingKeyColors = useMemo(() => {
    const active = new Map<number, string>();
    if (!isPlaying) return active;
    if (isBeatInSkippedSection(playheadBeat, sections, beatsPerBar)) return active;

    for (const note of sortedRenderNotes) {
      const layer = layerMap.get(note.layerId);
      if (!layer || layer.muted || layer.hidden) continue;
      if (isBeatInDisabledSection(note.startBeat, sections, beatsPerBar)) continue;
      if (isBeatInSkippedSection(note.startBeat, sections, beatsPerBar)) continue;
      if (
        note.startBeat <= playheadBeat + 0.004 &&
        note.startBeat + note.duration > playheadBeat
      ) {
        active.set(note.midi, normalizeHexColor(layer.color));
      }
    }
    return active;
  }, [isPlaying, playheadBeat, sortedRenderNotes, layerMap, sections, beatsPerBar]);

  const getNoteVisualRect = useCallback(
    (note: NoteItem) => {
      const row = MAX_MIDI - note.midi;
      const rowTop = row * ROW_HEIGHT - scrollY;
      const x = note.startBeat * beatWidth - scrollX;
      const rawW = note.duration * beatWidth;
      const w = Math.max(3, rawW - (rawW > 6 ? 1.5 : 0.5));

      return {
        x,
        y: rowTop + 2,
        w,
        h: ROW_HEIGHT - 4,
      };
    },
    [beatWidth, scrollX, scrollY],
  );

  // Measure workspace and note graph viewport separately (Volume Graph sits below Note Graph)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setViewportSize({ width: Math.max(300, width), height: Math.max(240, height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = noteViewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setNoteViewportHeight(Math.max(100, Math.floor(entry.contentRect.height)));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const clampScroll = useCallback(
    (sx: number, sy: number) => ({
      x: Math.max(0, Math.min(maxScrollX, sx)),
      y: Math.max(0, Math.min(maxScrollY, sy)),
    }),
    [maxScrollX, maxScrollY],
  );

  const snapBeat = useCallback(
    (rawBeat: number) => {
      const snapped = Math.round(rawBeat / snapStep) * snapStep;
      return Math.max(0, Math.min(totalBeats - snapStep, Number(snapped.toFixed(7))));
    },
    [snapStep, totalBeats],
  );

  const hoverChordPreview = useMemo(() => {
    if (
      activeTool !== 'chord' ||
      !selectedChord ||
      hoverCell.beat === null ||
      hoverCell.midi === null ||
      marquee ||
      colMarquee
    ) {
      return null;
    }
    const startBeat = snapBeat(hoverCell.beat);
    const duration = snapStep < 0.25 ? snapStep : Math.max(snapStep, 1);
    const midis = resolveChordMidis(selectedChord, hoverCell.midi, chordInversion);
    if (midis.length === 0) return null;
    const currLayer = layerMap.get(activeLayerId);
    const locked =
      Boolean(currLayer?.locked) ||
      isBeatInLockedSection(startBeat, sections, beatsPerBar);
    return {
      label: selectedChord.name,
      startBeat,
      duration,
      midis,
      locked,
      color: normalizeHexColor(currLayer?.color ?? '#F59E0B'),
    };
  }, [
    activeLayerId,
    activeTool,
    beatsPerBar,
    chordInversion,
    colMarquee,
    hoverCell.beat,
    hoverCell.midi,
    layerMap,
    marquee,
    sections,
    selectedChord,
    snapBeat,
    snapStep,
  ]);

  const hoverChordMidiSet = useMemo(
    () => new Set(hoverChordPreview?.midis ?? []),
    [hoverChordPreview],
  );

  const handleZoom = useCallback(
    (factor: number, anchorCanvasX?: number) => {
      const gridW = Math.max(100, viewportSize.width - labelWidth);
      const anchorX = anchorCanvasX ?? gridW / 2;
      const beatAtAnchor = (scrollX + anchorX) / beatWidth;
      const nextBeatWidth = Math.max(16, Math.min(MAX_BEAT_WIDTH, beatWidth * factor));
      const nextScrollX = beatAtAnchor * nextBeatWidth - anchorX;
      setBeatWidth(nextBeatWidth);
      setScrollX(Math.max(0, nextScrollX));
    },
    [beatWidth, labelWidth, scrollX, viewportSize.width],
  );

  const handleCopy = useCallback(() => {
    if (selectedNotes.length === 0) return;
    const minBeat = Math.min(...selectedNotes.map((n) => n.startBeat));
    setClipboard(
      selectedNotes.map((n) => ({
        ...n,
        startBeat: n.startBeat - minBeat,
      })),
    );
  }, [selectedNotes]);

  const handlePaste = useCallback(() => {
    if (clipboard.length === 0) return;
    const baseBeat = rulerBeat;
    const newNotes: NoteItem[] = clipboard
      .map((c) => ({
        ...c,
        id: makeId('n'),
        startBeat: Math.max(
          0,
          Math.min(totalBeats - MIN_BEAT_STEP, Number((baseBeat + c.startBeat).toFixed(7))),
        ),
      }))
      .filter(
        (n) =>
          !layerMap.get(n.layerId)?.locked &&
          !isBeatInLockedSection(n.startBeat, sections, beatsPerBar),
      );
    if (newNotes.length === 0) return;
    onChangeNotes((prev) => [...prev, ...newNotes]);
    setSelectedIds(
      new Set(
        newNotes
          .filter((n) => isNoteSelectable(n, layerMap, sections, beatsPerBar))
          .map((n) => n.id),
      ),
    );
  }, [beatsPerBar, clipboard, layerMap, onChangeNotes, rulerBeat, sections, totalBeats]);

  const handleSelectAll = useCallback(() => {
    const visibleIds = notes
      .filter((n) => isNoteSelectable(n, layerMap, sections, beatsPerBar))
      .map((n) => n.id);
    setSelectedColRange(null);
    setSelectedIds(new Set(visibleIds));
  }, [notes, layerMap, sections, beatsPerBar, setSelectedIds]);

  const applySelectionIds = useCallback(
    (matchedIds: string[], mode: SelectSubMode = 'replace') => {
      if (mode === 'replace') {
        setSelectedColRange(null);
      }
      setSelectedIds((prev) => {
        if (mode === 'add') {
          const next = new Set(prev);
          matchedIds.forEach((id) => next.add(id));
          return next;
        }
        if (mode === 'subtract') {
          const next = new Set(prev);
          matchedIds.forEach((id) => next.delete(id));
          return next;
        }
        return new Set(matchedIds);
      });
    },
    [setSelectedIds],
  );

  const selectColumnRange = useCallback(
    (startBeat: number, endBeat: number, mode: SelectSubMode = 'replace') => {
      const start = Math.max(0, Math.min(startBeat, endBeat));
      const end = Math.min(totalBeats, Math.max(startBeat, endBeat));
      const matched = notes
        .filter(
          (n) =>
            isNoteSelectable(n, layerMap, sections, beatsPerBar) &&
            n.startBeat >= start - 1e-5 &&
            n.startBeat < end - 1e-5,
        )
        .map((n) => n.id);

      setSelectedIds((prev) => {
        if (mode === 'add') {
          const next = new Set(prev);
          matched.forEach((id) => next.add(id));
          return next;
        }
        if (mode === 'subtract') {
          const next = new Set(prev);
          matched.forEach((id) => next.delete(id));
          return next;
        }
        return new Set(matched);
      });

      if (mode === 'replace') {
        setSelectedColRange({ startBeat: start, endBeat: end });
      } else if (mode === 'add') {
        setSelectedColRange((prev) =>
          prev
            ? {
                startBeat: Math.min(prev.startBeat, start),
                endBeat: Math.max(prev.endBeat, end),
              }
            : { startBeat: start, endBeat: end },
        );
      } else {
        setSelectedColRange(null);
      }
    },
    [beatsPerBar, layerMap, notes, sections, setSelectedIds, totalBeats],
  );

  const handleSelectColumnAtRuler = useCallback(
    (mode: SelectSubMode = 'replace') => {
      const colStart = Math.max(
        0,
        Math.min(
          totalBeats - snapStep,
          Number((Math.floor(rulerBeat / snapStep + 1e-6) * snapStep).toFixed(7)),
        ),
      );
      const colEnd = Math.min(totalBeats, Number((colStart + snapStep).toFixed(7)));
      selectColumnRange(colStart, colEnd, mode);
    },
    [rulerBeat, selectColumnRange, snapStep, totalBeats],
  );

  const handleSelectBeforeRuler = useCallback(
    (mode: SelectSubMode = 'replace') => {
      const matched = notes
        .filter(
          (n) =>
            !isNoteHidden(n, layerMap, sections, beatsPerBar) &&
            n.startBeat < rulerBeat - 1e-5,
        )
        .map((n) => n.id);
      applySelectionIds(matched, mode);
    },
    [applySelectionIds, beatsPerBar, layerMap, notes, rulerBeat, sections],
  );

  const handleSelectAfterRuler = useCallback(
    (mode: SelectSubMode = 'replace') => {
      const matched = notes
        .filter(
          (n) =>
            !isNoteHidden(n, layerMap, sections, beatsPerBar) &&
            n.startBeat >= rulerBeat - 1e-5,
        )
        .map((n) => n.id);
      applySelectionIds(matched, mode);
    },
    [applySelectionIds, beatsPerBar, layerMap, notes, rulerBeat, sections],
  );

  const isolationMinBeat = Math.min(isolation.pointABeat, isolation.pointBBeat);
  const isolationMaxBeat = Math.max(isolation.pointABeat, isolation.pointBBeat);

  const handleSelectInsideIsolation = useCallback(
    (mode: SelectSubMode = 'replace') => {
      const matched = notes
        .filter(
          (n) =>
            !isNoteHidden(n, layerMap, sections, beatsPerBar) &&
            n.startBeat >= isolationMinBeat - 1e-5 &&
            n.startBeat < isolationMaxBeat - 1e-5,
        )
        .map((n) => n.id);
      applySelectionIds(matched, mode);
    },
    [
      applySelectionIds,
      beatsPerBar,
      isolationMaxBeat,
      isolationMinBeat,
      layerMap,
      notes,
      sections,
    ],
  );

  const handleSelectOutsideIsolation = useCallback(
    (mode: SelectSubMode = 'replace') => {
      const matched = notes
        .filter(
          (n) =>
            !isNoteHidden(n, layerMap, sections, beatsPerBar) &&
            (n.startBeat < isolationMinBeat - 1e-5 ||
              n.startBeat >= isolationMaxBeat - 1e-5),
        )
        .map((n) => n.id);
      applySelectionIds(matched, mode);
    },
    [
      applySelectionIds,
      beatsPerBar,
      isolationMaxBeat,
      isolationMinBeat,
      layerMap,
      notes,
      sections,
    ],
  );

  const handleOpenDeleteColumn = useCallback(() => {
    if (selectedColRange) {
      setDeleteColStart(selectedColRange.startBeat);
      setDeleteColEnd(selectedColRange.endBeat);
    } else if (selectedNotes.length > 0) {
      const minStart = Math.min(...selectedNotes.map((n) => n.startBeat));
      const maxEnd = Math.max(...selectedNotes.map((n) => n.startBeat + n.duration));
      const colStart = Math.max(
        0,
        Number((Math.floor(minStart / snapStep + 1e-6) * snapStep).toFixed(7)),
      );
      const colEnd = Math.max(
        Number((colStart + snapStep).toFixed(7)),
        Math.min(
          totalBeats,
          Number((Math.ceil(maxEnd / snapStep - 1e-6) * snapStep).toFixed(7)),
        ),
      );
      setDeleteColStart(colStart);
      setDeleteColEnd(colEnd);
    } else {
      const colStart = Math.max(
        0,
        Math.min(
          totalBeats - snapStep,
          Number((Math.floor(rulerBeat / snapStep + 1e-6) * snapStep).toFixed(7)),
        ),
      );
      const colEnd = Math.min(totalBeats, Number((colStart + snapStep).toFixed(7)));
      setDeleteColStart(colStart);
      setDeleteColEnd(colEnd);
    }
    setDeleteColOpen(true);
  }, [rulerBeat, selectedColRange, selectedNotes, snapStep, totalBeats]);

  const deleteColPreview = useMemo(() => {
    const start = Math.max(0, Math.min(deleteColStart, deleteColEnd));
    const end = Math.max(start, deleteColEnd);
    const span = Number((end - start).toFixed(7));
    let deleteCount = 0;
    let shiftCount = 0;
    if (span > 1e-5) {
      for (const n of notes) {
        if (deleteColActiveLayerOnly && n.layerId !== activeLayerId) continue;
        if (isNoteHidden(n, layerMap, sections, beatsPerBar)) continue;
        if (isNoteLocked(n, layerMap, sections, beatsPerBar)) continue;
        if (n.startBeat >= start - 1e-4 && n.startBeat < end - 1e-4) {
          deleteCount++;
        } else if (n.startBeat >= end - 1e-4) {
          shiftCount++;
        }
      }
    }
    return { start, end, span, deleteCount, shiftCount };
  }, [
    activeLayerId,
    beatsPerBar,
    deleteColActiveLayerOnly,
    deleteColEnd,
    deleteColStart,
    layerMap,
    notes,
    sections,
  ]);

  const handleConfirmDeleteColumn = useCallback(
    (shiftSucceeding: boolean) => {
      const { start, end, span } = deleteColPreview;
      if (span <= 1e-5) {
        setDeleteColOpen(false);
        return;
      }

      const deletedIds = new Set<string>();
      onChangeNotes((prev) => {
        const next: NoteItem[] = [];
        for (const n of prev) {
          const matchesScope = !deleteColActiveLayerOnly || n.layerId === activeLayerId;
          const hidden = isNoteHidden(n, layerMap, sections, beatsPerBar);
          const locked = isNoteLocked(n, layerMap, sections, beatsPerBar);

          if (matchesScope && !hidden && !locked) {
            if (n.startBeat >= start - 1e-4 && n.startBeat < end - 1e-4) {
              deletedIds.add(n.id);
              continue;
            }
            if (shiftSucceeding && n.startBeat >= end - 1e-4) {
              next.push({
                ...n,
                startBeat: Math.max(start, Number((n.startBeat - span).toFixed(7))),
              });
              continue;
            }
          }
          next.push(n);
        }
        return next;
      });

      if (deletedIds.size > 0) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          deletedIds.forEach((id) => next.delete(id));
          return next;
        });
      }

      if (shiftSucceeding) {
        if (rulerBeat >= end - 1e-4) {
          onSetRulerBeat(Math.max(start, Number((rulerBeat - span).toFixed(7))));
        } else if (rulerBeat > start) {
          onSetRulerBeat(start);
        }
      }

      setSelectedColRange(null);
      setDeleteColOpen(false);
    },
    [
      activeLayerId,
      beatsPerBar,
      deleteColActiveLayerOnly,
      deleteColPreview,
      layerMap,
      onChangeNotes,
      onSetRulerBeat,
      rulerBeat,
      sections,
      setSelectedIds,
    ],
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const deletableIds = new Set(
      notes
        .filter(
          (n) =>
            selectedIds.has(n.id) &&
            !isNoteLocked(n, layerMap, sections, beatsPerBar),
        )
        .map((n) => n.id),
    );
    if (deletableIds.size === 0) return;
    onChangeNotes((prev) => prev.filter((n) => !deletableIds.has(n.id)));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      deletableIds.forEach((id) => next.delete(id));
      if (next.size === 0) {
        setSelectedColRange(null);
      }
      return next;
    });
  }, [beatsPerBar, layerMap, notes, onChangeNotes, sections, selectedIds, setSelectedIds]);

  const handleUpdateSelectedNotes = useCallback(
    (
      patch: Partial<NoteItem>,
      options?: { recordHistory?: boolean; coalesceKey?: string },
    ) => {
      if (selectedIds.size === 0) return;
      onChangeNotes(
        (prev) =>
          prev.map((n) => {
            if (!selectedIds.has(n.id)) return n;
            if (isNoteLocked(n, layerMap, sections, beatsPerBar)) return n;
            return { ...n, ...patch };
          }),
        options,
      );
    },
    [beatsPerBar, layerMap, onChangeNotes, sections, selectedIds],
  );

  const handleTransposeOctave = useCallback(
    (octaveDelta: -1 | 1) => {
      if (selectedIds.size === 0) return;
      const semitones = octaveDelta * 12;
      let anyChanged = false;
      let auditionedMidi: number | null = null;
      let auditionLayerId: string | undefined;

      for (const n of notes) {
        if (!selectedIds.has(n.id)) continue;
        if (isNoteLocked(n, layerMap, sections, beatsPerBar)) continue;
        const nextMidi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, n.midi + semitones));
        if (nextMidi !== n.midi) {
          anyChanged = true;
          if (auditionedMidi === null) {
            auditionedMidi = nextMidi;
            auditionLayerId = n.layerId;
          }
        }
      }

      if (!anyChanged) return;

      onChangeNotes((prev) =>
        prev.map((n) => {
          if (!selectedIds.has(n.id)) return n;
          if (isNoteLocked(n, layerMap, sections, beatsPerBar)) return n;
          const nextMidi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, n.midi + semitones));
          return nextMidi === n.midi ? n : { ...n, midi: nextMidi };
        }),
      );

      if (auditionedMidi !== null) {
        onAuditionNote(auditionedMidi, auditionLayerId);
      }
    },
    [beatsPerBar, layerMap, notes, onAuditionNote, onChangeNotes, sections, selectedIds],
  );

  const handleMoveSelectedByBar = useCallback(
    (barDelta: -1 | 1) => {
      if (selectedIds.size === 0) return;
      const movableNotes = notes.filter(
        (n) =>
          selectedIds.has(n.id) &&
          !isNoteLocked(n, layerMap, sections, beatsPerBar),
      );
      if (movableNotes.length === 0) return;

      const deltaBeats = barDelta * beatsPerBar;
      const minStart = Math.min(...movableNotes.map((n) => n.startBeat));
      const maxStart = Math.max(...movableNotes.map((n) => n.startBeat));
      const effectiveDelta = Math.max(
        -minStart,
        Math.min(totalBeats - MIN_BEAT_STEP - maxStart, deltaBeats),
      );
      if (Math.abs(effectiveDelta) < 1e-6) return;

      onChangeNotes((prev) =>
        prev.map((n) => {
          if (!selectedIds.has(n.id)) return n;
          if (isNoteLocked(n, layerMap, sections, beatsPerBar)) return n;
          return {
            ...n,
            startBeat: Math.max(
              0,
              Math.min(totalBeats - MIN_BEAT_STEP, Number((n.startBeat + effectiveDelta).toFixed(7))),
            ),
          };
        }),
      );

      setSelectedColRange((prev) => {
        if (!prev) return null;
        return {
          startBeat: Math.max(0, Math.min(totalBeats, Number((prev.startBeat + effectiveDelta).toFixed(7)))),
          endBeat: Math.max(0, Math.min(totalBeats, Number((prev.endBeat + effectiveDelta).toFixed(7)))),
        };
      });

      const firstMoved = movableNotes[0];
      if (firstMoved) {
        onAuditionNote(firstMoved.midi, firstMoved.layerId);
      }
    },
    [beatsPerBar, layerMap, notes, onAuditionNote, onChangeNotes, sections, selectedIds, totalBeats],
  );

  const handleCopySelectedToLayer = useCallback(
    (targetLayerId: string) => {
      if (selectedIds.size === 0) return;
      const targetLayer = layerMap.get(targetLayerId);
      if (!targetLayer || targetLayer.locked) return;

      const sourceNotes = notes.filter((n) => selectedIds.has(n.id));
      if (sourceNotes.length === 0) return;

      const copiedNotes: NoteItem[] = sourceNotes.map((n) => ({
        ...n,
        id: makeId('n'),
        layerId: targetLayerId,
      }));

      onChangeNotes((prev) => [...prev, ...copiedNotes]);
      setSelectedColRange(null);

      if (!targetLayer.hidden && !targetLayer.muted) {
        onSelectActiveLayer(targetLayerId);
        setSelectedIds(
          new Set(
            copiedNotes
              .filter((n) => isNoteSelectable(n, layerMap, sections, beatsPerBar))
              .map((n) => n.id),
          ),
        );
      }
    },
    [
      beatsPerBar,
      layerMap,
      notes,
      onChangeNotes,
      onSelectActiveLayer,
      sections,
      selectedIds,
      setSelectedIds,
    ],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.code === 'Space') {
        e.preventDefault();
        onTogglePlayStop();
        return;
      }

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        onRedo();
        return;
      }
      if (mod && key === 'c') {
        e.preventDefault();
        handleCopy();
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        handlePaste();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        setActiveTool('select');
        handleSelectAll();
        return;
      }

      if (key === 'delete' || key === 'backspace') {
        if (selectedIds.size > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (!mod && !e.altKey && e.shiftKey && selectedIds.size > 0) {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleTransposeOctave(1);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleTransposeOctave(-1);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleMoveSelectedByBar(-1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleMoveSelectedByBar(1);
          return;
        }
      }

      if (!mod && !e.altKey && !e.shiftKey && /^[1-9]$/.test(e.key)) {
        if (document.querySelector('[aria-modal="true"]')) return;
        const targetLayer = layers[Number(e.key) - 1];
        if (targetLayer) {
          e.preventDefault();
          onSelectActiveLayer(targetLayer.id);
          setLayerMenuOpen(false);
        }
        return;
      }

      if (!mod && !e.altKey) {
        if (key === 'd') handleChangeTool('draw');
        else if (key === 'c') handleChangeTool('chord');
        else if (key === 'm') handleChangeTool('move');
        else if (key === 'e') handleChangeTool('erase');
        else if (key === 's') handleChangeTool('select');
        else if (key === 'h') handleChangeTool('pan');
        else if (key === 'f') onToggleFollowPlayhead();
        else if (key === '=' || key === '+') handleZoom(1.25);
        else if (key === '-') handleZoom(0.8);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleChangeTool,
    handleCopy,
    handleDeleteSelected,
    handleMoveSelectedByBar,
    handlePaste,
    handleSelectAll,
    handleTransposeOctave,
    handleZoom,
    layers,
    onRedo,
    onSelectActiveLayer,
    onToggleFollowPlayhead,
    onTogglePlayStop,
    onUndo,
    selectedIds.size,
  ]);

  // Draw Frozen Top Ruler Canvas
  useEffect(() => {
    const canvas = rulerCanvasRef.current;
    if (!canvas) return;
    const width = Math.max(100, viewportSize.width - labelWidth);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(RULER_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, RULER_HEIGHT);

    // Background
    ctx.fillStyle = '#131722';
    ctx.fillRect(0, 0, width, RULER_HEIGHT);

    // Top section strip (0..16px)
    ctx.fillStyle = '#0E121B';
    ctx.fillRect(0, 0, width, 16);

    for (const sec of sections) {
      const startBeat = (sec.barFrom - 1) * beatsPerBar;
      const endBeat = sec.barTo * beatsPerBar;
      const x1 = startBeat * beatWidth - scrollX;
      const x2 = endBeat * beatWidth - scrollX;
      if (x2 < 0 || x1 > width) continue;

      const drawX = Math.max(0, x1);
      const drawW = Math.min(width, x2) - drawX;
      if (drawW <= 1) continue;

      const secEnabled = sec.enabled !== false;
      const secLocked = Boolean(sec.locked);
      const secSkipped = Boolean(sec.skip);
      const secHidden = Boolean(sec.hidden);
      ctx.fillStyle = secSkipped
        ? 'rgba(244, 63, 94, 0.16)'
        : secEnabled && !secHidden
          ? `${sec.color}33`
          : `${sec.color}14`;
      ctx.fillRect(drawX, 1, drawW, 14);
      ctx.fillStyle = secSkipped
        ? '#FB7185'
        : secEnabled && !secHidden
          ? sec.color
          : `${sec.color}55`;
      ctx.fillRect(drawX, 1, drawW, 2);

      if (drawW > 24) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(drawX + 2, 1, drawW - 4, 14);
        ctx.clip();
        ctx.fillStyle = secSkipped ? '#FDA4AF' : secEnabled && !secHidden ? '#E2E8F0' : '#94A3B8';
        ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
        ctx.textBaseline = 'middle';
        const tags: string[] = [];
        if (secHidden) tags.push('Hidden');
        if (secSkipped) tags.push('Skip');
        if (!secEnabled) tags.push('Off');
        if (secLocked) tags.push('Locked');
        const suffix = tags.length > 0 ? ` (${tags.join(', ')})` : '';
        ctx.fillText(`${sec.name}${suffix}`, drawX + 5, 9);
        ctx.restore();
      }
    }

    // Isolation region highlight on ruler
    if (isolation.enabled) {
      const aX = Math.min(isolation.pointABeat, isolation.pointBBeat) * beatWidth - scrollX;
      const bX = Math.max(isolation.pointABeat, isolation.pointBBeat) * beatWidth - scrollX;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fillRect(aX, 16, Math.max(0, bX - aX), RULER_HEIGHT - 16);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(aX, 16, Math.max(0, bX - aX), 2);
    }

    // Bar & Beat ticks
    const firstVisibleBeat = Math.max(0, Math.floor(scrollX / beatWidth));
    const lastVisibleBeat = Math.min(Math.ceil(totalBeats), Math.ceil((scrollX + width) / beatWidth));

    for (let b = firstVisibleBeat; b <= lastVisibleBeat; b++) {
      const x = b * beatWidth - scrollX;
      const isBarStart = b % beatsPerBar === 0;
      const barNum = Math.floor(b / beatsPerBar) + 1;

      // Highlight hovered beat column
      if (hoverCell.beat !== null && Math.floor(hoverCell.beat) === b) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fillRect(x, 16, beatWidth, RULER_HEIGHT - 16);
      }

      ctx.strokeStyle = isBarStart ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, isBarStart ? 16 : 34);
      ctx.lineTo(x + 0.5, RULER_HEIGHT);
      ctx.stroke();

      if (isBarStart && barNum <= Math.ceil(bars)) {
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(barNum), x + 5, 29);
      } else if (beatWidth >= 34 && b < totalBeats) {
        const beatInBar = (b % beatsPerBar) + 1;
        ctx.fillStyle = '#64748B';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(`.${beatInBar}`, x + 3, 39);
      }

      // Sub-beat ruler ticks when zoomed in
      if (beatWidth >= 80 && b < totalBeats) {
        const stepsPerBeat = snapStep < 1 ? Math.round(1 / snapStep) : 4;
        let tickDivs = stepsPerBeat;
        while (tickDivs > 1 && beatWidth / tickDivs < 10) {
          tickDivs = Math.floor(tickDivs / 2);
        }
        if (tickDivs > 1) {
          for (let s = 1; s < tickDivs; s++) {
            const subX = x + (s / tickDivs) * beatWidth;
            const isHalf = tickDivs >= 2 && s === tickDivs / 2;
            ctx.strokeStyle = isHalf ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(subX + 0.5, isHalf ? 36 : 41);
            ctx.lineTo(subX + 0.5, RULER_HEIGHT);
            ctx.stroke();
          }
        }
      }
    }

    // Selected Columns highlight on ruler
    const activeColBand = colMarquee ?? selectedColRange;
    if (activeColBand) {
      const cX1 = activeColBand.startBeat * beatWidth - scrollX;
      const cX2 = activeColBand.endBeat * beatWidth - scrollX;
      if (cX2 >= 0 && cX1 <= width) {
        ctx.fillStyle = colMarquee ? 'rgba(56, 189, 248, 0.28)' : 'rgba(56, 189, 248, 0.18)';
        ctx.fillRect(cX1, 16, Math.max(2, cX2 - cX1), RULER_HEIGHT - 16);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(cX1, RULER_HEIGHT - 3, Math.max(2, cX2 - cX1), 3);
      }
    }

    // Point A & Point B Flags
    if (isolation.enabled) {
      const drawFlag = (beat: number, label: string) => {
        const fx = beat * beatWidth - scrollX;
        if (fx < -20 || fx > width + 20) return;
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(fx - 1, 16, 2, RULER_HEIGHT - 16);
        ctx.beginPath();
        ctx.roundRect(fx - 8, 16, 16, 15, 3);
        ctx.fill();
        ctx.fillStyle = '#082F49';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, fx, 24);
        ctx.textAlign = 'left';
      };
      drawFlag(isolation.pointABeat, 'A');
      drawFlag(isolation.pointBBeat, 'B');
    }

    // Timeline Ruler (Static start marker) & Playhead
    const rulerX = rulerBeat * beatWidth - scrollX;
    if (rulerX >= -12 && rulerX <= width + 12) {
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.moveTo(rulerX - 6, RULER_HEIGHT - 12);
      ctx.lineTo(rulerX + 6, RULER_HEIGHT - 12);
      ctx.lineTo(rulerX + 6, RULER_HEIGHT - 6);
      ctx.lineTo(rulerX, RULER_HEIGHT);
      ctx.lineTo(rulerX - 6, RULER_HEIGHT - 6);
      ctx.closePath();
      ctx.fill();
    }

    if (isPlaying) {
      const playX = playheadBeat * beatWidth - scrollX;
      if (playX >= -6 && playX <= width + 6) {
        ctx.fillStyle = '#10B981';
        ctx.fillRect(playX - 1.5, 16, 3, RULER_HEIGHT - 16);
      }
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.moveTo(0, RULER_HEIGHT - 0.5);
    ctx.lineTo(width, RULER_HEIGHT - 0.5);
    ctx.stroke();
  }, [
    bars,
    beatWidth,
    beatsPerBar,
    colMarquee,
    hoverCell.beat,
    isPlaying,
    isolation,
    labelWidth,
    playheadBeat,
    rulerBeat,
    scrollX,
    sections,
    selectedColRange,
    snapStep,
    totalBeats,
    viewportSize.width,
  ]);

  // Draw Frozen Left Piano Keys (7 Octaves, White & Black Keys + Sharp/Flat Labels)
  useEffect(() => {
    const canvas = keysCanvasRef.current;
    if (!canvas) return;
    const height = Math.max(100, noteViewportHeight);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(labelWidth * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, labelWidth, height);

    const blackKeyW = labelWidth;
    const halfH = ROW_HEIGHT / 2;
    const startRow = Math.max(0, Math.floor(scrollY / ROW_HEIGHT));
    const endRow = Math.min(TOTAL_ROWS - 1, Math.ceil((scrollY + height) / ROW_HEIGHT));
    const whiteLoopStart = Math.max(0, startRow - 1);
    const whiteLoopEnd = Math.min(TOTAL_ROWS - 1, endRow + 1);

    // Pass 1: Draw each white key as ONE seamless continuous piano key (no internal seams)
    for (let r = whiteLoopStart; r <= whiteLoopEnd; r++) {
      const midi = MAX_MIDI - r;
      if (isBlackKey(midi)) continue;

      const y = r * ROW_HEIGHT - scrollY;
      const pc = ((midi % 12) + 12) % 12;
      const playedColor = playingKeyColors.get(midi);
      const isHovered =
        hoverChordMidiSet.size > 0 ? hoverChordMidiSet.has(midi) : hoverCell.midi === midi;
      const isC = pc === 0;

      const hasUpperBlack = pc !== 4 && pc !== 11; // E & B meet F & C directly
      const hasLowerBlack = pc !== 0 && pc !== 5; // C & F meet B & E directly
      const keyTopY = hasUpperBlack ? y - halfH : y;
      const keyBottomY = hasLowerBlack ? y + ROW_HEIGHT + halfH : y + ROW_HEIGHT;
      const keyHeight = keyBottomY - keyTopY;

      if (playedColor) {
        ctx.fillStyle = playedColor;
      } else if (isHovered) {
        ctx.fillStyle = '#F59E0B';
      } else {
        const grad = ctx.createLinearGradient(0, keyTopY, labelWidth, keyTopY);
        grad.addColorStop(0, isC ? '#FFFBEB' : '#F8FAFC');
        grad.addColorStop(0.76, isC ? '#FEF3C7' : '#EDF2F7');
        grad.addColorStop(1, isC ? '#FDE68A' : '#DCE3EE');
        ctx.fillStyle = grad;
      }
      ctx.fillRect(0, keyTopY, labelWidth, keyHeight);

      if (playedColor) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(0, keyTopY, labelWidth, 1.5);
      } else if (isC && !isHovered) {
        // Subtle C octave marker on left edge (full seamless height of the C key)
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(0, keyTopY + 0.5, 3, keyHeight - 1);
      }

      // Single crisp key gap line separating this white key from the white key below
      ctx.strokeStyle = playedColor ? 'rgba(11, 14, 20, 0.45)' : hasLowerBlack ? '#94A3B8' : '#64748B';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, keyBottomY - 0.5);
      ctx.lineTo(labelWidth, keyBottomY - 0.5);
      ctx.stroke();

      // White key label aligned cleanly with its grid row center
      const name = midiToNoteName(midi);
      ctx.fillStyle = playedColor
        ? getContrastTextColor(playedColor)
        : isHovered
          ? '#0B0E14'
          : isC
            ? '#92400E'
            : '#0F172A';
      ctx.font = `${playedColor || isC || isHovered ? '700' : '600'} ${isMobile ? 9 : 10}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, labelWidth - 6, y + ROW_HEIGHT / 2 + 0.5);
    }

    // Pass 2: Draw raised black piano keys spanning the full key length
    for (let r = startRow; r <= endRow; r++) {
      const midi = MAX_MIDI - r;
      if (!isBlackKey(midi)) continue;

      const y = r * ROW_HEIGHT - scrollY;
      const playedColor = playingKeyColors.get(midi);
      const isHovered =
        hoverChordMidiSet.size > 0 ? hoverChordMidiSet.has(midi) : hoverCell.midi === midi;
      const keyTop = y + 1.5;
      const keyH = ROW_HEIGHT - 3;

      // Drop shadow cast onto adjacent white keys
      ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
      ctx.fillRect(0, keyTop + 1.5, blackKeyW, keyH);

      // Black keycap body
      if (playedColor) {
        ctx.fillStyle = playedColor;
        ctx.fillRect(0, keyTop, blackKeyW, keyH);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, keyTop + 0.5);
        ctx.lineTo(blackKeyW - 0.5, keyTop + 0.5);
        ctx.lineTo(blackKeyW - 0.5, keyTop + keyH - 0.5);
        ctx.stroke();

        ctx.strokeStyle = '#020408';
        ctx.beginPath();
        ctx.moveTo(0, keyTop + keyH - 0.5);
        ctx.lineTo(blackKeyW, keyTop + keyH - 0.5);
        ctx.stroke();
      } else if (isHovered) {
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(0, keyTop, blackKeyW, keyH);
      } else {
        const bGrad = ctx.createLinearGradient(0, keyTop, blackKeyW, keyTop);
        bGrad.addColorStop(0, '#090C12');
        bGrad.addColorStop(0.82, '#1A202E');
        bGrad.addColorStop(1, '#2D374B');
        ctx.fillStyle = bGrad;
        ctx.fillRect(0, keyTop, blackKeyW, keyH);

        // Top bevel highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, keyTop + 0.5);
        ctx.lineTo(blackKeyW - 0.5, keyTop + 0.5);
        ctx.lineTo(blackKeyW - 0.5, keyTop + keyH - 0.5);
        ctx.stroke();

        // Bottom dark edge
        ctx.strokeStyle = '#020408';
        ctx.beginPath();
        ctx.moveTo(0, keyTop + keyH - 0.5);
        ctx.lineTo(blackKeyW, keyTop + keyH - 0.5);
        ctx.stroke();
      }

      // Sharp + Flat enharmonic label inside black key (e.g. C#4/Db4)
      const label = midiToEnharmonicNoteName(midi);
      ctx.fillStyle = playedColor
        ? getContrastTextColor(playedColor)
        : isHovered
          ? '#0B0E14'
          : '#F8FAFC';
      ctx.font = `${playedColor || isHovered ? '700' : '600'} ${isMobile ? 9 : 10}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, blackKeyW - 6, y + ROW_HEIGHT / 2 + 0.5);
    }

    // Crisp right divider separating piano keys from grid
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(labelWidth - 0.5, 0);
    ctx.lineTo(labelWidth - 0.5, height);
    ctx.stroke();
  }, [hoverCell.midi, hoverChordMidiSet, isMobile, labelWidth, noteViewportHeight, playingKeyColors, scrollY]);

  // Draw Main Note Graph Canvas
  useEffect(() => {
    const canvas = gridCanvasRef.current;
    if (!canvas) return;
    const width = Math.max(100, viewportSize.width - labelWidth);
    const height = Math.max(100, noteViewportHeight);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const startRow = Math.max(0, Math.floor(scrollY / ROW_HEIGHT));
    const endRow = Math.min(TOTAL_ROWS - 1, Math.ceil((scrollY + height) / ROW_HEIGHT));

    // 1. Horizontal Pitch Rows & Row Highlighting
    for (let r = startRow; r <= endRow; r++) {
      const midi = MAX_MIDI - r;
      const y = r * ROW_HEIGHT - scrollY;
      const black = isBlackKey(midi);
      const isHoverRow = hoverCell.midi === midi;

      ctx.fillStyle = isHoverRow
        ? 'rgba(245, 158, 11, 0.11)'
        : black
          ? '#0D1119'
          : '#111622';
      ctx.fillRect(0, y, width, ROW_HEIGHT);

      const isC = midi % 12 === 0;
      ctx.strokeStyle = isC ? 'rgba(245, 158, 11, 0.22)' : 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + ROW_HEIGHT - 0.5);
      ctx.lineTo(width, y + ROW_HEIGHT - 0.5);
      ctx.stroke();
    }

    // 2. Vertical Beat & Bar Columns + Column Highlighting
    const firstBeat = Math.max(0, Math.floor(scrollX / beatWidth));
    const lastBeat = Math.min(Math.ceil(totalBeats), Math.ceil((scrollX + width) / beatWidth));

    for (let b = firstBeat; b <= lastBeat; b++) {
      const x = b * beatWidth - scrollX;
      const isBar = b % beatsPerBar === 0;

      if (hoverCell.beat !== null && Math.floor(hoverCell.beat) === b && b < totalBeats) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
        ctx.fillRect(x, 0, beatWidth, height);
      }

      // Highlight active beat column during playback
      if (isPlaying && Math.floor(playheadBeat) === b && b < totalBeats) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
        ctx.fillRect(x, 0, beatWidth, height);
      }

      ctx.strokeStyle = isBar ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();

      // Sub-beat divisions down to active snapStep when zoomed in enough
      if (b < totalBeats && snapStep < 1) {
        const stepsPerBeat = Math.round(1 / snapStep);
        let drawDivisions = stepsPerBeat;
        while (drawDivisions > 1 && beatWidth / drawDivisions < 6) {
          drawDivisions = Math.floor(drawDivisions / 2);
        }
        if (drawDivisions > 1) {
          for (let s = 1; s < drawDivisions; s++) {
            const subX = x + (s / drawDivisions) * beatWidth;
            const isHalf = drawDivisions >= 2 && s === drawDivisions / 2;
            const isQuarter = drawDivisions >= 4 && s % (drawDivisions / 4) === 0;
            ctx.strokeStyle = isHalf
              ? 'rgba(255, 255, 255, 0.055)'
              : isQuarter
                ? 'rgba(255, 255, 255, 0.035)'
                : 'rgba(255, 255, 255, 0.022)';
            ctx.beginPath();
            ctx.moveTo(subX + 0.5, 0);
            ctx.lineTo(subX + 0.5, height);
            ctx.stroke();
          }
        }
      } else if (beatWidth >= 42 && b < totalBeats) {
        const subX = x + beatWidth * 0.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
        ctx.beginPath();
        ctx.moveTo(subX + 0.5, 0);
        ctx.lineTo(subX + 0.5, height);
        ctx.stroke();
      }
    }

    // Total song end boundary shade
    const songEndX = totalBeats * beatWidth - scrollX;
    if (songEndX < width) {
      ctx.fillStyle = 'rgba(5, 7, 11, 0.72)';
      ctx.fillRect(Math.max(0, songEndX), 0, width - Math.max(0, songEndX), height);
    }

    // 3. Point A - B Isolation outside shading
    if (isolation.enabled) {
      const aX = Math.min(isolation.pointABeat, isolation.pointBBeat) * beatWidth - scrollX;
      const bX = Math.max(isolation.pointABeat, isolation.pointBBeat) * beatWidth - scrollX;
      ctx.fillStyle = 'rgba(4, 7, 13, 0.55)';
      if (aX > 0) ctx.fillRect(0, 0, Math.min(width, aX), height);
      if (bX < width) ctx.fillRect(Math.max(0, bX), 0, width - Math.max(0, bX), height);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 1.5;
      if (aX >= 0 && aX <= width) {
        ctx.beginPath();
        ctx.moveTo(aX, 0);
        ctx.lineTo(aX, height);
        ctx.stroke();
      }
      if (bX >= 0 && bX <= width) {
        ctx.beginPath();
        ctx.moveTo(bX, 0);
        ctx.lineTo(bX, height);
        ctx.stroke();
      }
    }

    // 4. Hidden, Skipped, Disabled & Locked section overlay shading
    for (const sec of sections) {
      if (sec.enabled !== false && !sec.locked && !sec.skip && !sec.hidden) continue;
      const secStartX = (sec.barFrom - 1) * beatsPerBar * beatWidth - scrollX;
      const secEndX = sec.barTo * beatsPerBar * beatWidth - scrollX;
      if (secEndX < 0 || secStartX > width) continue;
      const drawX = Math.max(0, secStartX);
      const drawW = Math.min(width, secEndX) - drawX;
      if (drawW <= 0) continue;
      if (sec.hidden) {
        ctx.fillStyle = 'rgba(5, 7, 11, 0.52)';
        ctx.fillRect(drawX, 0, drawW, height);
      } else if (sec.skip) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.08)';
        ctx.fillRect(drawX, 0, drawW, height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(drawX, 0, drawW, height);
        ctx.clip();
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.14)';
        ctx.lineWidth = 1;
        for (let hx = drawX - height; hx < drawX + drawW; hx += 18) {
          ctx.beginPath();
          ctx.moveTo(hx, height);
          ctx.lineTo(hx + height, 0);
          ctx.stroke();
        }
        ctx.restore();
      } else if (sec.enabled === false) {
        ctx.fillStyle = 'rgba(5, 7, 11, 0.42)';
        ctx.fillRect(drawX, 0, drawW, height);
      } else if (sec.locked) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
        ctx.fillRect(drawX, 0, drawW, height);
      }
    }

    // 5. Render Notes (overlapping same-pitch notes render transparently within their row)
    for (const note of sortedRenderNotes) {
      const layer = layerMap.get(note.layerId);
      if (isNoteHidden(note, layerMap, sections, beatsPerBar)) continue;

      const row = MAX_MIDI - note.midi;
      if (row < startRow - 1 || row > endRow + 1) continue;

      const { x, y, w, h } = getNoteVisualRect(note);
      if (x + w < 0 || x > width) continue;

      const isSelected = selectedIds.has(note.id);
      const isOverlapping = overlappingNoteIds.has(note.id);
      const isActiveLayerNote = note.layerId === activeLayerId;
      const isMuted = Boolean(layer?.muted);
      const rawColor = layer?.color ?? '#F59E0B';
      const baseColor = isMuted
        ? layer?.locked
          ? darkenHexColor(MUTED_LAYER_COLOR, 0.25)
          : MUTED_LAYER_COLOR
        : layer?.locked
          ? darkenHexColor(rawColor, 0.38)
          : rawColor;
      const radius = 4;

      ctx.save();
      ctx.globalAlpha = isOverlapping
        ? isMuted
          ? 0.42
          : 0.34 + note.velocity * 0.22
        : isMuted
          ? 0.72
          : 0.78 + note.velocity * 0.22;
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      ctx.fill();

      if (isOverlapping) {
        // Layer-colored outline so stacked transparent notes remain crisp and distinguishable
        ctx.globalAlpha = isMuted ? 0.65 : isActiveLayerNote ? 0.95 : 0.8;
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x + 0.5, y + 0.5, Math.max(2, w - 1), Math.max(2, h - 1), radius);
        ctx.stroke();

        ctx.globalAlpha = 0.75;
        ctx.strokeStyle = '#0B0E14';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.stroke();
      } else {
        // Crisp dark separator border for standard notes
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#0B0E14';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.stroke();
      }

      // Highlight top edge
      ctx.globalAlpha = isMuted ? 0.22 : isOverlapping ? 0.55 : 0.85;
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.fillRect(x + 2, y + 1, Math.max(2, w - 4), 2);

      // Bright onset cap on left edge so note attacks are always clear even when stacked
      ctx.globalAlpha = isMuted ? 0.35 : 0.85;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x + 1.25, y + 1.5, Math.min(2.5, Math.max(1.5, w - 3)), Math.max(2, h - 3));

      // Selected outline & resize grip
      if (isSelected) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x + w - 4, y + 3, 2.5, Math.max(2, h - 6));
      }

      // Note label when wide enough
      if (w >= 34) {
        ctx.globalAlpha = isMuted ? 0.8 : 0.95;
        ctx.fillStyle = isOverlapping || isMuted ? '#E2E8F0' : '#0B0E14';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(midiToNoteName(note.midi), x + 6, y + h / 2 + 0.5);
      }
      ctx.restore();
    }

    // 5b. Write Chord Hover Preview
    if (hoverChordPreview && !gridActionRef.current) {
      const { label: chordLabel, startBeat, duration, midis, locked, color } = hoverChordPreview;
      const rawW = duration * beatWidth;
      const pw = Math.max(8, rawW - (rawW > 6 ? 1.5 : 0.5));
      const px = startBeat * beatWidth - scrollX;
      const ph = ROW_HEIGHT - 4;

      if (px + pw >= 0 && px <= width) {
        const previewColor = locked ? '#F43F5E' : color;
        let topNoteY = Infinity;

        ctx.save();
        for (const m of midis) {
          const row = MAX_MIDI - m;
          if (row < startRow - 1 || row > endRow + 1) continue;
          const py = row * ROW_HEIGHT - scrollY + 2;
          if (py < topNoteY) topNoteY = py;

          ctx.globalAlpha = 0.28;
          ctx.fillStyle = previewColor;
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, 4);
          ctx.fill();

          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = previewColor;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.roundRect(px + 0.5, py + 0.5, Math.max(2, pw - 1), Math.max(2, ph - 1), 4);
          ctx.stroke();
          ctx.setLineDash([]);

          if (pw >= 28) {
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = '#F8FAFC';
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.textBaseline = 'middle';
            ctx.fillText(midiToNoteName(m), px + 6, py + ph / 2 + 0.5);
          }
        }

        const badgeText = locked ? `${chordLabel} (Locked)` : chordLabel;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        const textW = ctx.measureText(badgeText).width;
        const badgeW = textW + 12;
        const badgeH = 18;
        const highestNoteRow = MAX_MIDI - midis[midis.length - 1];
        const highestY = highestNoteRow * ROW_HEIGHT - scrollY + 2;
        const badgeY = Math.max(4, Math.min(height - badgeH - 4, highestY - badgeH - 4));
        const badgeX = Math.max(4, Math.min(width - badgeW - 4, px));

        ctx.globalAlpha = 0.92;
        ctx.fillStyle = '#0B0E14';
        ctx.beginPath();
        ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 5);
        ctx.fill();

        ctx.strokeStyle = previewColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(badgeX + 0.5, badgeY + 0.5, badgeW - 1, badgeH - 1, 5);
        ctx.stroke();

        ctx.fillStyle = locked ? '#FDA4AF' : '#FCD34D';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, badgeX + 6, badgeY + badgeH / 2 + 0.5);
        ctx.restore();
      }
    }

    // 6. Selected Columns highlight & Marquee selection box
    const activeGridColBand = colMarquee ?? selectedColRange;
    if (activeGridColBand) {
      const cx1 = activeGridColBand.startBeat * beatWidth - scrollX;
      const cx2 = activeGridColBand.endBeat * beatWidth - scrollX;
      if (cx2 >= -2 && cx1 <= width + 2) {
        const cw = Math.max(2, cx2 - cx1);
        ctx.fillStyle = colMarquee
          ? 'rgba(56, 189, 248, 0.2)'
          : 'rgba(56, 189, 248, 0.1)';
        ctx.fillRect(cx1, 0, cw, height);
        ctx.strokeStyle = colMarquee ? '#38BDF8' : 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = colMarquee ? 1.75 : 1.25;
        ctx.strokeRect(cx1 + 0.5, 0.5, Math.max(1, cw - 1), height - 1);
      }
    }

    if (marquee) {
      const mx = Math.min(marquee.x1, marquee.x2);
      const my = Math.min(marquee.y1, marquee.y2);
      const mw = Math.abs(marquee.x2 - marquee.x1);
      const mh = Math.abs(marquee.y2 - marquee.y1);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(mx, my, mw, mh);
    }

    // 7. Ruler / Playhead vertical line
    const activeBeat = isPlaying ? playheadBeat : rulerBeat;
    const lineX = activeBeat * beatWidth - scrollX;
    if (lineX >= -2 && lineX <= width + 2) {
      ctx.strokeStyle = isPlaying ? '#10B981' : '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lineX, 0);
      ctx.lineTo(lineX, height);
      ctx.stroke();
    }
  }, [
    activeLayerId,
    beatWidth,
    beatsPerBar,
    colMarquee,
    getNoteVisualRect,
    hoverCell.beat,
    hoverCell.midi,
    hoverChordPreview,
    isPlaying,
    isolation,
    labelWidth,
    layerMap,
    marquee,
    overlappingNoteIds,
    playheadBeat,
    rulerBeat,
    scrollX,
    scrollY,
    sections,
    selectedColRange,
    selectedIds,
    snapStep,
    sortedRenderNotes,
    totalBeats,
    noteViewportHeight,
    viewportSize.width,
  ]);

  // Hit test helper aligned with note visual rectangles
  const findVisibleNoteAt = useCallback(
    (
      canvasX: number,
      canvasY: number,
      selectableOnly = false,
    ): { note: NoteItem; onResizeEdge: boolean } | null => {
      const row = Math.floor((scrollY + canvasY) / ROW_HEIGHT);
      const midi = MAX_MIDI - row;

      // Reverse iterate sortedRenderNotes so topmost rendered note wins
      for (let i = sortedRenderNotes.length - 1; i >= 0; i--) {
        const n = sortedRenderNotes[i];
        if (n.midi !== midi) continue;
        if (selectableOnly && !isNoteSelectable(n, layerMap, sections, beatsPerBar)) {
          continue;
        }

        const rect = getNoteVisualRect(n);
        if (canvasX < rect.x - 1 || canvasX > rect.x + rect.w + 2) continue;
        if (canvasY < rect.y - 2 || canvasY > rect.y + rect.h + 2) continue;

        const onResizeEdge =
          rect.w >= 14 && canvasX >= rect.x + rect.w - Math.min(12, Math.max(4, rect.w * 0.35));
        return { note: n, onResizeEdge };
      }

      return null;
    },
    [beatsPerBar, getNoteVisualRect, layerMap, scrollY, sections, sortedRenderNotes],
  );

  // Ruler Pointer Dragging (Ruler position or Point A / B handle)
  const rulerDragRef = useRef<'ruler' | 'pointA' | 'pointB' | null>(null);

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.setPointerCapture(e.pointerId);

    const clickedBeat = Math.max(0, Math.min(totalBeats, (scrollX + x) / beatWidth));

    if (isolation.enabled && y <= 32) {
      const aX = isolation.pointABeat * beatWidth - scrollX;
      const bX = isolation.pointBBeat * beatWidth - scrollX;
      if (Math.abs(x - aX) <= 14) {
        rulerDragRef.current = 'pointA';
        return;
      }
      if (Math.abs(x - bX) <= 14) {
        rulerDragRef.current = 'pointB';
        return;
      }
    }

    rulerDragRef.current = 'ruler';
    onSetRulerBeat(snapBeat(clickedBeat));
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const rawBeat = Math.max(0, Math.min(totalBeats, (scrollX + x) / beatWidth));
    setHoverCell((prev) => ({ ...prev, beat: rawBeat }));

    if (!rulerDragRef.current) return;
    const snapped = Math.max(
      0,
      Math.min(totalBeats, Number((Math.round(rawBeat / snapStep) * snapStep).toFixed(7))),
    );
    if (rulerDragRef.current === 'pointA') {
      onUpdateIsolation({ pointABeat: snapped });
    } else if (rulerDragRef.current === 'pointB') {
      onUpdateIsolation({ pointBBeat: Math.max(MIN_BEAT_STEP, snapped) });
    } else {
      onSetRulerBeat(snapped);
    }
  };

  const handleRulerPointerUp = () => {
    rulerDragRef.current = null;
  };

  // Left Piano Keys Audition
  const lastAuditionedKeyRef = useRef<number | null>(null);
  const keysPressedRef = useRef<boolean>(false);

  const auditionKeyFromY = (clientY: number, el: HTMLCanvasElement) => {
    const rect = el.getBoundingClientRect();
    const y = clientY - rect.top;
    const row = Math.max(0, Math.min(TOTAL_ROWS - 1, Math.floor((scrollY + y) / ROW_HEIGHT)));
    const midi = MAX_MIDI - row;
    setHoverCell((prev) => ({ ...prev, midi }));
    if (lastAuditionedKeyRef.current !== midi) {
      lastAuditionedKeyRef.current = midi;
      onAuditionNote(midi);
    }
  };

  // Main Grid Pointer & Multi-Touch Handling
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    distX: number;
    beatWidth: number;
    midX: number;
    midY: number;
  } | null>(null);

  const preDragNotesRef = useRef<NoteItem[] | null>(null);
  const didDragMutateRef = useRef<boolean>(false);

  const gridActionRef = useRef<{
    type: 'draw' | 'chord' | 'move' | 'resize' | 'erase' | 'select' | 'selectColumns' | 'pan';
    noteId?: string;
    noteIds?: string[];
    startBeat?: number;
    startMidi?: number;
    startX: number;
    startY: number;
    origScrollX: number;
    origScrollY: number;
    origPositions?: Map<string, { startBeat: number; midi: number; duration: number }>;
    shiftKey: boolean;
    altKey: boolean;
  } | null>(null);

  const followRefs = useRef({
    scrollX,
    playheadBeat,
    beatWidth,
    maxScrollX,
    gridW: 100,
  });
  followRefs.current = {
    scrollX,
    playheadBeat,
    beatWidth,
    maxScrollX,
    gridW: Math.max(100, viewportSize.width - labelWidth),
  };

  // Align playhead ruler immediately to the right edge of the keys when playback starts
  useEffect(() => {
    if (!isPlaying || !followPlayhead) return;
    const { playheadBeat: beat, beatWidth: bw, maxScrollX: maxX } = followRefs.current;
    const targetX = Math.max(0, Math.min(maxX, beat * bw - 1));
    followRefs.current.scrollX = targetX;
    setScrollX(targetX);
  }, [isPlaying, followPlayhead]);

  // Follow the timeline ruler to its destination when Return is pressed while Follow is enabled
  const lastReturnScrollNonceRef = useRef<number>(returnScrollNonce);
  useEffect(() => {
    if (returnScrollNonce === lastReturnScrollNonceRef.current) return;
    lastReturnScrollNonceRef.current = returnScrollNonce;
    if (!followPlayhead) return;
    const { beatWidth: bw, maxScrollX: maxX } = followRefs.current;
    const targetX = Math.max(0, Math.min(maxX, rulerBeat * bw - 1));
    followRefs.current.scrollX = targetX;
    setScrollX(targetX);
  }, [returnScrollNonce, followPlayhead, rulerBeat]);

  // Keep the playhead ruler aligned flush with the right edge of the keys during playback
  useEffect(() => {
    if (!isPlaying || !followPlayhead) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const isUserPanning =
        gridActionRef.current?.type === 'pan' ||
        activePointersRef.current.size >= 2 ||
        rulerDragRef.current === 'ruler';

      if (!isUserPanning) {
        const { scrollX: currX, playheadBeat: beat, beatWidth: bw, maxScrollX: maxX } =
          followRefs.current;
        const targetX = Math.max(0, Math.min(maxX, beat * bw - 1));
        const diff = targetX - currX;

        if (Math.abs(diff) > 0.05) {
          let nextX: number;
          if (Math.abs(diff) <= 36) {
            nextX = targetX;
          } else {
            const alpha = 1 - Math.exp(-22 * dt);
            nextX = currX + diff * alpha;
          }
          followRefs.current.scrollX = nextX;
          setScrollX(nextX);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, followPlayhead]);

  const handleGridPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    activePointersRef.current.set(e.pointerId, { x, y });

    // 2-finger pinch & pan on touch screens
    if (activePointersRef.current.size === 2) {
      gridActionRef.current = null;
      preDragNotesRef.current = null;
      didDragMutateRef.current = false;
      setMarquee(null);
      const pts = Array.from(activePointersRef.current.values());
      pinchStateRef.current = {
        distX: Math.max(20, Math.abs(pts[0].x - pts[1].x)),
        beatWidth,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
      };
      return;
    }

    if (activePointersRef.current.size > 2) return;

    const rawBeat = Math.max(0, (scrollX + x) / beatWidth);
    const row = Math.max(0, Math.min(TOTAL_ROWS - 1, Math.floor((scrollY + y) / ROW_HEIGHT)));
    const midi = MAX_MIDI - row;
    setHoverCell({ midi, beat: rawBeat });

    if (activeTool === 'pan' || e.button === 1) {
      gridActionRef.current = {
        type: 'pan',
        startX: x,
        startY: y,
        origScrollX: scrollX,
        origScrollY: scrollY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
      return;
    }

    if (activeTool === 'draw') {
      const startBeat = snapBeat(rawBeat);
      const currLayer = layerMap.get(activeLayerId);
      if (currLayer?.locked || isBeatInLockedSection(startBeat, sections, beatsPerBar)) {
        return;
      }

      const id = makeId('n');
      const newNote: NoteItem = {
        id,
        midi,
        startBeat,
        duration: snapStep < 0.25 ? snapStep : Math.max(snapStep, 1),
        velocity: 0.85,
        layerId: activeLayerId,
      };
      preDragNotesRef.current = notes;
      didDragMutateRef.current = true;
      onChangeNotes((prev) => [...prev, newNote], { recordHistory: false });
      if (isNoteSelectable(newNote, layerMap, sections, beatsPerBar)) {
        setSelectedIds(new Set([id]));
      } else {
        setSelectedIds(new Set());
      }
      onAuditionNote(midi, activeLayerId);

      gridActionRef.current = {
        type: 'draw',
        noteId: id,
        startBeat,
        startMidi: midi,
        startX: x,
        startY: y,
        origScrollX: scrollX,
        origScrollY: scrollY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
      return;
    }

    if (activeTool === 'chord') {
      if (!selectedChord) return;
      const startBeat = snapBeat(rawBeat);
      const currLayer = layerMap.get(activeLayerId);
      if (currLayer?.locked || isBeatInLockedSection(startBeat, sections, beatsPerBar)) {
        return;
      }

      const midis = resolveChordMidis(selectedChord, midi, chordInversion);
      if (midis.length === 0) return;

      const duration = snapStep < 0.25 ? snapStep : Math.max(snapStep, 1);
      const newNotes: NoteItem[] = midis.map((m) => ({
        id: makeId('n'),
        midi: m,
        startBeat,
        duration,
        velocity: 0.85,
        layerId: activeLayerId,
      }));
      const createdIds = newNotes.map((n) => n.id);

      preDragNotesRef.current = notes;
      didDragMutateRef.current = true;
      onChangeNotes((prev) => [...prev, ...newNotes], { recordHistory: false });

      const selectableCreatedIds = newNotes
        .filter((n) => isNoteSelectable(n, layerMap, sections, beatsPerBar))
        .map((n) => n.id);
      setSelectedIds(new Set(selectableCreatedIds));
      setSelectedColRange(null);

      for (const m of midis) {
        onAuditionNote(m, activeLayerId);
      }

      gridActionRef.current = {
        type: 'chord',
        noteIds: createdIds,
        startBeat,
        startMidi: midi,
        startX: x,
        startY: y,
        origScrollX: scrollX,
        origScrollY: scrollY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
      return;
    }

    if (activeTool === 'erase') {
      preDragNotesRef.current = notes;
      didDragMutateRef.current = false;
      const hit = findVisibleNoteAt(x, y, false);
      if (hit && !isNoteLocked(hit.note, layerMap, sections, beatsPerBar)) {
        didDragMutateRef.current = true;
        onChangeNotes((prev) => prev.filter((n) => n.id !== hit.note.id), {
          recordHistory: false,
        });
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(hit.note.id);
          return next;
        });
      }
      gridActionRef.current = {
        type: 'erase',
        startX: x,
        startY: y,
        origScrollX: scrollX,
        origScrollY: scrollY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
      return;
    }

    if (activeTool === 'move') {
      const hit = findVisibleNoteAt(x, y, true);
      if (!hit) {
        setSelectedIds(new Set());
        setSelectedColRange(null);
        return;
      }

      let activeSel = selectedIds;
      if (!selectedIds.has(hit.note.id)) {
        activeSel = new Set([hit.note.id]);
        setSelectedIds(activeSel);
      }

      onAuditionNote(hit.note.midi, hit.note.layerId);

      if (isNoteLocked(hit.note, layerMap, sections, beatsPerBar)) {
        return;
      }

      const origPositions = new Map<string, { startBeat: number; midi: number; duration: number }>();
      for (const n of notes) {
        if (activeSel.has(n.id) && !isNoteLocked(n, layerMap, sections, beatsPerBar)) {
          origPositions.set(n.id, {
            startBeat: n.startBeat,
            midi: n.midi,
            duration: n.duration,
          });
        }
      }
      if (origPositions.size === 0) return;

      preDragNotesRef.current = notes;
      didDragMutateRef.current = false;

      gridActionRef.current = {
        type: hit.onResizeEdge ? 'resize' : 'move',
        noteId: hit.note.id,
        startBeat: rawBeat,
        startMidi: midi,
        startX: x,
        startY: y,
        origScrollX: scrollX,
        origScrollY: scrollY,
        origPositions,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
      return;
    }

    if (activeTool === 'select') {
      if (columnSelectMode) {
        const colStart = Math.max(
          0,
          Math.min(
            totalBeats - snapStep,
            Number((Math.floor(rawBeat / snapStep + 1e-6) * snapStep).toFixed(7)),
          ),
        );
        const colEnd = Math.min(totalBeats, Number((colStart + snapStep).toFixed(7)));
        setColMarquee({ startBeat: colStart, endBeat: colEnd });
        gridActionRef.current = {
          type: 'selectColumns',
          startBeat: colStart,
          startX: x,
          startY: y,
          origScrollX: scrollX,
          origScrollY: scrollY,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
        };
        return;
      }

      setSelectedColRange(null);
      const hit = findVisibleNoteAt(x, y, true);
      if (hit) {
        const mode: SelectSubMode = e.altKey
          ? 'subtract'
          : e.shiftKey
            ? 'add'
            : selectSubMode;
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (mode === 'add') {
            next.add(hit.note.id);
          } else if (mode === 'subtract') {
            next.delete(hit.note.id);
          } else {
            return new Set([hit.note.id]);
          }
          return next;
        });
        onAuditionNote(hit.note.midi, hit.note.layerId);
        return;
      }

      // Start marquee selection
      setMarquee({ x1: x, y1: y, x2: x, y2: y });
      gridActionRef.current = {
        type: 'select',
        startX: x,
        startY: y,
        origScrollX: scrollX,
        origScrollY: scrollY,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };
    }
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x, y });
    }

    // Two-finger pinch zoom & pan
    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const newDistX = Math.max(20, Math.abs(pts[0].x - pts[1].x));
      const newMidX = (pts[0].x + pts[1].x) / 2;
      const newMidY = (pts[0].y + pts[1].y) / 2;

      const scale = newDistX / pinchStateRef.current.distX;
      const nextBw = Math.max(16, Math.min(MAX_BEAT_WIDTH, pinchStateRef.current.beatWidth * scale));
      const dx = newMidX - pinchStateRef.current.midX;
      const dy = newMidY - pinchStateRef.current.midY;

      setBeatWidth(nextBw);
      const clamped = clampScroll(scrollX - dx, scrollY - dy);
      setScrollX(clamped.x);
      setScrollY(clamped.y);
      pinchStateRef.current.midX = newMidX;
      pinchStateRef.current.midY = newMidY;
      return;
    }

    const rawBeat = Math.max(0, (scrollX + x) / beatWidth);
    const row = Math.max(0, Math.min(TOTAL_ROWS - 1, Math.floor((scrollY + y) / ROW_HEIGHT)));
    const midi = MAX_MIDI - row;
    setHoverCell({ midi, beat: rawBeat });

    const action = gridActionRef.current;
    if (!action) return;

    if (action.type === 'pan') {
      const dx = x - action.startX;
      const dy = y - action.startY;
      const clamped = clampScroll(action.origScrollX - dx, action.origScrollY - dy);
      setScrollX(clamped.x);
      setScrollY(clamped.y);
      return;
    }

    if (action.type === 'draw' && action.noteId && action.startBeat !== undefined) {
      const endBeat = Math.max(action.startBeat + snapStep, Math.round(rawBeat / snapStep) * snapStep);
      const dur = Math.max(snapStep, Number((endBeat - action.startBeat).toFixed(7)));
      onChangeNotes(
        (prev) => prev.map((n) => (n.id === action.noteId ? { ...n, duration: dur } : n)),
        { recordHistory: false },
      );
      return;
    }

    if (action.type === 'chord' && action.noteIds && action.startBeat !== undefined) {
      const endBeat = Math.max(action.startBeat + snapStep, Math.round(rawBeat / snapStep) * snapStep);
      const dur = Math.max(snapStep, Number((endBeat - action.startBeat).toFixed(7)));
      const idSet = new Set(action.noteIds);
      onChangeNotes(
        (prev) => prev.map((n) => (idSet.has(n.id) ? { ...n, duration: dur } : n)),
        { recordHistory: false },
      );
      return;
    }

    if (action.type === 'erase') {
      const hit = findVisibleNoteAt(x, y, false);
      if (hit && !isNoteLocked(hit.note, layerMap, sections, beatsPerBar)) {
        didDragMutateRef.current = true;
        onChangeNotes((prev) => prev.filter((n) => n.id !== hit.note.id), {
          recordHistory: false,
        });
      }
      return;
    }

    if (
      action.type === 'move' &&
      action.origPositions &&
      action.startBeat !== undefined &&
      action.startMidi !== undefined
    ) {
      const dBeat = Math.round((rawBeat - action.startBeat) / snapStep) * snapStep;
      const dMidi = midi - action.startMidi;
      if (dBeat !== 0 || dMidi !== 0) {
        didDragMutateRef.current = true;
      }
      onChangeNotes(
        (prev) =>
          prev.map((n) => {
            const orig = action.origPositions?.get(n.id);
            if (!orig) return n;
            return {
              ...n,
              startBeat: Math.max(
                0,
                Math.min(totalBeats - MIN_BEAT_STEP, Number((orig.startBeat + dBeat).toFixed(7))),
              ),
              midi: Math.max(MIN_MIDI, Math.min(MAX_MIDI, orig.midi + dMidi)),
            };
          }),
        { recordHistory: false },
      );
      return;
    }

    if (action.type === 'resize' && action.origPositions && action.startBeat !== undefined) {
      const dBeat = Math.round((rawBeat - action.startBeat) / snapStep) * snapStep;
      if (dBeat !== 0) {
        didDragMutateRef.current = true;
      }
      onChangeNotes(
        (prev) =>
          prev.map((n) => {
            const orig = action.origPositions?.get(n.id);
            if (!orig) return n;
            return {
              ...n,
              duration: Math.max(snapStep, Number((orig.duration + dBeat).toFixed(7))),
            };
          }),
        { recordHistory: false },
      );
      return;
    }

    if (action.type === 'select') {
      setMarquee({ x1: action.startX, y1: action.startY, x2: x, y2: y });
      return;
    }

    if (action.type === 'selectColumns' && action.startBeat !== undefined) {
      const currCol = Math.max(
        0,
        Math.min(
          totalBeats - snapStep,
          Number((Math.floor(rawBeat / snapStep + 1e-6) * snapStep).toFixed(7)),
        ),
      );
      const startBeat = Math.max(0, Math.min(action.startBeat, currCol));
      const endBeat = Math.min(
        totalBeats,
        Number((Math.max(action.startBeat, currCol) + snapStep).toFixed(7)),
      );
      setColMarquee({ startBeat, endBeat });
    }
  };

  const handleGridPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }

    const action = gridActionRef.current;
    if (action?.type === 'selectColumns' && colMarquee) {
      const mode: SelectSubMode = action.altKey
        ? 'subtract'
        : action.shiftKey
          ? 'add'
          : selectSubMode;
      selectColumnRange(colMarquee.startBeat, colMarquee.endBeat, mode);
      setColMarquee(null);
    }

    if (action?.type === 'select' && marquee) {
      const minX = Math.min(marquee.x1, marquee.x2);
      const maxX = Math.max(marquee.x1, marquee.x2);
      const minY = Math.min(marquee.y1, marquee.y2);
      const maxY = Math.max(marquee.y1, marquee.y2);

      const matchedIds = sortedRenderNotes
        .filter((n) => {
          if (!isNoteSelectable(n, layerMap, sections, beatsPerBar)) return false;
          const rect = getNoteVisualRect(n);
          const overlapsX = rect.x + rect.w >= minX && rect.x <= maxX;
          const overlapsY = rect.y + rect.h >= minY && rect.y <= maxY;
          return overlapsX && overlapsY;
        })
        .map((n) => n.id);

      const mode: SelectSubMode = action.altKey
        ? 'subtract'
        : action.shiftKey
          ? 'add'
          : selectSubMode;

      setSelectedIds((prev) => {
        if (mode === 'add') {
          const next = new Set(prev);
          matchedIds.forEach((id) => next.add(id));
          return next;
        }
        if (mode === 'subtract') {
          const next = new Set(prev);
          matchedIds.forEach((id) => next.delete(id));
          return next;
        }
        return new Set(matchedIds);
      });

      setMarquee(null);
    }

    if (preDragNotesRef.current && didDragMutateRef.current) {
      onRecordHistory(preDragNotesRef.current);
    }
    preDragNotesRef.current = null;
    didDragMutateRef.current = false;
    gridActionRef.current = null;
  };

  // Mouse Wheel rules:
  // - Shift + Wheel => Horizontal Scroll
  // - Alt + Wheel => Horizontal Zoom
  // - Wheel => Vertical Scroll
  const handleGridWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;

    if (e.altKey) {
      const zoomFactor = e.deltaY < 0 ? 1.14 : 0.88;
      handleZoom(zoomFactor, cursorX);
      return;
    }

    if (e.shiftKey) {
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      const clamped = clampScroll(scrollX + delta, scrollY);
      setScrollX(clamped.x);
      return;
    }

    const clamped = clampScroll(scrollX + e.deltaX, scrollY + e.deltaY);
    setScrollX(clamped.x);
    setScrollY(clamped.y);
  };

  const activeLayerIndex = layers.findIndex((l) => l.id === activeLayerId);
  const activeLayer = (activeLayerIndex >= 0 ? layers[activeLayerIndex] : layers[0]) ?? undefined;
  const activeLayerShortcut =
    activeLayerIndex >= 0 && activeLayerIndex < 9 ? activeLayerIndex + 1 : null;

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden relative bg-[#0B0E14]">
      {/* Left/Center Piano Roll Area */}
      <div
        ref={containerRef}
        className="flex-1 min-w-0 min-h-0 relative flex flex-col overflow-hidden"
      >
        {/* Fixed Top Timeline Toolbar */}
        <div className="shrink-0 bg-[#131722] border-b border-white/[0.1] px-2.5 py-1.5 z-30 flex flex-wrap items-center justify-between gap-2">
          {/* Left: Note Resolution + Active Layer Dropdown */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="h-8 sm:h-9 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.1] flex items-center gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400">Res</span>
              <select
                value={snapStep}
                onChange={(e) => setSnapStep(parseFloat(e.target.value))}
                aria-label="Note Resolution"
                title="Note Resolution (1 Beat down to 1/128 Beat)"
                className="bg-transparent text-xs font-mono-tabular font-semibold text-amber-300 cursor-pointer focus:outline-none"
              >
                {SNAP_STEPS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-[#131722] text-slate-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {activeLayer && (
              <div ref={layerMenuWrapRef} className="relative">
                <button
                  type="button"
                  aria-expanded={layerMenuOpen}
                  aria-haspopup="listbox"
                  onClick={() => setLayerMenuOpen((o) => !o)}
                  title={
                    activeLayer.muted
                      ? `Select active layer (Currently Muted)${activeLayerShortcut ? ` · Key ${activeLayerShortcut}` : ''}`
                      : `Select active layer${activeLayerShortcut ? ` · Key ${activeLayerShortcut}` : ''} · Press 1–9 to switch layers 1–9`
                  }
                  className={`h-8 sm:h-9 px-2.5 rounded-lg border text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                    layerMenuOpen
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                      : activeLayer.muted
                        ? 'bg-[#1F242E] border-slate-600/50 text-slate-400 hover:text-slate-200'
                        : 'bg-[#0B0E14] border-white/[0.1] text-slate-200 hover:border-white/25'
                  }`}
                >
                  {activeLayerShortcut !== null && (
                    <span className="w-4 h-4 rounded-[3px] bg-white/[0.07] border border-white/[0.12] text-[10px] font-mono-tabular font-semibold text-slate-300 flex items-center justify-center shrink-0">
                      {activeLayerShortcut}
                    </span>
                  )}
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: activeLayer.muted
                        ? activeLayer.locked
                          ? darkenHexColor(MUTED_LAYER_COLOR, 0.25)
                          : MUTED_LAYER_COLOR
                        : activeLayer.locked
                          ? darkenHexColor(activeLayer.color, 0.38)
                          : activeLayer.color,
                    }}
                  />
                  <span className="max-w-[110px] truncate">{activeLayer.name}</span>
                  {activeLayer.hidden && (
                    <SvgEyeOff className="w-3 h-3 text-slate-400 shrink-0" />
                  )}
                  {activeLayer.muted && (
                    <SvgMute className="w-3 h-3 text-rose-400 shrink-0" />
                  )}
                  {activeLayer.locked && (
                    <SvgLock className="w-3 h-3 text-amber-400 shrink-0" />
                  )}
                  <SvgChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                      layerMenuOpen ? 'rotate-180 text-amber-300' : ''
                    }`}
                  />
                </button>

                {layerMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Select Active Layer"
                    className="absolute left-0 top-full mt-1.5 w-[304px] max-w-[calc(100vw-16px)] sm:w-[324px] rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-50 space-y-1"
                  >
                    <div className="px-2 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      <span>Active Layer (Keys 1–9)</span>
                      <span>Hide / Mute / Lock</span>
                    </div>
                    <div className="max-h-[min(260px,50dvh)] overflow-y-auto studio-scroll space-y-1">
                      {layers.map((layer, layerIndex) => {
                        const shortcutKey = layerIndex < 9 ? layerIndex + 1 : null;
                        const isSelected = layer.id === activeLayerId;
                        const isLocked = Boolean(layer.locked);
                        const isHidden = Boolean(layer.hidden);
                        const isMuted = Boolean(layer.muted);
                        const dotColor = isMuted
                          ? MUTED_LAYER_COLOR
                          : isLocked
                            ? darkenHexColor(layer.color, 0.38)
                            : layer.color;
                        return (
                          <div
                            key={layer.id}
                            role="option"
                            aria-selected={isSelected}
                            className={`w-full px-2 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors border ${
                              isSelected
                                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                                : 'border-transparent text-slate-200 hover:bg-white/[0.06]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSelectActiveLayer(layer.id);
                                setLayerMenuOpen(false);
                              }}
                              title={
                                shortcutKey !== null
                                  ? `Select ${layer.name} (Shortcut: ${shortcutKey})`
                                  : `Select ${layer.name} (No keyboard shortcut)`
                              }
                              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer py-0.5"
                            >
                              {shortcutKey !== null ? (
                                <span
                                  className={`w-5 h-5 rounded-[4px] border text-[10px] font-mono-tabular font-semibold flex items-center justify-center shrink-0 ${
                                    isSelected
                                      ? 'bg-amber-400/20 border-amber-300/50 text-amber-200'
                                      : 'bg-[#0B0E14] border-white/[0.12] text-slate-400'
                                  }`}
                                >
                                  {shortcutKey}
                                </span>
                              ) : (
                                <span className="w-5 shrink-0" aria-hidden="true" />
                              )}
                              <span
                                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                  isSelected ? 'ring-2 ring-amber-300/70 ring-offset-1 ring-offset-[#131722]' : ''
                                }`}
                                style={{ backgroundColor: dotColor }}
                              />
                              <span
                                className={`truncate ${
                                  isSelected ? 'font-semibold text-amber-200' : ''
                                } ${isHidden ? 'line-through opacity-65' : ''}`}
                              >
                                {layer.name}
                              </span>
                              {isSelected && (
                                <span className="shrink-0 text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 font-semibold">
                                  Active
                                </span>
                              )}
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={isLocked}
                                aria-label={isHidden ? `Unhide ${layer.name}` : `Hide ${layer.name}`}
                                aria-pressed={isHidden}
                                title={
                                  isLocked
                                    ? 'Unlock layer to change visibility'
                                    : isHidden
                                      ? `Unhide ${layer.name}`
                                      : `Hide ${layer.name}`
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateLayer(layer.id, { hidden: !isHidden });
                                }}
                                className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                  isHidden
                                    ? 'bg-slate-700/80 border-slate-500/50 text-slate-200 hover:bg-slate-600/80'
                                    : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white hover:border-white/25'
                                }`}
                              >
                                {isHidden ? (
                                  <SvgEyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <SvgEye className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={isLocked}
                                aria-label={isMuted ? `Unmute ${layer.name}` : `Mute ${layer.name}`}
                                aria-pressed={isMuted}
                                title={
                                  isLocked
                                    ? 'Unlock layer to change mute'
                                    : isMuted
                                      ? `Unmute ${layer.name}`
                                      : `Mute ${layer.name}`
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateLayer(layer.id, { muted: !isMuted });
                                }}
                                className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                  isMuted
                                    ? 'bg-rose-500/20 border-rose-500/45 text-rose-300 hover:bg-rose-500/30'
                                    : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white hover:border-white/25'
                                }`}
                              >
                                {isMuted ? (
                                  <SvgMute className="w-3.5 h-3.5" />
                                ) : (
                                  <SvgVolume className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                aria-label={isLocked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                                aria-pressed={isLocked}
                                title={isLocked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateLayer(layer.id, { locked: !isLocked });
                                }}
                                className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                                  isLocked
                                    ? 'bg-amber-500/20 border-amber-500/45 text-amber-300 hover:bg-amber-500/30'
                                    : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white hover:border-white/25'
                                }`}
                              >
                                {isLocked ? (
                                  <SvgLock className="w-3.5 h-3.5" />
                                ) : (
                                  <SvgUnlock className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Tool Bar (includes Inspector at furthest right inside toolbar) */}
          <div className="flex flex-wrap items-center justify-end gap-1.5 ml-auto max-w-full">
            <TimelineFloatingToolbar
              activeTool={activeTool}
              onChangeTool={handleChangeTool}
              selectSubMode={selectSubMode}
              onChangeSelectSubMode={setSelectSubMode}
              columnSelectMode={columnSelectMode}
              onToggleColumnSelectMode={(next) =>
                setColumnSelectMode((prev) => (next !== undefined ? next : !prev))
              }
              selectedColRange={selectedColRange}
              onSelectAll={handleSelectAll}
              onSelectColumnAtRuler={handleSelectColumnAtRuler}
              onSelectBeforeRuler={handleSelectBeforeRuler}
              onSelectAfterRuler={handleSelectAfterRuler}
              onSelectInsideIsolation={handleSelectInsideIsolation}
              onSelectOutsideIsolation={handleSelectOutsideIsolation}
              onClearSelection={() => {
                setSelectedIds(new Set());
                setSelectedColRange(null);
              }}
              rulerBeat={rulerBeat}
              totalBeats={totalBeats}
              isolation={isolation}
              onUpdateIsolation={onUpdateIsolation}
              isolationMinBeat={isolationMinBeat}
              isolationMaxBeat={isolationMaxBeat}
              onOpenDeleteColumn={handleOpenDeleteColumn}
              onOpenTimeScale={() => setTimeScaleModalOpen(true)}
              onZoomIn={() => handleZoom(1.25)}
              onZoomOut={() => handleZoom(0.8)}
              onCopy={handleCopy}
              onPaste={handlePaste}
              hasSelection={selectedIds.size > 0}
              hasClipboard={clipboard.length > 0}
              layers={layers}
              activeLayerId={activeLayerId}
              onCopySelectedToLayer={handleCopySelectedToLayer}
              onTransposeOctave={handleTransposeOctave}
              onMoveSelectedByBar={handleMoveSelectedByBar}
              onDeleteSelected={handleDeleteSelected}
              onUndo={onUndo}
              onRedo={onRedo}
              canUndo={canUndo}
              canRedo={canRedo}
              inspectorOpen={inspectorOpen}
              onToggleInspector={() => setInspectorOpen((v) => !v)}
            />
          </div>
        </div>

        {/* Top Row: Corner Header + Frozen Bar & Beat Indicator */}
        <div className="flex shrink-0" style={{ height: RULER_HEIGHT }}>
          {/* Top-Left Corner Header */}
          <div
            className="shrink-0 bg-[#131722] border-r border-b border-white/[0.1] flex flex-col overflow-hidden select-none"
            style={{ width: labelWidth, height: RULER_HEIGHT }}
          >
            <div className="h-[16px] bg-[#0E121B] border-b border-white/[0.06] flex items-center justify-center">
              <span className="text-[9px] font-semibold tracking-wider uppercase text-slate-500">
                Sec
              </span>
            </div>
            <div className="flex-1 flex items-center justify-center px-1">
              <span className="text-[10px] font-mono-tabular font-semibold text-slate-400 truncate">
                {hoverCell.midi !== null ? midiToEnharmonicNoteName(hoverCell.midi) : 'Pitch'}
              </span>
            </div>
          </div>

          {/* Frozen Top Beat & Bar Ruler Canvas */}
          <canvas
            ref={rulerCanvasRef}
            onPointerDown={handleRulerPointerDown}
            onPointerMove={handleRulerPointerMove}
            onPointerUp={handleRulerPointerUp}
            onPointerCancel={handleRulerPointerUp}
            className="flex-1 min-w-0 h-full touch-canvas cursor-pointer block"
          />
        </div>

        {/* Middle Row: Frozen Left Piano Keys + Main Note Graph Canvas */}
        <div
          ref={noteViewportRef}
          className="flex-1 min-h-0 flex overflow-hidden relative"
        >
          {/* Frozen Left Note Labels */}
          <canvas
            ref={keysCanvasRef}
            style={{ width: labelWidth }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              keysPressedRef.current = true;
              auditionKeyFromY(e.clientY, e.currentTarget);
            }}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const y = e.clientY - rect.top;
              const row = Math.max(0, Math.min(TOTAL_ROWS - 1, Math.floor((scrollY + y) / ROW_HEIGHT)));
              setHoverCell((prev) => ({ ...prev, midi: MAX_MIDI - row }));
              if (keysPressedRef.current) {
                auditionKeyFromY(e.clientY, e.currentTarget);
              }
            }}
            onPointerUp={() => {
              keysPressedRef.current = false;
              lastAuditionedKeyRef.current = null;
            }}
            onPointerLeave={() => {
              keysPressedRef.current = false;
              lastAuditionedKeyRef.current = null;
              setHoverCell((prev) => ({ ...prev, midi: null }));
            }}
            onWheel={(e) => {
              e.preventDefault();
              const clamped = clampScroll(scrollX, scrollY + e.deltaY);
              setScrollY(clamped.y);
            }}
            className="shrink-0 h-full touch-canvas cursor-pointer block"
          />

          {/* Main Interactive Note Graph Canvas */}
          <canvas
            ref={gridCanvasRef}
            onPointerDown={handleGridPointerDown}
            onPointerMove={handleGridPointerMove}
            onPointerUp={handleGridPointerUp}
            onPointerCancel={handleGridPointerUp}
            onPointerLeave={() => setHoverCell({ midi: null, beat: null })}
            onWheel={handleGridWheel}
            className={`flex-1 min-w-0 h-full touch-canvas block ${
              activeTool === 'pan'
                ? 'cursor-grab active:cursor-grabbing'
                : activeTool === 'erase'
                  ? 'cursor-crosshair'
                  : 'cursor-crosshair'
            }`}
          />
        </div>

        {/* Synchronized Graphs Panel Below Note Graph */}
        <TimelineVolumePanel
          layers={layers}
          sections={sections}
          activeLayerId={activeLayerId}
          bars={bars}
          bpm={bpm}
          beatsPerBar={beatsPerBar}
          beatWidth={beatWidth}
          scrollX={scrollX}
          labelWidth={labelWidth}
          gridWidth={Math.max(100, viewportSize.width - labelWidth)}
          snapStep={snapStep}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          isolation={isolation}
          speedEnvelope={speedEnvelope}
          onChangeBpm={onChangeBpm}
          onChangeSpeedEnvelope={onChangeSpeedEnvelope}
          onPanHorizontal={(nextX) => setScrollX(clampScroll(nextX, scrollY).x)}
          onZoomHorizontal={(factor, anchorX) => handleZoom(factor, anchorX)}
          onUpdateLayer={onUpdateLayer}
          onUpdateSection={onUpdateSection}
          initialCollapsed={volumeViewState.collapsed}
          initialTab={volumeViewState.activeTab}
          initialTool={volumeViewState.tool}
          onVolumeViewStateChange={setVolumeViewState}
        />
      </div>

      {/* Collapsible Right Inspector Sidebar */}
      <TimelineInspector
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        activeTool={activeTool}
        selectedNotes={selectedNotes}
        onUpdateSelectedNotes={handleUpdateSelectedNotes}
        onTransposeOctave={handleTransposeOctave}
        onMoveSelectedByBar={handleMoveSelectedByBar}
        onDeleteSelectedNotes={handleDeleteSelected}
        layers={layers}
        sections={sections}
        bars={bars}
        beatsPerBar={beatsPerBar}
        chordKeyRoot={chordKeyRoot}
        onChangeChordKeyRoot={handleChangeChordKeyRoot}
        chordScaleId={chordScaleId}
        onChangeChordScaleId={handleChangeChordScaleId}
        selectedChordId={selectedChordId}
        onSelectChordId={setSelectedChordId}
        chordInversion={chordInversion}
        onChangeChordInversion={setChordInversion}
        onAuditionChord={(midis) => {
          for (const m of midis) {
            onAuditionNote(m, activeLayerId);
          }
        }}
      />

      <TimelineTimeScaleModal
        isOpen={timeScaleModalOpen}
        onClose={() => setTimeScaleModalOpen(false)}
        currentBpm={bpm}
        bars={bars}
        beatsPerBar={beatsPerBar}
        notes={notes}
        layerCount={layers.length}
        currentSnapStep={snapStep}
        onApplyScale={(factor, options) => {
          onTimeScaleProject(factor, options);
          if (options.scaleStructure) {
            setScrollX((prev) => Math.max(0, prev * factor));
          }
        }}
      />

      {deleteColOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-col-title"
          onClick={() => setDeleteColOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#131722] border border-white/[0.12] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <SvgDeleteColumn className="w-4 h-4 text-rose-400" />
                <h2 id="delete-col-title" className="text-sm font-semibold text-slate-100">
                  Delete Selected Column
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDeleteColOpen(false)}
                aria-label="Close Delete Column dialog"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <SvgClose className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Column Beat Range</span>
                  <span className="font-mono-tabular text-amber-300">
                    Span: {deleteColPreview.span} beat{deleteColPreview.span === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">From Beat</span>
                    <input
                      type="number"
                      min={0}
                      max={totalBeats}
                      step={snapStep}
                      value={deleteColStart}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isNaN(v) && v >= 0) {
                          setDeleteColStart(v);
                          if (deleteColEnd <= v) {
                            setDeleteColEnd(Math.min(totalBeats, Number((v + snapStep).toFixed(7))));
                          }
                        }
                      }}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-slate-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-slate-400 block">To Beat</span>
                    <input
                      type="number"
                      min={MIN_BEAT_STEP}
                      max={totalBeats}
                      step={snapStep}
                      value={deleteColEnd}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isNaN(v) && v > deleteColStart) {
                          setDeleteColEnd(Math.min(totalBeats, v));
                        }
                      }}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-slate-100"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {selectedNotes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const minStart = Math.min(...selectedNotes.map((n) => n.startBeat));
                        const maxEnd = Math.max(...selectedNotes.map((n) => n.startBeat + n.duration));
                        const cs = Math.max(0, Number((Math.floor(minStart / snapStep + 1e-6) * snapStep).toFixed(7)));
                        const ce = Math.max(Number((cs + snapStep).toFixed(7)), Math.min(totalBeats, Number((Math.ceil(maxEnd / snapStep - 1e-6) * snapStep).toFixed(7))));
                        setDeleteColStart(cs);
                        setDeleteColEnd(ce);
                      }}
                      className="h-7 px-2 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-[11px] text-sky-300 cursor-pointer"
                    >
                      Selected Span
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const cs = Math.max(0, Math.min(totalBeats - snapStep, Number((Math.floor(rulerBeat / snapStep + 1e-6) * snapStep).toFixed(7))));
                      setDeleteColStart(cs);
                      setDeleteColEnd(Math.min(totalBeats, Number((cs + snapStep).toFixed(7))));
                    }}
                    className="h-7 px-2 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer"
                  >
                    Snap at Ruler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cs = Math.max(0, Math.floor(rulerBeat));
                      setDeleteColStart(cs);
                      setDeleteColEnd(Math.min(totalBeats, cs + 1));
                    }}
                    className="h-7 px-2 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer"
                  >
                    1 Beat at Ruler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cs = Math.max(0, Math.floor(rulerBeat / beatsPerBar) * beatsPerBar);
                      setDeleteColStart(cs);
                      setDeleteColEnd(Math.min(totalBeats, cs + beatsPerBar));
                    }}
                    className="h-7 px-2 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer"
                  >
                    1 Bar at Ruler
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteColActiveLayerOnly}
                  onChange={(e) => setDeleteColActiveLayerOnly(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
                <span>Active layer only ({activeLayer?.name ?? 'Current Layer'})</span>
              </label>

              <div className="bg-[#0B0E14] rounded-xl p-3 border border-white/[0.07] space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Notes inside column to delete:</span>
                  <span className="font-mono-tabular font-semibold text-rose-300">
                    {deleteColPreview.deleteCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Succeeding notes available to shift left:</span>
                  <span className="font-mono-tabular font-semibold text-amber-300">
                    {deleteColPreview.shiftCount}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleConfirmDeleteColumn(false)}
                  className="h-10 px-3 rounded-xl bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.1] text-xs font-semibold text-slate-100 cursor-pointer transition-colors"
                >
                  Delete Notes Only
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmDeleteColumn(true)}
                  className="h-10 px-3 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-semibold cursor-pointer transition-colors"
                >
                  Delete &amp; Move Succeeding
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
