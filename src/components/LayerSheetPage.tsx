import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  darkenHexColor,
  getEffectDefinition,
  getInstrumentDefinition,
  isBeatInDisabledSection,
  isBeatInLockedSection,
} from '../constants/audioCatalog';
import type { Layer, NoteItem, ProjectData } from '../types/music';
import {
  AccidentalChoice,
  ClefMode,
  NoteDurationValue,
  classifyDuration,
  getKeySignatureSymbolSteps,
  getStaffReferenceStep,
  midiToStaffPlacement,
  staffStepToMidi,
} from '../utils/musicNotation';
import { makeId } from '../utils/projectStorage';
import { exportSvgSheetsToPdf } from '../utils/pdfExporter';
import { SvgDownload, SvgLock, SvgMute, SvgVolume } from './Icons';

export type SheetTool = 'select' | 'insert' | 'erase';

interface LayerSheetPageProps {
  project: ProjectData;
  layer: Layer;
  containerWidth: number;
  defaultClefMode: ClefMode;
  keyFifths: number;
  paperTheme: 'paper' | 'dark';
  tool: SheetTool;
  insertDuration: NoteDurationValue;
  accidentalChoice: AccidentalChoice;
  selectedNoteId: string | null;
  barsPerRowOverride: number | 'auto';
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  onChangeNotes: (updater: (prev: NoteItem[]) => NoteItem[]) => void;
  onSelectNote: (id: string | null) => void;
  onSetRulerBeat: (beat: number) => void;
  onAuditionNote: (midi: number, layerId?: string) => void;
  onToggleMute: (layerId: string, muted: boolean) => void;
}

const LINE_GAP = 9;
const HALF_STEP = LINE_GAP / 2;
const STAFF_HEIGHT = LINE_GAP * 4;
const GRAND_GAP = 64;

function stepToY(step: number, clef: 'treble' | 'bass', staffTopY: number): number {
  const { topLineStep } = getStaffReferenceStep(clef);
  return staffTopY + (topLineStep - step) * HALF_STEP;
}

function yToStep(y: number, clef: 'treble' | 'bass', staffTopY: number): number {
  const { topLineStep } = getStaffReferenceStep(clef);
  return Math.round(topLineStep - (y - staffTopY) / HALF_STEP);
}

function getRecommendedClef(layer: Layer): ClefMode {
  if (layer.instrumentId === 'bass_guitar' || layer.instrumentId === 'synth_bass' || layer.instrumentId === 'cello' || layer.instrumentId === 'trombone') {
    return 'bass';
  }
  if (layer.instrumentId === 'violin' || layer.instrumentId === 'flute' || layer.instrumentId === 'trumpet' || layer.instrumentId === 'clarinet' || layer.instrumentId === 'oboe' || layer.instrumentId === 'saxophone') {
    return 'treble';
  }
  return 'grand';
}

const TrebleClefSvg: React.FC<{ x: number; staffTopY: number; color: string }> = ({
  x,
  staffTopY,
  color,
}) => {
  const gLineY = staffTopY + LINE_GAP * 3;
  return (
    <g transform={`translate(${x}, ${gLineY})`} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      <path
        d="M 7 15 C 12 15 15 11 14 7 C 13 3 8 1 4 4 C 0 7 1 13 7 14 C 13 15 18 10 17 3 C 16 -4 10 -12 8 -22 C 7 -28 9 -34 12 -34 C 15 -34 15 -26 11 -19 C 7 -12 5 -4 8 18 C 9 23 7 27 3 27 C 0 27 -1 24 1 22"
        strokeWidth="2.1"
      />
      <circle cx="1.5" cy="23.5" r="2.2" fill={color} stroke="none" />
    </g>
  );
};

const BassClefSvg: React.FC<{ x: number; staffTopY: number; color: string }> = ({
  x,
  staffTopY,
  color,
}) => {
  const fLineY = staffTopY + LINE_GAP;
  return (
    <g transform={`translate(${x}, ${fLineY})`} fill={color}>
      <circle cx="4" cy="0" r="3" />
      <path
        d="M 4 -2 C 11 -11 21 -6 21 3 C 21 12 12 19 2 23"
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="25" cy="-4.5" r="1.8" />
      <circle cx="25" cy="4.5" r="1.8" />
    </g>
  );
};

