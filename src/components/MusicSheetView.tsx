import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  SvgClear,
  SvgDownload,
  SvgDraw,
  SvgErase,
  SvgFollowPlayhead,
  SvgLock,
  SvgSelect,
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
}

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
}) => {
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const pdfExportWrapRef = useRef<HTMLDivElement | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(960);
  const [defaultClefMode, setDefaultClefMode] = useState<ClefMode>('grand');
  const [layerClefOverrides, setLayerClefOverrides] = useState<Record<string, ClefMode | 'inherit'>>({});
  const [keyFifths, setKeyFifths] = useState<number>(0);
  const [selectedSheetLayerId, setSelectedSheetLayerId] = useState<string>('all');
  const [paperTheme, setPaperTheme] = useState<'paper' | 'dark'>('paper');
  const [tool, setTool] = useState<SheetTool>('insert');
  const [insertDuration, setInsertDuration] = useState<NoteDurationValue>(1);
  const [accidentalChoice, setAccidentalChoice] = useState<AccidentalChoice>('auto');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [barsPerRowOverride, setBarsPerRowOverride] = useState<number | 'auto'>('auto');
  const [followCurrentNote, setFollowCurrentNote] = useState<boolean>(true);
  const [exportingAllPdf, setExportingAllPdf] = useState(false);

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
        setFollowCurrentNote((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

      // If the SVG container is narrower than the sheet (small mobile screens), scroll horizontally too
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

  // Auto-deselect if selected note's layer becomes muted/hidden or its section becomes disabled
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

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0B0E14] overflow-hidden">
      {/* Row 1: Music Sheet Editing & Engraving Toolbar */}
      <div className="shrink-0 bg-[#131722] border-b border-white/[0.08] px-3 sm:px-4 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
        {/* Tool Modes */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/[0.07] shrink-0">
          <button
            type="button"
            onClick={() => setTool('select')}
            className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              tool === 'select'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <SvgSelect className="w-3.5 h-3.5" />
            <span>Select</span>
          </button>
          <button
            type="button"
            onClick={() => setTool('insert')}
            className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              tool === 'insert'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <SvgDraw className="w-3.5 h-3.5" />
            <span>Write</span>
          </button>
          <button
            type="button"
            onClick={() => setTool('erase')}
            className={`min-h-[36px] px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              tool === 'erase'
                ? 'bg-rose-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <SvgErase className="w-3.5 h-3.5" />
            <span>Erase</span>
          </button>
        </div>

        {/* Note Duration Picker */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/[0.07] shrink-0">
          {(
            [
              { val: 4, label: '1/1', title: 'Whole Note' },
              { val: 2, label: '1/2', title: 'Half Note' },
              { val: 1, label: '1/4', title: 'Quarter Note' },
              { val: 0.5, label: '1/8', title: 'Eighth Note' },
              { val: 0.25, label: '1/16', title: 'Sixteenth Note' },
              { val: 0.125, label: '1/32', title: 'Thirty-Second Note' },
            ] as Array<{ val: NoteDurationValue; label: string; title: string }>
          ).map((d) => (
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
              className={`min-h-[36px] px-2 rounded-md text-xs font-mono-tabular cursor-pointer whitespace-nowrap ${
                insertDuration === d.val
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        {/* Accidental Choice */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/[0.07] shrink-0">
          {(
            [
              { val: 'auto', label: 'Key' },
              { val: 'natural', label: '♮' },
              { val: 'sharp', label: '♯' },
              { val: 'flat', label: '♭' },
            ] as Array<{ val: AccidentalChoice; label: string }>
          ).map((acc) => (
            <button
              key={acc.val}
              type="button"
              onClick={() => setAccidentalChoice(acc.val)}
              className={`min-h-[36px] min-w-[34px] px-2 rounded-md text-xs font-medium cursor-pointer ${
                accidentalChoice === acc.val
                  ? 'bg-[#232B3E] text-amber-300 border border-amber-500/40'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {acc.label}
            </button>
          ))}
        </div>

        <select
          value={defaultClefMode}
          onChange={(e) => setDefaultClefMode(e.target.value as ClefMode)}
          aria-label="Default Clef Mode"
          className="h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-200 shrink-0 cursor-pointer"
        >
          <option value="grand">Clef: Smart / Grand</option>
          <option value="treble">All Treble Clef</option>
          <option value="bass">All Bass Clef</option>
        </select>

        <select
          value={keyFifths}
          onChange={(e) => setKeyFifths(parseInt(e.target.value, 10))}
          aria-label="Key Signature"
          className="h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-200 shrink-0 cursor-pointer"
        >
          {KEY_SIGNATURES.map((k) => (
            <option key={k.id} value={k.fifths}>
              {k.label}
            </option>
          ))}
        </select>

        <select
          value={barsPerRowOverride}
          onChange={(e) =>
            setBarsPerRowOverride(
              e.target.value === 'auto' ? 'auto' : parseInt(e.target.value, 10),
            )
          }
          aria-label="Measures per system"
          className="h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-200 shrink-0 cursor-pointer"
        >
          <option value="auto">Bars/Row: Auto</option>
          <option value="1">1 Bar/Row</option>
          <option value="2">2 Bars/Row</option>
          <option value="3">3 Bars/Row</option>
          <option value="4">4 Bars/Row</option>
        </select>

        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          <button
            type="button"
            onClick={() => setFollowCurrentNote((v) => !v)}
            aria-pressed={followCurrentNote}
            title={
              followCurrentNote
                ? 'Follow current playing note: On (F)'
                : 'Follow current playing note: Off (F)'
            }
            className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              followCurrentNote
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : 'bg-[#1A202E] hover:bg-[#232B3E] border-white/[0.08] text-slate-300 hover:text-white'
            }`}
          >
            <SvgFollowPlayhead className="w-3.5 h-3.5 shrink-0" />
            <span>Follow Note</span>
          </button>

          <button
            type="button"
            onClick={() => setPaperTheme((t) => (t === 'paper' ? 'dark' : 'paper'))}
            className="h-9 px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
          >
            {paperTheme === 'paper' ? 'Paper Score' : 'Dark Score'}
          </button>

          <button
            type="button"
            onClick={() => void handleExportAllPdf()}
            disabled={exportingAllPdf || sheetsToRender.length === 0}
            className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <SvgDownload className="w-4 h-4" />
            <span>{exportingAllPdf ? 'Exporting...' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Row 2: Separate Layer Sheet Tabs */}
      <div className="shrink-0 bg-[#0E121B] border-b border-white/[0.08] px-3 sm:px-4 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setSelectedSheetLayerId('all')}
          className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            selectedSheetLayerId === 'all'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'bg-[#131722] text-slate-300 hover:text-white border border-white/[0.07]'
          }`}
        >
          All Sheets ({visibleLayers.length})
        </button>

        {visibleLayers.map((layer) => {
          const active = selectedSheetLayerId === layer.id;
          return (
            <button
              key={layer.id}
              type="button"
              onClick={() => setSelectedSheetLayerId(layer.id)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1A202E] text-white border border-amber-500/60'
                  : 'bg-[#131722] text-slate-300 hover:text-white border border-white/[0.07]'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{
                  backgroundColor: layer.locked
                    ? darkenHexColor(layer.color, 0.38)
                    : layer.color,
                }}
              />
              <span>{layer.name}</span>
              {layer.locked && <SvgLock className="w-3 h-3 text-amber-400" />}
              {layer.muted && (
                <span className="text-[10px] text-rose-300">(Muted)</span>
              )}
            </button>
          );
        })}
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
