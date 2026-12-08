import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  darkenHexColor,
  isNoteLocked,
  isNoteSelectable,
  midiToNoteName,
} from '../constants/audioCatalog';
import type { Layer, NoteItem, ProjectData } from '../types/music';
import {
  AccidentalChoice,
  ClefMode,
  KEY_SIGNATURES,
  NoteDurationValue,
} from '../utils/musicNotation';
import { exportSvgSheetsToPdf } from '../utils/pdfExporter';
import { getProjectViewMemory, setProjectViewMemory } from '../utils/viewMemory';
import {
  SvgChevronDown,
  SvgClear,
  SvgDownload,
  SvgDraw,
  SvgErase,
  SvgLock,
  SvgMute,
  SvgSelect,
  SvgVolume,
} from './Icons';
import {
  EngravedSheetSvg,
  LayerSheetPage,
  SheetTool,
  resolveBarsPerRow,
  resolveLayerClefMode,
} from './LayerSheetPage';

interface MusicSheetViewProps {
  project: ProjectData;
  activeLayerId: string;
  onChangeNotes: (updater: (prev: NoteItem[]) => NoteItem[]) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  onSetRulerBeat: (beat: number) => void;
  onAuditionNote: (midi: number, layerId?: string) => void;
  followCurrentNote: boolean;
  onToggleFollowCurrentNote: () => void;
}

const DURATION_OPTIONS: Array<{ val: NoteDurationValue; label: string; title: string }> = [
  { val: 4, label: '1/1', title: 'Whole Note' },
  { val: 2, label: '1/2', title: 'Half Note' },
  { val: 1, label: '1/4', title: 'Quarter Note' },
  { val: 0.5, label: '1/8', title: 'Eighth Note' },
  { val: 0.25, label: '1/16', title: 'Sixteenth Note' },
  { val: 0.125, label: '1/32', title: 'Thirty-Second Note' },
];