const AccidentalSvg: React.FC<{
  type: 'sharp' | 'flat' | 'natural';
  x: number;
  y: number;
  color: string;
}> = ({ type, x, y, color }) => {
  if (type === 'sharp') {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth="1.25">
        <line x1="-2.2" y1="-6.5" x2="-2.2" y2="6.5" />
        <line x1="2.2" y1="-7.5" x2="2.2" y2="5.5" />
        <line x1="-4.5" y1="-1.5" x2="4.5" y2="-3.5" strokeWidth="2" />
        <line x1="-4.5" y1="3.5" x2="4.5" y2="1.5" strokeWidth="2" />
      </g>
    );
  }
  if (type === 'flat') {
    return (
      <g transform={`translate(${x}, ${y})`} fill="none" stroke={color} strokeWidth="1.35">
        <line x1="-2.5" y1="-9" x2="-2.5" y2="4.5" />
        <path d="M -2.5 0 C 2.5 -2.5 4.2 1.5 -2.5 4.5" strokeWidth="1.5" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth="1.25">
      <line x1="-2.2" y1="-7" x2="-2.2" y2="3" />
      <line x1="2.2" y1="-3" x2="2.2" y2="7" />
      <line x1="-2.2" y1="-2.5" x2="2.2" y2="-4" strokeWidth="1.8" />
      <line x1="-2.2" y1="3" x2="2.2" y2="1.5" strokeWidth="1.8" />
    </g>
  );
};

const QuarterRestSvg: React.FC<{ x: number; centerY: number; color: string }> = ({
  x,
  centerY,
  color,
}) => (
  <path
    d={`M ${x - 2} ${centerY - 10} L ${x + 3} ${centerY - 4} L ${x - 2} ${centerY + 1} L ${x + 3} ${centerY + 6} C ${x - 1} ${centerY + 7} ${x - 3} ${centerY + 10} ${x + 1} ${centerY + 12}`}
    fill="none"
    stroke={color}
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);

