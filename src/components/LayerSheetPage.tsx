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
import {
  BeamSlotInput,
  NoteheadKind,
  computeBeamedGroupGeometry,
  computeChordNoteOffsets,
  computeHalfTiePath,
  computeLedgerLineYs,
  computeStemEndpointY,
  computeTiePath,
  getEngravingMetrics,
  getFlagSvgPath,
  getHalfNoteheadPath,
  getStemAnchorX,
  getWholeNoteheadPath,
  groupConsecutiveSubBeatSlots,
  layoutChordAccidentals,
  layoutChordDots,
  pitchToY,
  resolveChordStemDirection,
  yToPitchStep,
} from '../utils/musicEngraving';
import { makeId } from '../utils/projectStorage';
import { exportSvgSheetsToPdf } from '../utils/pdfExporter';
import { SvgDownload, SvgLock, SvgMute, SvgVolume } from './Icons';

export type SheetTool = 'select' | 'insert' | 'erase';

interface LayerSheetPageProps {
  project: ProjectData;
  layer: Layer;
  containerWidth: number;
  defaultClefMode: ClefMode;
  clefOverride?: ClefMode | 'inherit';
  onChangeClefOverride?: (mode: ClefMode | 'inherit') => void;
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

export interface EngravedSheetSvgProps {
  svgRef?: React.RefObject<SVGSVGElement | null>;
  project: ProjectData;
  layer: Layer;
  svgWidth: number;
  barsPerRow: number;
  clefMode: ClefMode;
  keyFifths: number;
  paperTheme: 'paper' | 'dark';
  tool?: SheetTool;
  insertDuration?: NoteDurationValue;
  accidentalChoice?: AccidentalChoice;
  selectedNoteId?: string | null;
  rulerBeat?: number;
  playheadBeat?: number;
  isPlaying?: boolean;
  exportOnly?: boolean;
  onChangeNotes?: (updater: (prev: NoteItem[]) => NoteItem[]) => void;
  onSelectNote?: (id: string | null) => void;
  onSetRulerBeat?: (beat: number) => void;
  onAuditionNote?: (midi: number, layerId?: string) => void;
}

export function resolveBarsPerRow(barsPerRowOverride: number | 'auto', svgWidth: number): number {
  if (barsPerRowOverride !== 'auto') return barsPerRowOverride;
  if (svgWidth < 520) return 1;
  if (svgWidth < 780) return 2;
  if (svgWidth < 1040) return 3;
  return 4;
}

export function resolveLayerClefMode(
  layer: Layer,
  defaultClefMode: ClefMode,
  clefOverride: ClefMode | 'inherit' = 'inherit',
): ClefMode {
  if (clefOverride !== 'inherit') return clefOverride;
  return defaultClefMode === 'grand' ? getRecommendedClef(layer) : defaultClefMode;
}

const S = 9;
const ENGRAVING = getEngravingMetrics(S);
const LINE_GAP = ENGRAVING.S;
const STAFF_HEIGHT = ENGRAVING.staffHeight;
const GRAND_GAP = 64;

interface BarNoteSegment {
  segmentId: string;
  note: NoteItem;
  barIdx: number;
  startBeat: number;
  duration: number;
  tiedFromPrev: boolean;
  tiedToNext: boolean;
}

function stepToY(step: number, clef: 'treble' | 'bass', staffTopY: number): number {
  return pitchToY(step, clef, staffTopY, S);
}

function yToStep(y: number, clef: 'treble' | 'bass', staffTopY: number): number {
  return yToPitchStep(y, clef, staffTopY, S);
}

function getRecommendedClef(layer: Layer): ClefMode {
  if (
    layer.instrumentId === 'bass_guitar' ||
    layer.instrumentId === 'acoustic_bass' ||
    layer.instrumentId === 'pick_bass' ||
    layer.instrumentId === 'fretless_bass' ||
    layer.instrumentId === 'slap_bass' ||
    layer.instrumentId === 'double_bass' ||
    layer.instrumentId === 'synth_bass' ||
    layer.instrumentId === 'synth_bass_2' ||
    layer.instrumentId === 'cello' ||
    layer.instrumentId === 'trombone' ||
    layer.instrumentId === 'tuba' ||
    layer.instrumentId === 'bassoon' ||
    layer.instrumentId === 'baritone_saxophone' ||
    layer.instrumentId === 'timpani' ||
    layer.instrumentId === 'taiko_drum'
  ) {
    return 'bass';
  }
  if (
    layer.instrumentId === 'violin' ||
    layer.instrumentId === 'fiddle' ||
    layer.instrumentId === 'flute' ||
    layer.instrumentId === 'piccolo' ||
    layer.instrumentId === 'trumpet' ||
    layer.instrumentId === 'muted_trumpet' ||
    layer.instrumentId === 'clarinet' ||
    layer.instrumentId === 'oboe' ||
    layer.instrumentId === 'saxophone' ||
    layer.instrumentId === 'soprano_saxophone'
  ) {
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

export const EngravedSheetSvg: React.FC<EngravedSheetSvgProps> = ({
  svgRef: externalSvgRef,
  project,
  layer,
  svgWidth,
  barsPerRow,
  clefMode,
  keyFifths,
  paperTheme,
  tool = 'select',
  insertDuration = 1,
  accidentalChoice = 'auto',
  selectedNoteId = null,
  rulerBeat = 0,
  playheadBeat = 0,
  isPlaying = false,
  exportOnly = false,
  onChangeNotes,
  onSelectNote,
  onSetRulerBeat,
  onAuditionNote,
}) => {
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = externalSvgRef ?? internalSvgRef;
  const [hoverPreview, setHoverPreview] = useState<{ x: number; y: number } | null>(null);

  const totalBars = Math.max(1, Math.ceil(project.bars));
  const beatsPerBar = project.beatsPerBar;
  const totalBeats = project.bars * beatsPerBar;

  const layerNotes = useMemo(
    () => project.notes.filter((n) => n.layerId === layer.id),
    [project.notes, layer.id],
  );

  const barSegmentsByBar = useMemo(() => {
    const byBar = new Map<number, BarNoteSegment[]>();
    for (const n of layerNotes) {
      const inHiddenSec = project.sections.some(
        (sec) =>
          sec.hidden &&
          n.startBeat >= (sec.barFrom - 1) * beatsPerBar - 0.0001 &&
          n.startBeat < sec.barTo * beatsPerBar - 0.0001,
      );
      if (inHiddenSec) continue;
      const noteStart = Math.max(0, n.startBeat);
      const noteEnd = Math.min(totalBeats, n.startBeat + n.duration);
      if (noteEnd - noteStart <= 0.02) continue;

      const firstBar = Math.max(0, Math.floor(noteStart / beatsPerBar));
      const lastBar = Math.min(totalBars - 1, Math.floor((noteEnd - 0.001) / beatsPerBar));
      for (let barIdx = firstBar; barIdx <= lastBar; barIdx++) {
        const barStart = barIdx * beatsPerBar;
        const barEnd = Math.min(totalBeats, barStart + beatsPerBar);
        const segStart = Math.max(barStart, noteStart);
        const segEnd = Math.min(barEnd, noteEnd);
        if (segEnd - segStart <= 0.02) continue;

        const seg: BarNoteSegment = {
          segmentId: `${n.id}_b${barIdx}`,
          note: n,
          barIdx,
          startBeat: segStart,
          duration: segEnd - segStart,
          tiedFromPrev: segStart > noteStart + 0.02,
          tiedToNext: segEnd < noteEnd - 0.02,
        };
        const arr = byBar.get(barIdx) ?? [];
        arr.push(seg);
        byBar.set(barIdx, arr);
      }
    }
    return byBar;
  }, [layerNotes, project.sections, beatsPerBar, totalBars, totalBeats]);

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
          activeNote: '#059669',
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
          activeNote: '#10B981',
          selectRing: '#38BDF8',
        };

  const activeBeat = isPlaying ? playheadBeat : rulerBeat;
  const instName = getInstrumentDefinition(layer.instrumentId).name;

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
    const relNorm = Math.max(0, Math.min(1, ((x - barX) / geo.barWidth - 0.075) / 0.86));

    const snap = Math.min(0.5, insertDuration);
    const beatInBar = Math.min(
      beatsPerBar - snap,
      Math.max(0, Number((Math.round((relNorm * beatsPerBar) / snap) * snap).toFixed(7))),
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
    const snappedX = barX + (0.075 + 0.86 * (beatInBar / beatsPerBar)) * geo.barWidth;

    return { beat: absoluteBeat, step, x: snappedX, y: snappedY };
  };

  const handleMeasureTap = (
    e: React.MouseEvent<SVGRectElement>,
    sysIdx: number,
    barIdx: number,
  ) => {
    if (exportOnly) return;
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
        startBeat: Number(resolved.beat.toFixed(7)),
        duration: insertDuration,
        velocity: 0.85,
        layerId: layer.id,
      };
      onChangeNotes?.((prev) => [...prev, newNote]);
      const canSelect =
        !layer.muted &&
        !layer.hidden &&
        !isBeatInDisabledSection(newNote.startBeat, project.sections, beatsPerBar);
      onSelectNote?.(canSelect ? newNote.id : null);
      onAuditionNote?.(midi, layer.id);
    } else if (tool === 'select') {
      onSelectNote?.(null);
      onSetRulerBeat?.(resolved.beat);
    }
  };