export const MusicSheetView: React.FC<MusicSheetViewProps> = ({
  project,
  activeLayerId,
  onChangeNotes,
  onUpdateLayer,
  rulerBeat,
  playheadBeat,
  isPlaying,
  onSetRulerBeat,
  onAuditionNote,
  followCurrentNote,
  onToggleFollowCurrentNote,
}) => {
  const savedMemory = useMemo(() => getProjectViewMemory(project.id).sheet, [project.id]);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const scrollTopRef = useRef<number>(savedMemory?.scrollTop ?? 0);
  const restoredScrollRef = useRef<boolean>(false);
  const pdfExportWrapRef = useRef<HTMLDivElement | null>(null);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const layersMenuRef = useRef<HTMLDivElement | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(960);
  const [defaultClefMode, setDefaultClefMode] = useState<ClefMode>(
    () => savedMemory?.defaultClefMode ?? 'grand',
  );
  const [layerClefOverrides, setLayerClefOverrides] = useState<Record<string, ClefMode | 'inherit'>>(
    () => savedMemory?.layerClefOverrides ?? {},
  );
  const [keyFifths, setKeyFifths] = useState<number>(() => savedMemory?.keyFifths ?? 0);
  const [selectedSheetLayerId, setSelectedSheetLayerId] = useState<string>(
    () => savedMemory?.selectedSheetLayerId ?? 'all',
  );
  const [paperTheme, setPaperTheme] = useState<'paper' | 'dark'>(
    () => savedMemory?.paperTheme ?? 'paper',
  );
  const [tool, setTool] = useState<SheetTool>(() => savedMemory?.tool ?? 'insert');
  const [insertDuration, setInsertDuration] = useState<NoteDurationValue>(
    () => savedMemory?.insertDuration ?? 1,
  );
  const [accidentalChoice, setAccidentalChoice] = useState<AccidentalChoice>(
    () => savedMemory?.accidentalChoice ?? 'auto',
  );
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [barsPerRowOverride, setBarsPerRowOverride] = useState<number | 'auto'>(
    () => savedMemory?.barsPerRowOverride ?? 'auto',
  );
  const [exportingAllPdf, setExportingAllPdf] = useState(false);

  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [layersMenuOpen, setLayersMenuOpen] = useState(false);

  const persistSheetMemory = useCallback(
    (scrollTopVal: number) => {
      setProjectViewMemory(project.id, 'sheet', {
        scrollTop: scrollTopVal,
        defaultClefMode,
        layerClefOverrides,
        keyFifths,
        selectedSheetLayerId,
        paperTheme,
        tool,
        insertDuration,
        accidentalChoice,
        barsPerRowOverride,
        followCurrentNote,
      });
    },
    [
      accidentalChoice,
      barsPerRowOverride,
      defaultClefMode,
      followCurrentNote,
      insertDuration,
      keyFifths,
      layerClefOverrides,
      paperTheme,
      project.id,
      selectedSheetLayerId,
      tool,
    ],
  );

  useLayoutEffect(() => {
    const targetTop = savedMemory?.scrollTop ?? 0;
    const applyRestore = () => {
      const el = scrollWrapRef.current;
      if (el && targetTop > 0) {
        el.scrollTop = targetTop;
      }
      restoredScrollRef.current = true;
    };
    applyRestore();
    const raf = requestAnimationFrame(applyRestore);
    return () => cancelAnimationFrame(raf);
  }, [savedMemory]);

  useEffect(() => {
    persistSheetMemory(scrollTopRef.current);
  }, [persistSheetMemory]);

  useEffect(() => {
    return () => {
      persistSheetMemory(scrollTopRef.current);
    };
  }, [persistSheetMemory]);

  const totalBars = Math.max(1, Math.ceil(project.bars));
  const onScreenSvgWidth = Math.max(320, Math.min(1160, containerWidth - 28));
  const onScreenBarsPerRow = resolveBarsPerRow(barsPerRowOverride, onScreenSvgWidth);
  const pdfBarsPerRow = totalBars > 4 ? 4 : onScreenBarsPerRow;
  const pdfSvgWidth = totalBars > 4 ? 1120 : Math.max(760, onScreenSvgWidth);

  const handleExportAllPdf = async () => {
    if (exportingAllPdf || sheetsToRender.length === 0) return;
    setExportingAllPdf(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      const svgs = pdfExportWrapRef.current
        ? Array.from(
            pdfExportWrapRef.current.querySelectorAll<SVGSVGElement>('svg[data-pdf-export-svg="true"]'),
          )
        : [];
      if (svgs.length === 0) return;
      const safeSong = (project.name || 'score').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
      const suffix = selectedSheetLayerId === 'all' ? 'all_sheets' : 'sheet';
      await exportSvgSheetsToPdf(svgs, `${safeSong}_${suffix}.pdf`);
    } finally {
      setExportingAllPdf(false);
    }
  };

  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(Math.max(320, entry.contentRect.width));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Outside click / Escape closes dropdown menus
  useEffect(() => {
    if (!toolsMenuOpen && !layersMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (toolsMenuOpen && toolsMenuRef.current && !toolsMenuRef.current.contains(target)) {
        setToolsMenuOpen(false);
      }
      if (layersMenuOpen && layersMenuRef.current && !layersMenuRef.current.contains(target)) {
        setLayersMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsMenuOpen(false);
        setLayersMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toolsMenuOpen, layersMenuOpen]);

  const visibleLayers = useMemo(
    () => project.layers.filter((l) => !l.hidden),
    [project.layers],
  );

  // If the currently focused sheet layer is hidden or deleted, revert to 'all'
  useEffect(() => {
    if (
      selectedSheetLayerId !== 'all' &&
      !visibleLayers.some((l) => l.id === selectedSheetLayerId)
    ) {
      setSelectedSheetLayerId('all');
    }
  }, [selectedSheetLayerId, visibleLayers]);

  const sheetsToRender = useMemo(() => {
    if (selectedSheetLayerId === 'all') return visibleLayers;
    return visibleLayers.filter((l) => l.id === selectedSheetLayerId);
  }, [selectedSheetLayerId, visibleLayers]);

  const preferredFollowLayerId = useMemo(() => {
    if (sheetsToRender.length === 0) return null;
    if (selectedSheetLayerId !== 'all') return sheetsToRender[0].id;
    const activeVisible = sheetsToRender.find((l) => l.id === activeLayerId && !l.muted);
    if (activeVisible) return activeVisible.id;
    return sheetsToRender.find((l) => !l.muted)?.id ?? sheetsToRender[0].id;
  }, [activeLayerId, selectedSheetLayerId, sheetsToRender]);

  // Keyboard shortcut (F) to toggle Follow Current Note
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
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        onToggleFollowCurrentNote();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onToggleFollowCurrentNote]);

  // Smoothly follow the currently playing system & note in the score viewport
  const lastFollowSysKeyRef = useRef<string | null>(null);
  const wasFollowingActiveRef = useRef<boolean>(false);
  const lastAutoScrollAtRef = useRef<number>(0);

  useEffect(() => {
    if (!isPlaying || !followCurrentNote || !preferredFollowLayerId) {
      wasFollowingActiveRef.current = false;
      lastFollowSysKeyRef.current = null;
      return;
    }

    const wrap = scrollWrapRef.current;
    if (!wrap) return;

    const targetEl = wrap.querySelector<SVGLineElement>(
      `[data-sheet-playhead="true"][data-sheet-layer-id="${preferredFollowLayerId}"]`,
    );
    if (!targetEl) return;

    const sysKey = `${preferredFollowLayerId}_${targetEl.dataset.sheetSystemIdx ?? ''}`;
    const sysChanged = lastFollowSysKeyRef.current !== sysKey;
    const justActivated = !wasFollowingActiveRef.current;

    const wrapRect = wrap.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    const isOutOfView =
      targetRect.top < wrapRect.top + 18 ||
      targetRect.bottom > wrapRect.bottom - 18;

    const now = performance.now();
    const cooldownElapsed = now - lastAutoScrollAtRef.current > 450;

    if (justActivated || sysChanged || (isOutOfView && cooldownElapsed)) {
      const desiredOffsetInWrap =
        targetRect.height > wrap.clientHeight * 0.65
          ? Math.max(12, (wrap.clientHeight - targetRect.height) / 2)
          : Math.max(16, Math.min(wrap.clientHeight * 0.24, 140));
      const deltaY = targetRect.top - wrapRect.top - desiredOffsetInWrap;
      const nextTop = Math.max(
        0,
        Math.min(wrap.scrollHeight - wrap.clientHeight, wrap.scrollTop + deltaY),
      );
      if (Math.abs(nextTop - wrap.scrollTop) > 6) {
        wrap.scrollTo({ top: nextTop, behavior: 'smooth' });
        lastAutoScrollAtRef.current = now;
      }

      const hScroller = targetEl.closest('.overflow-x-auto') as HTMLElement | null;
      if (hScroller && hScroller.scrollWidth > hScroller.clientWidth + 4) {
        const hRect = hScroller.getBoundingClientRect();
        if (targetRect.left < hRect.left + 24 || targetRect.right > hRect.right - 24) {
          const deltaX = targetRect.left - hRect.left - hScroller.clientWidth * 0.35;
          const nextLeft = Math.max(
            0,
            Math.min(hScroller.scrollWidth - hScroller.clientWidth, hScroller.scrollLeft + deltaX),
          );
          hScroller.scrollTo({ left: nextLeft, behavior: 'smooth' });
        }
      }

      lastFollowSysKeyRef.current = sysKey;
      wasFollowingActiveRef.current = true;
    }
  }, [isPlaying, followCurrentNote, playheadBeat, preferredFollowLayerId, barsPerRowOverride, containerWidth]);

  const layerMap = useMemo(
    () => new Map(project.layers.map((l) => [l.id, l])),
    [project.layers],
  );

  const selectedNote = useMemo(
    () => project.notes.find((n) => n.id === selectedNoteId) ?? null,
    [project.notes, selectedNoteId],
  );

  useEffect(() => {
    if (!selectedNoteId) return;
    if (
      !selectedNote ||
      !isNoteSelectable(selectedNote, layerMap, project.sections, project.beatsPerBar)
    ) {
      setSelectedNoteId(null);
    }
  }, [selectedNoteId, selectedNote, layerMap, project.sections, project.beatsPerBar]);

  const selectedNoteLayer = useMemo(
    () => (selectedNote ? layerMap.get(selectedNote.layerId) ?? null : null),
    [layerMap, selectedNote],
  );

  const selectedNoteLocked = useMemo(
    () =>
      selectedNote
        ? isNoteLocked(selectedNote, layerMap, project.sections, project.beatsPerBar)
        : false,
    [selectedNote, layerMap, project.sections, project.beatsPerBar],
  );

  const activeDurationLabel =
    DURATION_OPTIONS.find((d) => d.val === insertDuration)?.label ?? '1/4';
  const activeToolLabel = tool === 'select' ? 'Select' : tool === 'insert' ? 'Write' : 'Erase';
  const selectedLayerObj =
    selectedSheetLayerId === 'all' ? null : layerMap.get(selectedSheetLayerId) ?? null;
  const mutedVisibleCount = visibleLayers.filter((l) => l.muted).length;
  const unlockedLayers = project.layers.filter((l) => !l.locked);
  const unlockedMutedCount = unlockedLayers.filter((l) => l.muted).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0B0E14] overflow-hidden">
      {/* Compact Music Sheet Bar with Grouped Dropdown Menus */}
      <div className="shrink-0 bg-[#131722] border-b border-white/[0.08] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 relative z-20">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Grouped Editing Tools Dropdown */}
          <div ref={toolsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setToolsMenuOpen((v) => !v);
                setLayersMenuOpen(false);
              }}
              aria-expanded={toolsMenuOpen}
              aria-haspopup="true"
              className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                toolsMenuOpen
                  ? 'bg-[#1A202E] border-amber-500/60 text-white'
                  : 'bg-[#0B0E14] hover:bg-[#1A202E] border-white/[0.1] text-slate-200'
              }`}
            >
              {tool === 'select' ? (
                <SvgSelect className="w-3.5 h-3.5 text-amber-400" />
              ) : tool === 'insert' ? (
                <SvgDraw className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <SvgErase className="w-3.5 h-3.5 text-rose-400" />
              )}
              <span>Editing Tools</span>
              <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[10px] font-mono-tabular text-amber-300">
                {activeToolLabel} · {activeDurationLabel}
              </span>
              <SvgChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  toolsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {toolsMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-[310px] sm:w-[350px] max-w-[calc(100vw-24px)] max-h-[65dvh] overflow-y-auto studio-scroll rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-3 space-y-3 z-40">
                {/* Mode */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Tool Mode
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTool('select')}
                      className={`h-9 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                        tool === 'select'
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-[#0B0E14] border border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      <SvgSelect className="w-3.5 h-3.5" />
                      <span>Select</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTool('insert')}
                      className={`h-9 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                        tool === 'insert'
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-[#0B0E14] border border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      <SvgDraw className="w-3.5 h-3.5" />
                      <span>Write</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTool('erase')}
                      className={`h-9 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                        tool === 'erase'
                          ? 'bg-rose-500 text-slate-950 font-semibold'
                          : 'bg-[#0B0E14] border border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      <SvgErase className="w-3.5 h-3.5" />
                      <span>Erase</span>
                    </button>
                  </div>
                </div>

                {/* Note Duration */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Note Duration
                  </span>
                  <div className="grid grid-cols-6 gap-1">
                    {DURATION_OPTIONS.map((d) => (
                      <button
                        key={d.val}
                        type="button"
                        title={d.title}
                        onClick={() => {
                          setInsertDuration(d.val);
                          if (tool === 'select' && selectedNote && !selectedNoteLocked) {
                            onChangeNotes((prev) =>
                              prev.map((n) =>
                                n.id === selectedNote.id ? { ...n, duration: d.val } : n,
                              ),
                            );
                          }
                        }}
                        className={`h-8 rounded-md text-xs font-mono-tabular cursor-pointer ${
                          insertDuration === d.val
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'bg-[#0B0E14] border border-white/[0.08] text-slate-300 hover:text-white'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Accidental */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Accidental
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { val: 'auto', label: 'Key' },
                        { val: 'natural', label: '♮ Nat' },
                        { val: 'sharp', label: '♯ Sharp' },
                        { val: 'flat', label: '♭ Flat' },
                      ] as Array<{ val: AccidentalChoice; label: string }>
                    ).map((acc) => (
                      <button
                        key={acc.val}
                        type="button"
                        onClick={() => setAccidentalChoice(acc.val)}
                        className={`h-8 rounded-md text-xs font-medium cursor-pointer ${
                          accidentalChoice === acc.val
                            ? 'bg-[#232B3E] text-amber-300 border border-amber-500/45'
                            : 'bg-[#0B0E14] border border-white/[0.08] text-slate-300 hover:text-white'
                        }`}
                      >
                        {acc.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Clef, Key Signature, Measures/Row, Paper Theme */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.08]">
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">Clef Mode</span>
                    <select
                      value={defaultClefMode}
                      onChange={(e) => setDefaultClefMode(e.target.value as ClefMode)}
                      aria-label="Default Clef Mode"
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-200 cursor-pointer"
                    >
                      <option value="grand">Smart / Grand</option>
                      <option value="treble">All Treble Clef</option>
                      <option value="bass">All Bass Clef</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">Key Signature</span>
                    <select
                      value={keyFifths}
                      onChange={(e) => setKeyFifths(parseInt(e.target.value, 10))}
                      aria-label="Key Signature"
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-200 cursor-pointer"
                    >
                      {KEY_SIGNATURES.map((k) => (
                        <option key={k.id} value={k.fifths}>
                          {k.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">Bars per Row</span>
                    <select
                      value={barsPerRowOverride}
                      onChange={(e) =>
                        setBarsPerRowOverride(
                          e.target.value === 'auto' ? 'auto' : parseInt(e.target.value, 10),
                        )
                      }
                      aria-label="Measures per system"
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-200 cursor-pointer"
                    >
                      <option value="auto">Auto</option>
                      <option value="1">1 Bar/Row</option>
                      <option value="2">2 Bars/Row</option>
                      <option value="3">3 Bars/Row</option>
                      <option value="4">4 Bars/Row</option>
                    </select>
                  </label>

                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 block">Score Theme</span>
                    <button
                      type="button"
                      onClick={() => setPaperTheme((t) => (t === 'paper' ? 'dark' : 'paper'))}
                      className="w-full h-8 px-2.5 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer"
                    >
                      {paperTheme === 'paper' ? 'Paper Score' : 'Dark Score'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Grouped Layers Dropdown with Mute Control */}
          <div ref={layersMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setLayersMenuOpen((v) => !v);
                setToolsMenuOpen(false);
              }}
              aria-expanded={layersMenuOpen}
              aria-haspopup="true"
              className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                layersMenuOpen
                  ? 'bg-[#1A202E] border-amber-500/60 text-white'
                  : 'bg-[#0B0E14] hover:bg-[#1A202E] border-white/[0.1] text-slate-200'
              }`}
            >
              {selectedLayerObj ? (
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: selectedLayerObj.muted
                      ? '#4B5563'
                      : selectedLayerObj.color,
                  }}
                />
              ) : (
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
              )}
              <span className="max-w-[140px] truncate">
                {selectedLayerObj ? selectedLayerObj.name : `All Sheets (${visibleLayers.length})`}
              </span>
              {mutedVisibleCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-[10px] font-mono-tabular text-rose-300">
                  {mutedVisibleCount} muted
                </span>
              )}
              <SvgChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  layersMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {layersMenuOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-[290px] sm:w-[320px] max-w-[calc(100vw-24px)] rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl overflow-hidden z-40">
                <div className="px-3 py-2 border-b border-white/[0.08] bg-[#0F131D] flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Sheet Layers &amp; Mute
                  </span>
                  {unlockedLayers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const shouldMuteAll = unlockedMutedCount < unlockedLayers.length;
                        for (const layer of unlockedLayers) {
                          if (Boolean(layer.muted) !== shouldMuteAll) {
                            onUpdateLayer(layer.id, { muted: shouldMuteAll });
                          }
                        }
                      }}
                      className="text-[11px] font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      {unlockedMutedCount < unlockedLayers.length ? 'Mute All' : 'Unmute All'}
                    </button>
                  )}
                </div>

                <div className="p-2 space-y-1.5 max-h-[min(288px,50dvh)] overflow-y-auto studio-scroll">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSheetLayerId('all');
                      setLayersMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-xs font-medium text-left flex items-center justify-between cursor-pointer transition-colors ${
                      selectedSheetLayerId === 'all'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-[#0B0E14] hover:bg-[#1A202E] text-slate-200 border border-white/[0.06]'
                    }`}
                  >
                    <span>All Active Sheets</span>
                    <span className="text-[11px] font-mono-tabular opacity-80">
                      {visibleLayers.length}
                    </span>
                  </button>

                  {visibleLayers.map((layer) => {
                    const active = selectedSheetLayerId === layer.id;
                    const isMuted = Boolean(layer.muted);
                    const isLocked = Boolean(layer.locked);
                    return (
                      <div
                        key={layer.id}
                        className={`flex items-center gap-1.5 p-1.5 rounded-lg border transition-colors ${
                          isMuted
                            ? 'bg-[#171B24] border-slate-600/45'
                            : active
                              ? 'bg-[#1A202E] border-amber-500/60'
                              : 'bg-[#0B0E14] border-white/[0.07]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSheetLayerId(layer.id);
                            setLayersMenuOpen(false);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2 px-1.5 py-1 text-left cursor-pointer"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: isMuted
                                ? '#4B5563'
                                : isLocked
                                  ? darkenHexColor(layer.color, 0.38)
                                  : layer.color,
                            }}
                          />
                          <span
                            className={`text-xs font-medium truncate ${
                              isMuted ? 'text-slate-400' : 'text-slate-100'
                            }`}
                          >
                            {layer.name}
                          </span>
                          {isLocked && <SvgLock className="w-3 h-3 text-amber-400 shrink-0" />}
                        </button>

                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => onUpdateLayer(layer.id, { muted: !isMuted })}
                          aria-pressed={isMuted}
                          title={
                            isLocked
                              ? 'Unlock layer to mute/unmute'
                              : isMuted
                                ? `Unmute ${layer.name}`
                                : `Mute ${layer.name}`
                          }
                          className={`h-7 px-2 rounded-md border text-[11px] font-medium flex items-center gap-1 shrink-0 disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors ${
                            isMuted
                              ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                              : 'bg-[#131722] hover:bg-[#232B3E] border-white/[0.08] text-slate-300 hover:text-white'
                          }`}
                        >
                          {isMuted ? (
                            <SvgMute className="w-3.5 h-3.5" />
                          ) : (
                            <SvgVolume className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>{isMuted ? 'Muted' : 'On'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Action: Export A4 PDF */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportAllPdf()}
            disabled={exportingAllPdf || sheetsToRender.length === 0}
            title="Export A4 PDF (whole rows, auto-paginated across A4 pages)"
            className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <SvgDownload className="w-4 h-4" />
            <span>{exportingAllPdf ? 'Exporting...' : 'Export PDF (A4)'}</span>
          </button>
        </div>
      </div>

      {/* Selected Note Floating Edit Strip */}
      {selectedNote && (
        <div className="shrink-0 bg-[#1A202E] border-b border-white/[0.08] px-3 sm:px-4 py-1.5 flex items-center gap-2 overflow-x-auto no-scrollbar text-xs">
          {selectedNoteLayer && (
            <span className="text-slate-300 font-medium whitespace-nowrap">
              {selectedNoteLayer.name}
            </span>
          )}
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-tabular font-semibold text-amber-300 whitespace-nowrap">
            {midiToNoteName(selectedNote.midi)}
          </span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="font-mono-tabular text-slate-300 whitespace-nowrap">
            Beat {Number(selectedNote.startBeat.toFixed(5))} ({Number(selectedNote.duration.toFixed(5))}b)
          </span>
          {selectedNoteLocked && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold">
              <SvgLock className="w-3 h-3" />
              Locked
            </span>
          )}

          <div className="flex items-center gap-1 ml-2 shrink-0">
            <button
              type="button"
              disabled={selectedNoteLocked}
              onClick={() => {
                if (selectedNoteLocked) return;
                const nextMidi = Math.max(24, selectedNote.midi - 1);
                onChangeNotes((prev) =>
                  prev.map((n) => (n.id === selectedNote.id ? { ...n, midi: nextMidi } : n)),
                );
                onAuditionNote(nextMidi, selectedNote.layerId);
              }}
              className="h-8 px-2.5 rounded bg-[#0B0E14] hover:bg-[#232B3E] text-slate-200 border border-white/[0.08] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
            >
              -1 st
            </button>
            <button
              type="button"
              disabled={selectedNoteLocked}
              onClick={() => {
                if (selectedNoteLocked) return;
                const nextMidi = Math.min(107, selectedNote.midi + 1);
                onChangeNotes((prev) =>
                  prev.map((n) => (n.id === selectedNote.id ? { ...n, midi: nextMidi } : n)),
                );
                onAuditionNote(nextMidi, selectedNote.layerId);
              }}
              className="h-8 px-2.5 rounded bg-[#0B0E14] hover:bg-[#232B3E] text-slate-200 border border-white/[0.08] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
            >
              +1 st
            </button>
            <button
              type="button"
              disabled={selectedNoteLocked}
              onClick={() => {
                if (selectedNoteLocked) return;
                onChangeNotes((prev) => prev.filter((n) => n.id !== selectedNote.id));
                setSelectedNoteId(null);
              }}
              className="h-8 px-2.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 flex items-center gap-1 disabled:opacity-40 disabled:pointer-events-none cursor-pointer ml-1"
            >
              <SvgClear className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Container Rendering One Separate Sheet Per Layer */}
      <div
        ref={scrollWrapRef}
        onScroll={(e) => {
          if (!restoredScrollRef.current) return;
          const top = e.currentTarget.scrollTop;
          scrollTopRef.current = top;
          persistSheetMemory(top);
        }}
        className="flex-1 min-h-0 overflow-y-auto studio-scroll p-3 sm:p-5 space-y-6"
      >
        {sheetsToRender.length === 0 ? (
          <div className="max-w-lg mx-auto mt-12 bg-[#131722] border border-white/[0.08] rounded-2xl p-6 text-center space-y-2">
            <h3 className="text-sm font-semibold text-slate-200">
              All Layers Are Hidden
            </h3>
            <p className="text-xs text-slate-400">
              Unhide a layer in the Timeline Inspector to view and edit its separate music sheet.
            </p>
          </div>
        ) : (
          sheetsToRender.map((layer) => (
            <LayerSheetPage
              key={layer.id}
              project={project}
              layer={layer}
              containerWidth={containerWidth}
              defaultClefMode={defaultClefMode}
              clefOverride={layerClefOverrides[layer.id] ?? 'inherit'}
              onChangeClefOverride={(mode) =>
                setLayerClefOverrides((prev) => ({ ...prev, [layer.id]: mode }))
              }
              keyFifths={keyFifths}
              paperTheme={paperTheme}
              tool={tool}
              insertDuration={insertDuration}
              accidentalChoice={accidentalChoice}
              selectedNoteId={selectedNoteId}
              barsPerRowOverride={barsPerRowOverride}
              rulerBeat={rulerBeat}
              playheadBeat={playheadBeat}
              isPlaying={isPlaying}
              onChangeNotes={onChangeNotes}
              onSelectNote={setSelectedNoteId}
              onSetRulerBeat={onSetRulerBeat}
              onAuditionNote={onAuditionNote}
              onToggleMute={(lid, muted) => onUpdateLayer(lid, { muted })}
            />
          ))
        )}
      </div>

      {/* Offscreen Print-Layout SVGs (4 bars per row when bars > 4) */}
      {exportingAllPdf && sheetsToRender.length > 0 && (
        <div
          ref={pdfExportWrapRef}
          className="fixed -left-[99999px] top-0 pointer-events-none opacity-0"
          aria-hidden="true"
        >
          {sheetsToRender.map((layer) => (
            <EngravedSheetSvg
              key={`pdf_${layer.id}`}
              project={project}
              layer={layer}
              svgWidth={pdfSvgWidth}
              barsPerRow={pdfBarsPerRow}
              clefMode={resolveLayerClefMode(
                layer,
                defaultClefMode,
                layerClefOverrides[layer.id] ?? 'inherit',
              )}
              keyFifths={keyFifths}
              paperTheme={paperTheme}
              exportOnly
            />
          ))}
        </div>
      )}
    </div>
  );
};