export const LayerSheetPage: React.FC<LayerSheetPageProps> = ({
  project,
  layer,
  containerWidth,
  defaultClefMode,
  keyFifths,
  paperTheme,
  tool,
  insertDuration,
  accidentalChoice,
  selectedNoteId,
  barsPerRowOverride,
  rulerBeat,
  playheadBeat,
  isPlaying,
  onChangeNotes,
  onSelectNote,
  onSetRulerBeat,
  onAuditionNote,
  onToggleMute,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [clefOverride, setClefOverride] = useState<ClefMode | 'inherit'>('inherit');
  const [hoverPreview, setHoverPreview] = useState<{ x: number; y: number } | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const clefMode: ClefMode =
    clefOverride === 'inherit'
      ? defaultClefMode === 'grand'
        ? getRecommendedClef(layer)
        : defaultClefMode
      : clefOverride;

  const totalBars = Math.max(1, Math.ceil(project.bars));
  const beatsPerBar = project.beatsPerBar;
  const totalBeats = project.bars * beatsPerBar;

  const layerNotes = useMemo(
    () => project.notes.filter((n) => n.layerId === layer.id),
    [project.notes, layer.id],
  );

  const svgWidth = Math.max(320, Math.min(1160, containerWidth - 28));
  const barsPerRow = useMemo(() => {
    if (barsPerRowOverride !== 'auto') return barsPerRowOverride;
    if (svgWidth < 520) return 1;
    if (svgWidth < 780) return 2;
    if (svgWidth < 1040) return 3;
    return 4;
  }, [barsPerRowOverride, svgWidth]);

  const numSystems = Math.ceil(totalBars / barsPerRow);
  const pagePadX = svgWidth < 520 ? 18 : 36;
  const headerHeight = 68;
  const systemHeaderWidth = Math.abs(keyFifths) * 9 + (clefMode === 'grand' ? 62 : 56);
  const firstSystemTimeSigExtra = 26;

  const singleStaffBlockH = STAFF_HEIGHT + 54;
  const grandStaffBlockH = STAFF_HEIGHT * 2 + GRAND_GAP + 58;
  const systemHeight = clefMode === 'grand' ? grandStaffBlockH : singleStaffBlockH;
  const systemSpacing = 24;
  const svgHeight = headerHeight + numSystems * (systemHeight + systemSpacing) + 28;

  const palette =
    paperTheme === 'paper'
      ? {
          bg: '#FAF8F4',
          ink: '#111827',
          muted: '#64748B',
          staffLine: '#475569',
          barLine: '#334155',
          sectionBg: 'rgba(245, 158, 11, 0.14)',
          sectionText: '#92400E',
          isolationBg: 'rgba(14, 165, 233, 0.1)',
          playhead: isPlaying ? '#059669' : '#D97706',
          selectRing: '#0284C7',
        }
      : {
          bg: '#131722',
          ink: '#F1F5F9',
          muted: '#94A3B8',
          staffLine: '#475569',
          barLine: '#64748B',
          sectionBg: 'rgba(245, 158, 11, 0.18)',
          sectionText: '#FCD34D',
          isolationBg: 'rgba(56, 189, 248, 0.14)',
          playhead: isPlaying ? '#10B981' : '#F59E0B',
          selectRing: '#38BDF8',
        };

  const activeBeat = isPlaying ? playheadBeat : rulerBeat;

  const getSystemGeometry = (sysIdx: number) => {
    const sysTopY = headerHeight + sysIdx * (systemHeight + systemSpacing);
    const trebleTopY = sysTopY + 26;
    const bassTopY =
      clefMode === 'grand'
        ? trebleTopY + STAFF_HEIGHT + GRAND_GAP
        : trebleTopY;

    const firstBarIdx = sysIdx * barsPerRow;
    const barCountInRow = Math.min(barsPerRow, totalBars - firstBarIdx);
    const extraTimeSig = sysIdx === 0 ? firstSystemTimeSigExtra : 0;
    const contentStartX = pagePadX + systemHeaderWidth + extraTimeSig;
    const usableW = Math.max(120, svgWidth - pagePadX - contentStartX);
    const barWidth = usableW / barsPerRow;

    return {
      sysTopY,
      trebleTopY,
      bassTopY,
      firstBarIdx,
      barCountInRow,
      contentStartX,
      barWidth,
    };
  };

  const resolvePointerOnStaff = (
    clientX: number,
    clientY: number,
    sysIdx: number,
    barIdx: number,
  ) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const scaleX = svgWidth / Math.max(1, rect.width);
    const scaleY = svgHeight / Math.max(1, rect.height);
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;

    const geo = getSystemGeometry(sysIdx);
    const colIdx = barIdx - geo.firstBarIdx;
    const barX = geo.contentStartX + colIdx * geo.barWidth;
    const relNorm = Math.max(0, Math.min(1, ((x - barX) / geo.barWidth - 0.04) / 0.88));

    const snap = Math.min(0.5, insertDuration);
    const beatInBar = Math.min(
      beatsPerBar - snap,
      Math.max(0, Number((Math.round((relNorm * beatsPerBar) / snap) * snap).toFixed(5))),
    );
    const absoluteBeat = barIdx * beatsPerBar + beatInBar;

    let targetClef: 'treble' | 'bass' = clefMode === 'bass' ? 'bass' : 'treble';
    if (clefMode === 'grand') {
      const midY = (geo.trebleTopY + STAFF_HEIGHT + geo.bassTopY) / 2;
      targetClef = y <= midY ? 'treble' : 'bass';
    }

    const staffTop = targetClef === 'treble' ? geo.trebleTopY : geo.bassTopY;
    const step = yToStep(y, targetClef, staffTop);
    const snappedY = stepToY(step, targetClef, staffTop);
    const snappedX = barX + (0.04 + 0.88 * (beatInBar / beatsPerBar)) * geo.barWidth;

    return { beat: absoluteBeat, step, x: snappedX, y: snappedY };
  };

  const handleMeasureTap = (
    e: React.MouseEvent<SVGRectElement>,
    sysIdx: number,
    barIdx: number,
  ) => {
    const resolved = resolvePointerOnStaff(e.clientX, e.clientY, sysIdx, barIdx);
    if (!resolved) return;

    if (tool === 'insert') {
      if (layer.locked || isBeatInLockedSection(resolved.beat, project.sections, beatsPerBar)) {
        return;
      }
      const midi = staffStepToMidi(resolved.step, keyFifths, accidentalChoice);
      const newNote: NoteItem = {
        id: makeId('n'),
        midi,
        startBeat: Number(resolved.beat.toFixed(5)),
        duration: insertDuration,
        velocity: 0.85,
        layerId: layer.id,
      };
      onChangeNotes((prev) => [...prev, newNote]);
      const canSelect =
        !layer.muted &&
        !layer.hidden &&
        !isBeatInDisabledSection(newNote.startBeat, project.sections, beatsPerBar);
      onSelectNote(canSelect ? newNote.id : null);
      onAuditionNote(midi, layer.id);
    } else if (tool === 'select') {
      onSelectNote(null);
      onSetRulerBeat(resolved.beat);
    }
  };

  const handleNoteTap = (e: React.MouseEvent, note: NoteItem) => {
    e.stopPropagation();
    if (tool === 'erase') {
      if (layer.locked || isBeatInLockedSection(note.startBeat, project.sections, beatsPerBar)) {
        return;
      }
      onChangeNotes((prev) => prev.filter((n) => n.id !== note.id));
      if (selectedNoteId === note.id) onSelectNote(null);
      return;
    }
    const selectable =
      !layer.muted &&
      !layer.hidden &&
      !isBeatInDisabledSection(note.startBeat, project.sections, beatsPerBar);
    if (!selectable) {
      return;
    }
    onSelectNote(note.id);
    onAuditionNote(note.midi, note.layerId);
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.querySelectorAll('[data-export-ignore="true"]').forEach((n) => n.remove());
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(clone);
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeSong = (project.name || 'score').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    const safeLayer = (layer.name || 'layer').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    a.href = url;
    a.download = `${safeSong}_${safeLayer}_sheet.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = async () => {
    if (!svgRef.current || exportingPdf) return;
    setExportingPdf(true);
    try {
      const safeSong = (project.name || 'score').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
      const safeLayer = (layer.name || 'layer').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
      await exportSvgSheetsToPdf([svgRef.current], `${safeSong}_${safeLayer}_sheet.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  const instName = getInstrumentDefinition(layer.instrumentId).name;
  const effName = getEffectDefinition(layer.effectId).name;

  // Scroll target ref when playhead moves across systems
  useEffect(() => {
    // Keep hover clean on tool switch
    if (tool !== 'insert') setHoverPreview(null);
  }, [tool]);

  return (
    <section
      aria-label={`${layer.name} Sheet`}
      className="w-full max-w-[1160px] mx-auto rounded-2xl border border-white/[0.1] bg-[#131722] shadow-2xl overflow-hidden shrink-0"
    >
      {/* Layer Sheet Header Bar */}
      <div className="px-3.5 sm:px-4 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#171C2A]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-3 h-3 rounded-full shrink-0"
            style={{
              backgroundColor: layer.locked
                ? darkenHexColor(layer.color, 0.38)
                : layer.color,
            }}
          />
          <h2 className="text-sm font-semibold text-slate-100 truncate">
            {layer.name}
          </h2>
          {layer.locked && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold shrink-0">
              <SvgLock className="w-3 h-3" />
              Locked
            </span>
          )}
          <span className="text-xs text-slate-400 truncate hidden sm:inline">
            · {instName} · {effName} · {layerNotes.length} notes
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={layer.locked}
            onClick={() => onToggleMute(layer.id, !layer.muted)}
            title={layer.locked ? 'Layer is locked' : layer.muted ? 'Unmute Layer' : 'Mute Layer'}
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${
              layer.muted
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
            }`}
          >
            {layer.muted ? <SvgMute className="w-3.5 h-3.5" /> : <SvgVolume className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{layer.muted ? 'Muted' : 'Active'}</span>
          </button>

          <select
            value={clefOverride}
            onChange={(e) => setClefOverride(e.target.value as ClefMode | 'inherit')}
            aria-label={`${layer.name} Clef`}
            className="h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-200 cursor-pointer"
          >
            <option value="inherit">Clef: Auto ({getRecommendedClef(layer)})</option>
            <option value="grand">Grand Staff</option>
            <option value="treble">Treble Clef</option>
            <option value="bass">Bass Clef</option>
          </select>

          <button
            type="button"
            onClick={handleDownloadSvg}
            title={`Export ${layer.name} SVG`}
            className="h-8 px-2.5 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <SvgDownload className="w-3.5 h-3.5 text-emerald-400" />
            <span>SVG</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={exportingPdf}
            title={`Export ${layer.name} PDF`}
            className="h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <SvgDownload className="w-3.5 h-3.5" />
            <span>{exportingPdf ? '...' : 'PDF'}</span>
          </button>
        </div>
      </div>

      {/* Engraved SVG Score for this Layer */}
      <div className="overflow-x-auto flex justify-center p-2 sm:p-3 bg-[#0B0E14]/60">
        <svg
          ref={svgRef}
          data-layer-sheet-svg="true"
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="rounded-lg shadow-lg select-none shrink-0"
          style={{ backgroundColor: palette.bg }}
        >
          {/* Sheet Header */}
          <text
            x={pagePadX}
            y={30}
            fill={palette.ink}
            fontSize="16"
            fontWeight="700"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            {layer.name}
          </text>
          <text
            x={pagePadX}
            y={48}
            fill={palette.muted}
            fontSize="11"
            fontWeight="600"
            fontFamily="JetBrains Mono, monospace"
          >
            {instName} · ♩ = {project.bpm} · {beatsPerBar}/4
          </text>
          <text
            x={svgWidth - pagePadX}
            y={30}
            textAnchor="end"
            fill={palette.muted}
            fontSize="12"
            fontWeight="600"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            {project.name || 'Untitled Song'}
          </text>

          {/* Systems */}
          {Array.from({ length: numSystems }, (_, sysIdx) => {
            const geo = getSystemGeometry(sysIdx);
            const {
              trebleTopY,
              bassTopY,
              firstBarIdx,
              barCountInRow,
              contentStartX,
              barWidth,
            } = geo;

            const systemEndX = contentStartX + barCountInRow * barWidth;
            const trebleKey = getKeySignatureSymbolSteps(keyFifths, 'treble');
            const bassKey = getKeySignatureSymbolSteps(keyFifths, 'bass');

            return (
              <g key={sysIdx}>
                {clefMode === 'grand' ? (
                  <>
                    <line
                      x1={pagePadX}
                      y1={trebleTopY}
                      x2={pagePadX}
                      y2={bassTopY + STAFF_HEIGHT}
                      stroke={palette.ink}
                      strokeWidth="2.5"
                    />
                    <path
                      d={`M ${pagePadX - 4} ${trebleTopY} C ${pagePadX - 13} ${trebleTopY + 18}, ${pagePadX - 4} ${(trebleTopY + bassTopY + STAFF_HEIGHT) / 2 - 8}, ${pagePadX - 12} ${(trebleTopY + bassTopY + STAFF_HEIGHT) / 2} C ${pagePadX - 4} ${(trebleTopY + bassTopY + STAFF_HEIGHT) / 2 + 8}, ${pagePadX - 13} ${bassTopY + STAFF_HEIGHT - 18}, ${pagePadX - 4} ${bassTopY + STAFF_HEIGHT}`}
                      fill="none"
                      stroke={palette.ink}
                      strokeWidth="2.2"
                    />
                  </>
                ) : (
                  <line
                    x1={pagePadX}
                    y1={trebleTopY}
                    x2={pagePadX}
                    y2={trebleTopY + STAFF_HEIGHT}
                    stroke={palette.ink}
                    strokeWidth="2"
                  />
                )}

                {(clefMode === 'grand' || clefMode === 'treble') &&
                  [0, 1, 2, 3, 4].map((lineIdx) => (
                    <line
                      key={`t_${lineIdx}`}
                      x1={pagePadX}
                      y1={trebleTopY + lineIdx * LINE_GAP}
                      x2={systemEndX}
                      y2={trebleTopY + lineIdx * LINE_GAP}
                      stroke={palette.staffLine}
                      strokeWidth="1"
                    />
                  ))}

                {(clefMode === 'grand' || clefMode === 'bass') &&
                  [0, 1, 2, 3, 4].map((lineIdx) => (
                    <line
                      key={`b_${lineIdx}`}
                      x1={pagePadX}
                      y1={bassTopY + lineIdx * LINE_GAP}
                      x2={systemEndX}
                      y2={bassTopY + lineIdx * LINE_GAP}
                      stroke={palette.staffLine}
                      strokeWidth="1"
                    />
                  ))}

                {(clefMode === 'grand' || clefMode === 'treble') && (
                  <TrebleClefSvg x={pagePadX + 7} staffTopY={trebleTopY} color={palette.ink} />
                )}
                {(clefMode === 'grand' || clefMode === 'bass') && (
                  <BassClefSvg x={pagePadX + 7} staffTopY={bassTopY} color={palette.ink} />
                )}

                {(clefMode === 'grand' || clefMode === 'treble') &&
                  trebleKey.steps.map((step, i) => (
                    <AccidentalSvg
                      key={`tk_${i}`}
                      type={trebleKey.symbol}
                      x={pagePadX + 38 + i * 9}
                      y={stepToY(step, 'treble', trebleTopY)}
                      color={palette.ink}
                    />
                  ))}
                {(clefMode === 'grand' || clefMode === 'bass') &&
                  bassKey.steps.map((step, i) => (
                    <AccidentalSvg
                      key={`bk_${i}`}
                      type={bassKey.symbol}
                      x={pagePadX + 38 + i * 9}
                      y={stepToY(step, 'bass', bassTopY)}
                      color={palette.ink}
                    />
                  ))}

                {sysIdx === 0 && (
                  <>
                    {(clefMode === 'grand' || clefMode === 'treble') && (
                      <g fill={palette.ink} fontFamily="JetBrains Mono, monospace" fontWeight="700" fontSize="17" textAnchor="middle">
                        <text x={contentStartX - 14} y={trebleTopY + LINE_GAP * 1.7}>
                          {beatsPerBar}
                        </text>
                        <text x={contentStartX - 14} y={trebleTopY + LINE_GAP * 3.7}>
                          4
                        </text>
                      </g>
                    )}
                    {(clefMode === 'grand' || clefMode === 'bass') && (
                      <g fill={palette.ink} fontFamily="JetBrains Mono, monospace" fontWeight="700" fontSize="17" textAnchor="middle">
                        <text x={contentStartX - 14} y={bassTopY + LINE_GAP * 1.7}>
                          {beatsPerBar}
                        </text>
                        <text x={contentStartX - 14} y={bassTopY + LINE_GAP * 3.7}>
                          4
                        </text>
                      </g>
                    )}
                  </>
                )}

                {Array.from({ length: barCountInRow }, (_, colIdx) => {
                  const barIdx = firstBarIdx + colIdx;
                  const barNum = barIdx + 1;
                  const barX = contentStartX + colIdx * barWidth;
                  const barStartBeat = barIdx * beatsPerBar;
                  const barEndBeat = Math.min(totalBeats, barStartBeat + beatsPerBar);

                  const sectionHere = project.sections.find((s) => s.barFrom === barNum);
                  const barFade = project.barFades.find((f) => f.bar === barNum);

                  const barNotes = layerNotes
                    .filter((n) => n.startBeat >= barStartBeat - 0.001 && n.startBeat < barEndBeat - 0.001)
                    .sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi);

                  const beatGroups = new Map<number, NoteItem[]>();
                  for (const n of barNotes) {
                    const key = Math.round((n.startBeat - barStartBeat) * 32);
                    const list = beatGroups.get(key) ?? [];
                    list.push(n);
                    beatGroups.set(key, list);
                  }

                  const isoA = Math.min(project.isolation.pointABeat, project.isolation.pointBBeat);
                  const isoB = Math.max(project.isolation.pointABeat, project.isolation.pointBBeat);
                  const isoOverlapStart = Math.max(barStartBeat, isoA);
                  const isoOverlapEnd = Math.min(barEndBeat, isoB);
                  const hasIso =
                    project.isolation.enabled && isoOverlapEnd > isoOverlapStart;

                  const hasCursor =
                    activeBeat >= barStartBeat &&
                    activeBeat < barEndBeat + (barNum === totalBars ? 0.05 : 0);
                  const cursorX =
                    barX +
                    ((Math.min(barEndBeat, Math.max(barStartBeat, activeBeat)) - barStartBeat) /
                      beatsPerBar) *
                      barWidth;

                  const hitAreaTop = trebleTopY - 22;
                  const hitAreaBottom =
                    (clefMode === 'grand' ? bassTopY : trebleTopY) + STAFF_HEIGHT + 22;

                  return (
                    <g key={barNum}>
                      {hasIso && (
                        <rect
                          x={barX + ((isoOverlapStart - barStartBeat) / beatsPerBar) * barWidth}
                          y={trebleTopY - 18}
                          width={((isoOverlapEnd - isoOverlapStart) / beatsPerBar) * barWidth}
                          height={hitAreaBottom - (trebleTopY - 18)}
                          fill={palette.isolationBg}
                        />
                      )}

                      {sectionHere && (() => {
                        const secTags: string[] = [];
                        if (sectionHere.skip) secTags.push('Skip');
                        if (sectionHere.enabled === false) secTags.push('Off');
                        const secLabel =
                          secTags.length > 0
                            ? `${sectionHere.name} (${secTags.join(', ')})`
                            : sectionHere.name;
                        return (
                          <g opacity={sectionHere.enabled === false || sectionHere.skip ? 0.45 : 1}>
                            <rect
                              x={barX + 18}
                              y={trebleTopY - 25}
                              width={Math.min(barWidth - 20, secLabel.length * 6.8 + 12)}
                              height={15}
                              rx={3}
                              fill={palette.sectionBg}
                            />
                            <text
                              x={barX + 24}
                              y={trebleTopY - 14}
                              fill={palette.sectionText}
                              fontSize="10"
                              fontWeight="700"
                              fontFamily="Plus Jakarta Sans, sans-serif"
                            >
                              {secLabel}
                            </text>
                          </g>
                        );
                      })()}

                      <text
                        x={barX + 3}
                        y={trebleTopY - 12}
                        fill={palette.muted}
                        fontSize="10"
                        fontWeight="600"
                        fontFamily="JetBrains Mono, monospace"
                        className="cursor-pointer"
                        onClick={() => onSetRulerBeat(barStartBeat)}
                      >
                        {barNum}
                      </text>

                      {barFade?.fadeIn && (
                        <text
                          x={barX + 18}
                          y={trebleTopY - 12}
                          fill={palette.playhead}
                          fontSize="9"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          &lt; In
                        </text>
                      )}
                      {barFade?.fadeOut && (
                        <text
                          x={barX + barWidth - 6}
                          y={trebleTopY - 12}
                          textAnchor="end"
                          fill={palette.playhead}
                          fontSize="9"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          Out &gt;
                        </text>
                      )}

                      <line
                        x1={barX + barWidth}
                        y1={trebleTopY}
                        x2={barX + barWidth}
                        y2={(clefMode === 'grand' ? bassTopY : trebleTopY) + STAFF_HEIGHT}
                        stroke={palette.barLine}
                        strokeWidth={barNum === totalBars ? '2.5' : '1.2'}
                      />
                      {barNum === totalBars && (
                        <line
                          x1={barX + barWidth - 4.5}
                          y1={trebleTopY}
                          x2={barX + barWidth - 4.5}
                          y2={(clefMode === 'grand' ? bassTopY : trebleTopY) + STAFF_HEIGHT}
                          stroke={palette.barLine}
                          strokeWidth="1"
                        />
                      )}

                      <rect
                        x={barX}
                        y={hitAreaTop}
                        width={barWidth}
                        height={hitAreaBottom - hitAreaTop}
                        fill="transparent"
                        className={tool === 'insert' ? 'cursor-crosshair' : 'cursor-pointer'}
                        onMouseMove={(e) => {
                          if (tool !== 'insert') {
                            if (hoverPreview) setHoverPreview(null);
                            return;
                          }
                          const res = resolvePointerOnStaff(e.clientX, e.clientY, sysIdx, barIdx);
                          if (res) setHoverPreview({ x: res.x, y: res.y });
                        }}
                        onMouseLeave={() => setHoverPreview(null)}
                        onClick={(e) => handleMeasureTap(e, sysIdx, barIdx)}
                      />

                      {barNotes.length === 0 && (
                        <>
                          {(clefMode === 'grand' || clefMode === 'treble') && (
                            <rect
                              x={barX + barWidth * 0.45}
                              y={trebleTopY + LINE_GAP}
                              width={12}
                              height={4.5}
                              fill={palette.muted}
                              opacity={0.65}
                              pointerEvents="none"
                            />
                          )}
                          {(clefMode === 'grand' || clefMode === 'bass') && (
                            <rect
                              x={barX + barWidth * 0.45}
                              y={bassTopY + LINE_GAP}
                              width={12}
                              height={4.5}
                              fill={palette.muted}
                              opacity={0.65}
                              pointerEvents="none"
                            />
                          )}
                        </>
                      )}

                      {barNotes.length > 0 &&
                        Array.from({ length: beatsPerBar }, (_, bInBar) => {
                          const bBeat = barStartBeat + bInBar;
                          const covered = barNotes.some(
                            (n) =>
                              bBeat >= n.startBeat - 0.05 &&
                              bBeat < n.startBeat + n.duration - 0.05,
                          );
                          if (covered) return null;
                          const rx = barX + ((bInBar + 0.35) / beatsPerBar) * barWidth;
                          const targetStaffTop =
                            clefMode === 'bass' ? bassTopY : trebleTopY;
                          return (
                            <g key={`r_${bInBar}`} opacity={0.4} pointerEvents="none">
                              <QuarterRestSvg
                                x={rx}
                                centerY={targetStaffTop + LINE_GAP * 2}
                                color={palette.muted}
                              />
                            </g>
                          );
                        })}

                      {Array.from(beatGroups.entries()).map(([groupKey, groupNotes]) => {
                        const relBeat = groupNotes[0].startBeat - barStartBeat;
                        const baseX = barX + (0.04 + 0.88 * (relBeat / beatsPerBar)) * barWidth;

                        const byClef: Record<'treble' | 'bass', NoteItem[]> = {
                          treble: [],
                          bass: [],
                        };
                        for (const n of groupNotes) {
                          const p = midiToStaffPlacement(n.midi, clefMode, keyFifths);
                          byClef[p.clef].push(n);
                        }

                        return (
                          <g key={`g_${groupKey}`}>
                            {(['treble', 'bass'] as const).map((clefKey) => {
                              const cNotes = byClef[clefKey];
                              if (cNotes.length === 0) return null;

                              const staffTop = clefKey === 'treble' ? trebleTopY : bassTopY;
                              const { bottomLineStep, middleLineStep, topLineStep } =
                                getStaffReferenceStep(clefKey);

                              const placements = cNotes
                                .map((n) => ({
                                  note: n,
                                  ...midiToStaffPlacement(n.midi, clefMode, keyFifths),
                                }))
                                .sort((a, b) => a.diatonicStep - b.diatonicStep || a.note.midi - b.note.midi);

                              const avgStep =
                                placements.reduce((s, p) => s + p.diatonicStep, 0) /
                                placements.length;
                              const stemUp = avgStep <= middleLineStep;

                              const noteOffsets: number[] = [];
                              const stepOccupiedBase = new Set<number>();
                              const unisonCountAtStep = new Map<number, number>();
                              for (let idx = 0; idx < placements.length; idx++) {
                                const step = placements[idx].diatonicStep;
                                const unisonIdx = unisonCountAtStep.get(step) ?? 0;
                                unisonCountAtStep.set(step, unisonIdx + 1);
                                if (unisonIdx > 0) {
                                  noteOffsets.push((stemUp ? 1 : -1) * unisonIdx * 11.5);
                                } else if (
                                  stepOccupiedBase.has(step - 1) ||
                                  stepOccupiedBase.has(step + 1)
                                ) {
                                  noteOffsets.push(stemUp ? 10.5 : -10.5);
                                } else {
                                  stepOccupiedBase.add(step);
                                  noteOffsets.push(0);
                                }
                              }
                              const minOffset = Math.min(0, ...noteOffsets);
                              let accSlot = 0;

                              const glyph = classifyDuration(
                                Math.max(...cNotes.map((n) => n.duration)),
                              );

                              const ys = placements.map((p) =>
                                stepToY(p.diatonicStep, clefKey, staffTop),
                              );
                              const minNoteY = Math.min(...ys);
                              const maxNoteY = Math.max(...ys);
                              const stemLen = 28;
                              const stemX = stemUp ? baseX + 5.2 : baseX - 5.2;
                              const stemTopY = stemUp ? minNoteY - stemLen : minNoteY;
                              const stemBotY = stemUp ? maxNoteY : maxNoteY + stemLen;

                              return (
                                <g key={clefKey}>
                                  {glyph.hasStem && (
                                    <line
                                      x1={stemX}
                                      y1={stemTopY}
                                      x2={stemX}
                                      y2={stemBotY}
                                      stroke={palette.ink}
                                      strokeWidth="1.5"
                                      pointerEvents="none"
                                    />
                                  )}

                                  {glyph.hasStem &&
                                    glyph.flags > 0 &&
                                    Array.from({ length: glyph.flags }, (_, fi) => {
                                      const fy = stemUp
                                        ? stemTopY + fi * 6
                                        : stemBotY - fi * 6;
                                      return (
                                        <path
                                          key={`fl_${fi}`}
                                          d={
                                            stemUp
                                              ? `M ${stemX} ${fy} C ${stemX + 8} ${fy + 4}, ${stemX + 9} ${fy + 11}, ${stemX + 4} ${fy + 15}`
                                              : `M ${stemX} ${fy} C ${stemX + 8} ${fy - 4}, ${stemX + 9} ${fy - 11}, ${stemX + 4} ${fy - 15}`
                                          }
                                          fill="none"
                                          stroke={palette.ink}
                                          strokeWidth="1.8"
                                          strokeLinecap="round"
                                          pointerEvents="none"
                                        />
                                      );
                                    })}

                                  {placements.map((p, idx) => {
                                    const ny = stepToY(p.diatonicStep, clefKey, staffTop);
                                    const nx = baseX + noteOffsets[idx];
                                    const accX = p.accidental
                                      ? baseX + minOffset - 13 - accSlot++ * 9.5
                                      : 0;

                                    const isSelected = p.note.id === selectedNoteId;

                                    const ledgers: number[] = [];
                                    for (
                                      let s = bottomLineStep - 2;
                                      s >= p.diatonicStep;
                                      s -= 2
                                    ) {
                                      ledgers.push(stepToY(s, clefKey, staffTop));
                                    }
                                    for (
                                      let s = topLineStep + 2;
                                      s <= p.diatonicStep;
                                      s += 2
                                    ) {
                                      ledgers.push(stepToY(s, clefKey, staffTop));
                                    }

                                    return (
                                      <g
                                        key={p.note.id}
                                        className="cursor-pointer"
                                        onClick={(e) => handleNoteTap(e, p.note)}
                                      >
                                        {ledgers.map((ly, li) => (
                                          <line
                                            key={li}
                                            x1={nx - 10}
                                            y1={ly}
                                            x2={nx + 10}
                                            y2={ly}
                                            stroke={palette.staffLine}
                                            strokeWidth="1.2"
                                          />
                                        ))}

                                        {p.accidental && (
                                          <AccidentalSvg
                                            type={p.accidental}
                                            x={accX}
                                            y={ny}
                                            color={palette.ink}
                                          />
                                        )}

                                        {isSelected && (
                                          <circle
                                            cx={nx}
                                            cy={ny}
                                            r={10.5}
                                            fill="none"
                                            stroke={palette.selectRing}
                                            strokeWidth="2"
                                          />
                                        )}

                                        <circle cx={nx} cy={ny} r={13} fill="transparent" />

                                        <ellipse
                                          cx={nx}
                                          cy={ny}
                                          rx={5.8}
                                          ry={4.1}
                                          transform={`rotate(-18 ${nx} ${ny})`}
                                          fill={glyph.hollow ? palette.bg : palette.ink}
                                          stroke={
                                            isSelected
                                              ? palette.selectRing
                                              : glyph.hollow
                                                ? palette.ink
                                                : palette.bg
                                          }
                                          strokeWidth={glyph.hollow ? 2 : 1.1}
                                        />

                                        {glyph.dotted && (
                                          <circle
                                            cx={nx + 10}
                                            cy={p.diatonicStep % 2 === 0 ? ny - 2 : ny}
                                            r={1.8}
                                            fill={palette.ink}
                                          />
                                        )}
                                      </g>
                                    );
                                  })}
                                </g>
                              );
                            })}
                          </g>
                        );
                      })}

                      {hasCursor && (
                        <line
                          data-export-ignore="true"
                          x1={cursorX}
                          y1={trebleTopY - 12}
                          x2={cursorX}
                          y2={(clefMode === 'grand' ? bassTopY : trebleTopY) + STAFF_HEIGHT + 12}
                          stroke={palette.playhead}
                          strokeWidth="2"
                          pointerEvents="none"
                        />
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {tool === 'insert' && hoverPreview && (
            <g data-export-ignore="true" pointerEvents="none" opacity={0.45}>
              <ellipse
                cx={hoverPreview.x}
                cy={hoverPreview.y}
                rx={5.8}
                ry={4.1}
                transform={`rotate(-18 ${hoverPreview.x} ${hoverPreview.y})`}
                fill="#F59E0B"
              />
            </g>
          )}
        </svg>
      </div>
    </section>
  );
};