  const handleNoteTap = (e: React.MouseEvent, note: NoteItem) => {
    e.stopPropagation();
    if (exportOnly) return;
    if (tool === 'erase') {
      if (layer.locked || isBeatInLockedSection(note.startBeat, project.sections, beatsPerBar)) {
        return;
      }
      onChangeNotes?.((prev) => prev.filter((n) => n.id !== note.id));
      if (selectedNoteId === note.id) onSelectNote?.(null);
      return;
    }
    const selectable =
      !layer.muted &&
      !layer.hidden &&
      !isBeatInDisabledSection(note.startBeat, project.sections, beatsPerBar);
    if (!selectable) {
      return;
    }
    onSelectNote?.(note.id);
    onAuditionNote?.(note.midi, note.layerId);
  };

  useEffect(() => {
    if (tool !== 'insert') setHoverPreview(null);
  }, [tool]);

  return (
    <svg
      ref={svgRef}
      data-layer-sheet-svg={exportOnly ? undefined : 'true'}
      data-pdf-export-svg={exportOnly ? 'true' : undefined}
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

            // Precompute engraved bar layouts within this system so cross-bar ties connect cleanly
            const systemNodePositions = new Map<
              string,
              { nx: number; ny: number; stemUp: boolean; clefKey: 'treble' | 'bass'; noteId: string; barIdx: number }
            >();

            const renderedBars = Array.from({ length: barCountInRow }, (_, colIdx) => {
              const barIdx = firstBarIdx + colIdx;
              const barNum = barIdx + 1;
              const barX = contentStartX + colIdx * barWidth;
              const barStartBeat = barIdx * beatsPerBar;
              const barEndBeat = Math.min(totalBeats, barStartBeat + beatsPerBar);

              const sectionHere = project.sections.find((s) => s.barFrom === barNum && !s.hidden);

              const barSegments = [...(barSegmentsByBar.get(barIdx) ?? [])].sort(
                (a, b) => a.startBeat - b.startBeat || a.note.midi - b.note.midi,
              );

              const beatGroups = new Map<number, BarNoteSegment[]>();
              for (const seg of barSegments) {
                const key = Math.round((seg.startBeat - barStartBeat) * 32);
                const list = beatGroups.get(key) ?? [];
                list.push(seg);
                beatGroups.set(key, list);
              }

              const sortedSlots = Array.from(beatGroups.entries()).sort((a, b) => a[0] - b[0]);

              // Compute clef-level chords, beam groups, stems, offsets, dots, and accidentals
              const clefEngravings = (['treble', 'bass'] as const).map((clefKey) => {
                const staffTop = clefKey === 'treble' ? trebleTopY : bassTopY;
                const { middleLineStep } = getStaffReferenceStep(clefKey);
                const middleLineY = stepToY(middleLineStep, clefKey, staffTop);

                interface SlotBuild {
                  id: string;
                  groupKey: number;
                  startBeat: number;
                  duration: number;
                  flags: 0 | 1 | 2 | 3;
                  baseX: number;
                  glyph: ReturnType<typeof classifyDuration>;
                  noteheadKind: NoteheadKind;
                  placements: Array<{
                    seg: BarNoteSegment;
                    diatonicStep: number;
                    accidental: 'sharp' | 'flat' | 'natural' | null;
                    clef: 'treble' | 'bass';
                    y: number;
                  }>;
                  minStep: number;
                  maxStep: number;
                  minNoteY: number;
                  maxNoteY: number;
                }

                const slotBuilds: SlotBuild[] = [];
                for (const [groupKey, segs] of sortedSlots) {
                  const clefSegs = segs.filter(
                    (seg) => midiToStaffPlacement(seg.note.midi, clefMode, keyFifths).clef === clefKey,
                  );
                  if (clefSegs.length === 0) continue;

                  const relBeat = clefSegs[0].startBeat - barStartBeat;
                  const baseX = barX + (0.075 + 0.86 * (relBeat / beatsPerBar)) * barWidth;
                  const glyph = classifyDuration(Math.max(...clefSegs.map((s) => s.duration)));
                  const noteheadKind: NoteheadKind = !glyph.hasStem
                    ? 'whole'
                    : glyph.hollow
                      ? 'half'
                      : 'solid';

                  const placements = clefSegs
                    .map((seg) => {
                      const pl = midiToStaffPlacement(seg.note.midi, clefMode, keyFifths);
                      return {
                        seg,
                        ...pl,
                        y: stepToY(pl.diatonicStep, clefKey, staffTop),
                      };
                    })
                    .sort((a, b) => a.diatonicStep - b.diatonicStep || a.seg.note.midi - b.seg.note.midi);

                  const steps = placements.map((p) => p.diatonicStep);
                  const ys = placements.map((p) => p.y);

                  slotBuilds.push({
                    id: `${barIdx}_${clefKey}_${groupKey}`,
                    groupKey,
                    startBeat: clefSegs[0].startBeat,
                    duration: Math.max(...clefSegs.map((s) => s.duration)),
                    flags: glyph.flags,
                    baseX,
                    glyph,
                    noteheadKind,
                    placements,
                    minStep: Math.min(...steps),
                    maxStep: Math.max(...steps),
                    minNoteY: Math.min(...ys),
                    maxNoteY: Math.max(...ys),
                  });
                }

                const beamGroups = groupConsecutiveSubBeatSlots(slotBuilds, barStartBeat);
                const beamedSlotStemMap = new Map<
                  string,
                  { stemUp: boolean; stemX: number; stemTipY: number }
                >();
                const beamPolygons: Array<{ key: string; points: string }> = [];

                for (const grp of beamGroups) {
                  if (grp.length < 2) continue;
                  const beamInputs: BeamSlotInput[] = grp.map((s) => ({
                    id: s.id,
                    startBeat: s.startBeat,
                    duration: s.duration,
                    flags: s.flags,
                    baseX: s.baseX,
                    minStep: s.minStep,
                    maxStep: s.maxStep,
                    minNoteY: s.minNoteY,
                    maxNoteY: s.maxNoteY,
                  }));
                  const layout = computeBeamedGroupGeometry(
                    beamInputs,
                    middleLineStep,
                    middleLineY,
                    S,
                  );
                  for (const s of grp) {
                    beamedSlotStemMap.set(s.id, {
                      stemUp: layout.stemUp,
                      stemX: layout.stemXById[s.id],
                      stemTipY: layout.stemTipYById[s.id],
                    });
                  }
                  layout.beams.forEach((b, bi) => {
                    beamPolygons.push({
                      key: `bm_${grp[0].id}_${b.level}_${bi}`,
                      points: b.points,
                    });
                  });
                }

                const chordRenders = slotBuilds.map((slot) => {
                  const beamedInfo = beamedSlotStemMap.get(slot.id);
                  const isBeamed = Boolean(beamedInfo);
                  const steps = slot.placements.map((p) => p.diatonicStep);
                  const stemUp = beamedInfo
                    ? beamedInfo.stemUp
                    : resolveChordStemDirection(steps, middleLineStep);

                  const noteOffsets = computeChordNoteOffsets(steps, stemUp, S);
                  const stemX = beamedInfo
                    ? beamedInfo.stemX
                    : getStemAnchorX(slot.baseX, stemUp, S);

                  const { stemStartY, stemTipY } = beamedInfo
                    ? {
                        stemStartY: stemUp ? slot.maxNoteY : slot.minNoteY,
                        stemTipY: beamedInfo.stemTipY,
                      }
                    : computeStemEndpointY(
                        slot.minNoteY,
                        slot.maxNoteY,
                        stemUp,
                        middleLineY,
                        S,
                      );

                  const positionedNotes = slot.placements.map((p, idx) => {
                    const nx = slot.baseX + noteOffsets[idx];
                    const ny = p.y;
                    systemNodePositions.set(p.seg.segmentId, {
                      nx,
                      ny,
                      stemUp,
                      clefKey,
                      noteId: p.seg.note.id,
                      barIdx,
                    });
                    return { ...p, nx, ny };
                  });

                  // Collect deduplicated ledger lines across all noteheads in this chord
                  const ledgerMap = new Map<string, { x1: number; x2: number; y: number }>();
                  for (const pn of positionedNotes) {
                    const halfW =
                      slot.noteheadKind === 'whole'
                        ? (1.6 * ENGRAVING.wholeNoteheadWidth) / 2
                        : ENGRAVING.ledgerHalfWidth;
                    const lys = computeLedgerLineYs(pn.diatonicStep, clefKey, staffTop, S);
                    for (const ly of lys) {
                      const x1 = pn.nx - halfW;
                      const x2 = pn.nx + halfW;
                      const lk = `${Math.round(x1 * 10)}_${Math.round(ly * 10)}`;
                      ledgerMap.set(lk, { x1, x2, y: ly });
                    }
                  }

                  const noteHalfW =
                    slot.noteheadKind === 'whole'
                      ? ENGRAVING.wholeNoteheadWidth / 2
                      : ENGRAVING.noteheadWidth / 2;
                  const chordMinLeftX = Math.min(...positionedNotes.map((pn) => pn.nx - noteHalfW));

                  const accidentalPlacements = layoutChordAccidentals(
                    positionedNotes
                      .filter((pn) => pn.accidental !== null)
                      .map((pn) => ({
                        id: pn.seg.segmentId,
                        diatonicStep: pn.diatonicStep,
                        y: pn.ny,
                        accidental: pn.accidental!,
                      })),
                    chordMinLeftX,
                    S,
                  );

                  const dotPlacements = slot.glyph.dotted
                    ? layoutChordDots(
                        positionedNotes.map((pn) => ({
                          diatonicStep: pn.diatonicStep,
                          x: pn.nx,
                          y: pn.ny,
                          kind: slot.noteheadKind,
                        })),
                        S,
                      )
                    : [];

                  return {
                    slot,
                    isBeamed,
                    stemUp,
                    stemX,
                    stemStartY,
                    stemTipY,
                    positionedNotes,
                    ledgerLines: Array.from(ledgerMap.values()),
                    accidentalPlacements,
                    dotPlacements,
                  };
                });

                return {
                  clefKey,
                  beamPolygons,
                  chordRenders,
                };
              });

              return {
                barIdx,
                barNum,
                barX,
                barStartBeat,
                barEndBeat,
                sectionHere,
                barSegments,
                clefEngravings,
              };
            });

            // Collect tie arcs within this system and across system breaks
            const systemTiePaths: Array<{ key: string; d: string }> = [];
            for (const barData of renderedBars) {
              for (const seg of barData.barSegments) {
                const currPos = systemNodePositions.get(seg.segmentId);
                if (!currPos) continue;

                if (seg.tiedToNext) {
                  const nextSegId = `${seg.note.id}_b${seg.barIdx + 1}`;
                  const nextPos = systemNodePositions.get(nextSegId);
                  if (nextPos) {
                    const tie = computeTiePath(
                      currPos.nx,
                      currPos.ny,
                      nextPos.nx,
                      nextPos.ny,
                      currPos.stemUp,
                      S,
                    );
                    systemTiePaths.push({
                      key: `tie_${seg.segmentId}_${nextSegId}`,
                      d: tie.d,
                    });
                  } else {
                    // Ties out across a system break
                    systemTiePaths.push({
                      key: `tie_out_${seg.segmentId}`,
                      d: computeHalfTiePath(currPos.nx, currPos.ny, 'outgoing', currPos.stemUp, S),
                    });
                  }
                }

                if (seg.tiedFromPrev) {
                  const prevBarIdx = seg.barIdx - 1;
                  if (prevBarIdx < firstBarIdx) {
                    // Ties in from the previous system
                    systemTiePaths.push({
                      key: `tie_in_${seg.segmentId}`,
                      d: computeHalfTiePath(currPos.nx, currPos.ny, 'incoming', currPos.stemUp, S),
                    });
                  }
                }
              }
            }

            return (
              <g
                key={sysIdx}
                data-sheet-system="true"
                data-system-top={Math.max(0, geo.sysTopY - 8)}
                data-system-bottom={Math.min(svgHeight, geo.sysTopY + systemHeight + 6)}
              >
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

                {renderedBars.map((barData) => {
                  const {
                    barIdx,
                    barNum,
                    barX,
                    barStartBeat,
                    barEndBeat,
                    sectionHere,
                    barSegments,
                    clefEngravings,
                  } = barData;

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
                        className={exportOnly ? undefined : 'cursor-pointer'}
                        onClick={exportOnly ? undefined : () => onSetRulerBeat?.(barStartBeat)}
                      >
                        {barNum}
                      </text>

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

                      {!exportOnly && (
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
                      )}

                      {barSegments.length === 0 && (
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

                      {barSegments.length > 0 &&
                        Array.from({ length: beatsPerBar }, (_, bInBar) => {
                          const bBeat = barStartBeat + bInBar;
                          const covered = barSegments.some(
                            (s) =>
                              bBeat >= s.startBeat - 0.05 &&
                              bBeat < s.startBeat + s.duration - 0.05,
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

                      {clefEngravings.map((ce) => (
                        <g key={ce.clefKey}>
                          {/* Beamed Sub-Beat Bars */}
                          {ce.beamPolygons.map((bm) => (
                            <polygon
                              key={bm.key}
                              points={bm.points}
                              fill={palette.ink}
                              pointerEvents="none"
                            />
                          ))}

                          {/* Chords & Individual Notes */}
                          {ce.chordRenders.map((cr) => {
                            const {
                              slot,
                              isBeamed,
                              stemUp,
                              stemX,
                              stemStartY,
                              stemTipY,
                              positionedNotes,
                              ledgerLines,
                              accidentalPlacements,
                              dotPlacements,
                            } = cr;

                            return (
                              <g key={slot.id}>
                                {/* Ledger Lines (1.6 * noteheadWidth at whole-S intervals) */}
                                {ledgerLines.map((ll, li) => (
                                  <line
                                    key={`ll_${li}`}
                                    x1={ll.x1}
                                    y1={ll.y}
                                    x2={ll.x2}
                                    y2={ll.y}
                                    stroke={palette.staffLine}
                                    strokeWidth="1.25"
                                    pointerEvents="none"
                                  />
                                ))}

                                {/* Stem (Anchored to notehead right edge if up, left edge if down; >= 3.5*S & middle line reach) */}
                                {slot.glyph.hasStem && (
                                  <line
                                    x1={stemX}
                                    y1={stemStartY}
                                    x2={stemX}
                                    y2={stemTipY}
                                    stroke={palette.ink}
                                    strokeWidth={ENGRAVING.stemWidth}
                                    strokeLinecap="butt"
                                    pointerEvents="none"
                                  />
                                )}

                                {/* Unbeamed Sub-Beat Flags (always curve right regardless of stem direction) */}
                                {!isBeamed &&
                                  slot.glyph.hasStem &&
                                  slot.glyph.flags > 0 &&
                                  Array.from({ length: slot.glyph.flags }, (_, fi) => (
                                    <path
                                      key={`fl_${fi}`}
                                      d={getFlagSvgPath(stemX, stemTipY, stemUp, fi, S)}
                                      fill={palette.ink}
                                      pointerEvents="none"
                                    />
                                  ))}

                                {/* Staggered Accidentals (Right-to-left from top note down) */}
                                {accidentalPlacements.map((acc) => (
                                  <AccidentalSvg
                                    key={`acc_${acc.id}`}
                                    type={acc.type}
                                    x={acc.x}
                                    y={acc.y}
                                    color={palette.ink}
                                  />
                                ))}

                                {/* Noteheads */}
                                {positionedNotes.map((pn) => {
                                  const isSelected = pn.seg.note.id === selectedNoteId;
                                  const isCurrentPlayingNote =
                                    !exportOnly &&
                                    isPlaying &&
                                    !layer.muted &&
                                    activeBeat >= pn.seg.startBeat - 0.02 &&
                                    activeBeat < pn.seg.startBeat + pn.seg.duration - 0.01;
                                  const headFill = isSelected
                                    ? palette.selectRing
                                    : isCurrentPlayingNote
                                      ? palette.activeNote
                                      : palette.ink;
                                  return (
                                    <g
                                      key={pn.seg.segmentId}
                                      className={exportOnly ? undefined : 'cursor-pointer'}
                                      onClick={
                                        exportOnly
                                          ? undefined
                                          : (e) => handleNoteTap(e, pn.seg.note)
                                      }
                                    >
                                      {isCurrentPlayingNote && !isSelected && (
                                        <circle
                                          data-export-ignore="true"
                                          cx={pn.nx}
                                          cy={pn.ny}
                                          r={1.15 * S}
                                          fill="none"
                                          stroke={palette.activeNote}
                                          strokeWidth="1.6"
                                          opacity={0.75}
                                        />
                                      )}

                                      {isSelected && (
                                        <circle
                                          cx={pn.nx}
                                          cy={pn.ny}
                                          r={1.25 * S}
                                          fill="none"
                                          stroke={palette.selectRing}
                                          strokeWidth="2"
                                        />
                                      )}

                                      <circle cx={pn.nx} cy={pn.ny} r={13} fill="transparent" />

                                      {slot.noteheadKind === 'whole' ? (
                                        <path
                                          d={getWholeNoteheadPath(pn.nx, pn.ny, S)}
                                          fill={headFill}
                                          fillRule="evenodd"
                                        />
                                      ) : slot.noteheadKind === 'half' ? (
                                        <path
                                          d={getHalfNoteheadPath(pn.nx, pn.ny, S)}
                                          fill={headFill}
                                          fillRule="evenodd"
                                        />
                                      ) : (
                                        <ellipse
                                          cx={pn.nx}
                                          cy={pn.ny}
                                          rx={ENGRAVING.noteheadWidth / 2}
                                          ry={ENGRAVING.noteheadHeight / 2}
                                          transform={`rotate(${ENGRAVING.noteheadTiltDeg} ${pn.nx} ${pn.ny})`}
                                          fill={headFill}
                                        />
                                      )}
                                    </g>
                                  );
                                })}

                                {/* Augmentation Dots (Space: centered; Line: shifted up 0.5*S) */}
                                {dotPlacements.map((dot, di) => (
                                  <circle
                                    key={`dot_${di}`}
                                    cx={dot.cx}
                                    cy={dot.cy}
                                    r={dot.r}
                                    fill={palette.ink}
                                    pointerEvents="none"
                                  />
                                ))}
                              </g>
                            );
                          })}
                        </g>
                      ))}

                      {hasCursor && (
                        <line
                          data-export-ignore="true"
                          data-sheet-playhead={!exportOnly ? 'true' : undefined}
                          data-sheet-layer-id={!exportOnly ? layer.id : undefined}
                          data-sheet-system-idx={!exportOnly ? String(sysIdx) : undefined}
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

                {/* Ties (Bezier arcs curving away from stem side) */}
                {systemTiePaths.map((tie) => (
                  <path
                    key={tie.key}
                    d={tie.d}
                    fill={palette.ink}
                    pointerEvents="none"
                  />
                ))}
              </g>
            );
          })}

          {!exportOnly && tool === 'insert' && hoverPreview && (
            <g data-export-ignore="true" pointerEvents="none" opacity={0.45}>
              <ellipse
                cx={hoverPreview.x}
                cy={hoverPreview.y}
                rx={ENGRAVING.noteheadWidth / 2}
                ry={ENGRAVING.noteheadHeight / 2}
                transform={`rotate(${ENGRAVING.noteheadTiltDeg} ${hoverPreview.x} ${hoverPreview.y})`}
                fill="#F59E0B"
              />
            </g>
          )}
        </svg>
  );
};

export const LayerSheetPage: React.FC<LayerSheetPageProps> = ({
  project,
  layer,
  containerWidth,
  defaultClefMode,
  clefOverride: controlledClefOverride,
  onChangeClefOverride,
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
  const pdfSvgRef = useRef<SVGSVGElement | null>(null);
  const [localClefOverride, setLocalClefOverride] = useState<ClefMode | 'inherit'>('inherit');
  const [exportingPdf, setExportingPdf] = useState(false);

  const clefOverride = controlledClefOverride ?? localClefOverride;
  const setClefOverride = (mode: ClefMode | 'inherit') => {
    if (onChangeClefOverride) {
      onChangeClefOverride(mode);
    } else {
      setLocalClefOverride(mode);
    }
  };

  const clefMode = resolveLayerClefMode(layer, defaultClefMode, clefOverride);
  const totalBars = Math.max(1, Math.ceil(project.bars));

  const layerNotesCount = useMemo(
    () => project.notes.filter((n) => n.layerId === layer.id).length,
    [project.notes, layer.id],
  );

  const svgWidth = Math.max(320, Math.min(1160, containerWidth - 28));
  const barsPerRow = useMemo(
    () => resolveBarsPerRow(barsPerRowOverride, svgWidth),
    [barsPerRowOverride, svgWidth],
  );

  const pdfBarsPerRow = totalBars > 4 ? 4 : barsPerRow;
  const pdfSvgWidth = totalBars > 4 ? 1120 : Math.max(760, svgWidth);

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
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      const targetSvg = pdfSvgRef.current ?? svgRef.current;
      if (!targetSvg) return;
      const safeSong = (project.name || 'score').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
      const safeLayer = (layer.name || 'layer').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
      await exportSvgSheetsToPdf([targetSvg], `${safeSong}_${safeLayer}_sheet.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  const instName = getInstrumentDefinition(layer.instrumentId).name;
  const effName = getEffectDefinition(layer.effectId).name;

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
            · {instName} · {effName} · {layerNotesCount} notes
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
        <EngravedSheetSvg
          svgRef={svgRef}
          project={project}
          layer={layer}
          svgWidth={svgWidth}
          barsPerRow={barsPerRow}
          clefMode={clefMode}
          keyFifths={keyFifths}
          paperTheme={paperTheme}
          tool={tool}
          insertDuration={insertDuration}
          accidentalChoice={accidentalChoice}
          selectedNoteId={selectedNoteId}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onChangeNotes={onChangeNotes}
          onSelectNote={onSelectNote}
          onSetRulerBeat={onSetRulerBeat}
          onAuditionNote={onAuditionNote}
        />
      </div>

      {/* Offscreen Print-Layout SVG (4 bars per row when bars > 4) */}
      {exportingPdf && (
        <div
          className="fixed -left-[99999px] top-0 pointer-events-none opacity-0"
          aria-hidden="true"
        >
          <EngravedSheetSvg
            svgRef={pdfSvgRef}
            project={project}
            layer={layer}
            svgWidth={pdfSvgWidth}
            barsPerRow={pdfBarsPerRow}
            clefMode={clefMode}
            keyFifths={keyFifths}
            paperTheme={paperTheme}
            exportOnly
          />
        </div>
      )}
    </section>
  );
};
