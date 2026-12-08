import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeHexColor } from '../constants/audioCatalog';
import type {
  IsolationRange,
  Layer,
  LayerVolumePoint,
  Section,
  SectionVolumePoint,
  SpeedPoint,
} from '../types/music';
import { makeId } from '../utils/projectStorage';
import {
  MAX_SPEED_BPM,
  MIN_SPEED_BPM,
  clampBpm,
  evaluateSpeedAtBeat,
  getSortedSpeedEnvelope,
} from '../utils/speedAutomation';
import {
  SvgChevronDown,
  SvgClear,
  SvgLock,
  SvgMute,
  SvgPan,
  SvgPlus,
  SvgSelect,
  SvgSpeedControl,
  SvgVolume,
  SvgZoomIn,
} from './Icons';

export type VolumeGraphTool = 'select' | 'add' | 'pan' | 'zoom';
export type VolumeGraphTab = 'layers' | 'section' | 'speed';

interface TimelineVolumePanelProps {
  layers: Layer[];
  sections: Section[];
  activeLayerId: string;
  bars: number;
  bpm: number;
  beatsPerBar: number;
  beatWidth: number;
  scrollX: number;
  labelWidth: number;
  gridWidth: number;
  snapStep: number;
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  isolation: IsolationRange;
  speedEnvelope?: SpeedPoint[];
  onChangeBpm: (bpm: number) => void;
  onChangeSpeedEnvelope: (next: SpeedPoint[]) => void;
  onPanHorizontal: (nextScrollX: number) => void;
  onZoomHorizontal: (factor: number, anchorCanvasX?: number) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onUpdateSection: (id: string, patch: Partial<Section>) => void;
  initialCollapsed?: boolean;
  initialTab?: VolumeGraphTab;
  initialTool?: VolumeGraphTool;
  onVolumeViewStateChange?: (state: {
    collapsed: boolean;
    activeTab: VolumeGraphTab;
    tool: VolumeGraphTool;
  }) => void;
}

interface InternalPoint {
  id: string;
  beat: number;
  volume: number;
}

interface SectionRenderEntry {
  section: Section;
  startBeat: number;
  endBeat: number;
  spanBeats: number;
  color: string;
  muted: boolean;
  locked: boolean;
  points: InternalPoint[];
}

const MAX_ENV_VOL = 1.5;
const GRAPH_HEIGHT = 148;
const PAD_TOP = 16;
const PAD_BOTTOM = 16;
const SPEED_ACCENT = '#10B981';

const TOOL_OPTIONS: Array<{
  id: VolumeGraphTool;
  label: string;
  description: string;
}> = [
  {
    id: 'select',
    label: 'Select Point',
    description: 'Select & drag existing points',
  },
  {
    id: 'add',
    label: 'Add Point',
    description: 'Click graph to add & drag points',
  },
  {
    id: 'pan',
    label: 'Pan',
    description: 'Drag horizontally to pan timeline',
  },
  {
    id: 'zoom',
    label: 'Zoom Horizontal',
    description: 'Click to zoom in, Shift/Right-click out',
  },
];

function renderToolIcon(tool: VolumeGraphTool, className = 'w-3.5 h-3.5') {
  if (tool === 'select') return <SvgSelect className={className} />;
  if (tool === 'add') return <SvgPlus className={className} />;
  if (tool === 'pan') return <SvgPan className={className} />;
  return <SvgZoomIn className={className} />;
}

export const TimelineVolumePanel: React.FC<TimelineVolumePanelProps> = ({
  layers,
  sections,
  activeLayerId,
  bars,
  bpm,
  beatsPerBar,
  beatWidth,
  scrollX,
  labelWidth,
  gridWidth,
  snapStep,
  rulerBeat,
  playheadBeat,
  isPlaying,
  isolation,
  speedEnvelope,
  onChangeBpm,
  onChangeSpeedEnvelope,
  onPanHorizontal,
  onZoomHorizontal,
  onUpdateLayer,
  onUpdateSection,
  initialCollapsed = true,
  initialTab = 'layers',
  initialTool = 'add',
  onVolumeViewStateChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const axisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const toolMenuRef = useRef<HTMLDivElement | null>(null);
  const prevRulerBeatRef = useRef<number>(rulerBeat);

  const [collapsed, setCollapsed] = useState<boolean>(initialCollapsed);
  const [activeTab, setActiveTab] = useState<VolumeGraphTab>(initialTab);
  const [tool, setTool] = useState<VolumeGraphTool>(initialTool);

  useEffect(() => {
    onVolumeViewStateChange?.({ collapsed, activeTab, tool });
  }, [activeTab, collapsed, onVolumeViewStateChange, tool]);
  const [toolMenuOpen, setToolMenuOpen] = useState<boolean>(false);
  const [focusedSectionId, setFocusedSectionId] = useState<string>(
    () => sections[0]?.id ?? '',
  );
  const [selectedPointRef, setSelectedPointRef] = useState<{
    tab: VolumeGraphTab;
    ownerId: string;
    pointId: string;
  } | null>(null);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [hoverInfo, setHoverInfo] = useState<{
    beat: number;
    value: number;
    hoveredPointId: string | null;
    hoveredOwnerId: string | null;
    outsideSection?: boolean;
  } | null>(null);

  const dragRef = useRef<
    | { kind: 'point'; tab: VolumeGraphTab; ownerId: string; pointId: string }
    | { kind: 'pan'; startX: number; origScrollX: number }
    | null
  >(null);

  const totalBeats = Math.max(1, bars * beatsPerBar);
  const baseBpm = clampBpm(bpm, 120);

  // Active layer automatically follows Timeline activeLayerId
  const activeLayer = useMemo(
    () => layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null,
    [activeLayerId, layers],
  );

  // Precompute all sections positioned along their beat ranges
  const sectionEntries: SectionRenderEntry[] = useMemo(
    () =>
      sections.map((sec) => {
        const startBeat = Math.max(0, (sec.barFrom - 1) * beatsPerBar);
        const spanBeats = Math.max(
          beatsPerBar,
          (sec.barTo - sec.barFrom + 1) * beatsPerBar,
        );
        const endBeat = startBeat + spanBeats;
        const pts: InternalPoint[] = (sec.volumeEnvelope ?? [])
          .map((p) => ({
            id: p.id,
            beat: startBeat + Math.max(0, Math.min(1, p.progress)) * spanBeats,
            volume: p.volume,
          }))
          .sort((a, b) => a.beat - b.beat);
        return {
          section: sec,
          startBeat,
          endBeat,
          spanBeats,
          color: normalizeHexColor(sec.color, '#38BDF8'),
          muted: sec.enabled === false,
          locked: Boolean(sec.locked || sec.volumeLocked),
          points: pts,
        };
      }),
    [beatsPerBar, sections],
  );

  // Sync focused section when rulerBeat actually moves into a section
  useEffect(() => {
    if (prevRulerBeatRef.current === rulerBeat) return;
    prevRulerBeatRef.current = rulerBeat;
    const matches = sectionEntries.filter(
      (e) => rulerBeat >= e.startBeat && rulerBeat <= e.endBeat,
    );
    if (matches.length > 0) {
      const preferred =
        matches.find((e) => e.section.id === focusedSectionId) ??
        matches[matches.length - 1];
      setFocusedSectionId(preferred.section.id);
    }
  }, [focusedSectionId, rulerBeat, sectionEntries]);

  // Keep focusedSectionId valid if sections are added/deleted
  useEffect(() => {
    if (sectionEntries.length === 0) {
      if (focusedSectionId !== '') setFocusedSectionId('');
      return;
    }
    if (!sectionEntries.some((e) => e.section.id === focusedSectionId)) {
      const atRuler = sectionEntries.find(
        (e) => rulerBeat >= e.startBeat && rulerBeat <= e.endBeat,
      );
      setFocusedSectionId(
        atRuler?.section.id ?? sectionEntries[0].section.id,
      );
    }
  }, [focusedSectionId, rulerBeat, sectionEntries]);

  const focusedSectionEntry = useMemo(
    () =>
      sectionEntries.find((e) => e.section.id === focusedSectionId) ??
      sectionEntries[0] ??
      null,
    [focusedSectionId, sectionEntries],
  );

  // Layer points for activeLayer
  const layerPoints: InternalPoint[] = useMemo(() => {
    if (!activeLayer) return [];
    return (activeLayer.volumeEnvelope ?? [])
      .map((p) => ({
        id: p.id,
        beat: Math.max(0, Math.min(totalBeats, p.beat)),
        volume: p.volume,
      }))
      .sort((a, b) => a.beat - b.beat);
  }, [activeLayer, totalBeats]);

  // Speed points normalized to project beats
  const speedPoints: SpeedPoint[] = useMemo(
    () =>
      getSortedSpeedEnvelope(speedEnvelope).map((p) => ({
        id: p.id,
        beat: Math.max(0, Math.min(totalBeats, p.beat)),
        bpm: clampBpm(p.bpm, baseBpm),
      })),
    [baseBpm, speedEnvelope, totalBeats],
  );

  // Keep selectedPointRef valid across tab/layer/section/speed updates
  useEffect(() => {
    if (!selectedPointRef) return;
    if (selectedPointRef.tab !== activeTab) {
      setSelectedPointRef(null);
      return;
    }
    if (activeTab === 'layers') {
      if (
        !activeLayer ||
        selectedPointRef.ownerId !== activeLayer.id ||
        !layerPoints.some((p) => p.id === selectedPointRef.pointId)
      ) {
        setSelectedPointRef(null);
      }
    } else if (activeTab === 'speed') {
      if (
        selectedPointRef.ownerId !== 'speed' ||
        !speedPoints.some((p) => p.id === selectedPointRef.pointId)
      ) {
        setSelectedPointRef(null);
      }
    } else {
      const owner = sectionEntries.find(
        (e) => e.section.id === selectedPointRef.ownerId,
      );
      if (!owner || !owner.points.some((p) => p.id === selectedPointRef.pointId)) {
        setSelectedPointRef(null);
      }
    }
  }, [activeLayer, activeTab, layerPoints, sectionEntries, selectedPointRef, speedPoints]);

  // Close tool menu on outside click / Escape
  useEffect(() => {
    if (!toolMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!toolMenuRef.current?.contains(e.target as Node)) {
        setToolMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toolMenuOpen]);

  const commitLayerPoints = useCallback(
    (layer: Layer, next: InternalPoint[]) => {
      const sorted = [...next].sort((a, b) => a.beat - b.beat);
      const nextEnv: LayerVolumePoint[] = sorted.map((p) => ({
        id: p.id,
        beat: Math.max(0, Math.min(totalBeats, p.beat)),
        volume: p.volume,
      }));
      onUpdateLayer(layer.id, { volumeEnvelope: nextEnv });
    },
    [onUpdateLayer, totalBeats],
  );

  const commitSectionPoints = useCallback(
    (entry: SectionRenderEntry, next: InternalPoint[]) => {
      const sorted = [...next].sort((a, b) => a.beat - b.beat);
      const nextEnv: SectionVolumePoint[] = sorted.map((p) => ({
        id: p.id,
        progress: Math.max(
          0,
          Math.min(
            1,
            (p.beat - entry.startBeat) / Math.max(0.25, entry.spanBeats),
          ),
        ),
        volume: p.volume,
      }));
      onUpdateSection(entry.section.id, { volumeEnvelope: nextEnv });
    },
    [onUpdateSection],
  );

  const commitSpeedPoints = useCallback(
    (next: SpeedPoint[]) => {
      const sorted = [...next]
        .map((p) => ({
          id: p.id,
          beat: Math.max(0, Math.min(totalBeats, p.beat)),
          bpm: clampBpm(p.bpm, baseBpm),
        }))
        .sort((a, b) => a.beat - b.beat);
      onChangeSpeedEnvelope(sorted);
    },
    [baseBpm, onChangeSpeedEnvelope, totalBeats],
  );

  const plotH = Math.max(40, GRAPH_HEIGHT - PAD_TOP - PAD_BOTTOM);

  const beatToPx = useCallback(
    (beat: number) => beat * beatWidth - scrollX,
    [beatWidth, scrollX],
  );

  const pxToBeat = useCallback(
    (px: number) => Math.max(0, (scrollX + px) / beatWidth),
    [beatWidth, scrollX],
  );

  const volToPy = useCallback(
    (vol: number) =>
      PAD_TOP +
      (1 - Math.max(0, Math.min(MAX_ENV_VOL, vol)) / MAX_ENV_VOL) * plotH,
    [plotH],
  );

  const pyToVol = useCallback(
    (py: number) => {
      const ratio = 1 - (py - PAD_TOP) / plotH;
      return Math.max(
        0,
        Math.min(MAX_ENV_VOL, Number((ratio * MAX_ENV_VOL).toFixed(3))),
      );
    },
    [plotH],
  );

  const bpmToPy = useCallback(
    (valBpm: number) => {
      const clamped = Math.max(MIN_SPEED_BPM, Math.min(MAX_SPEED_BPM, valBpm));
      const norm = (clamped - MIN_SPEED_BPM) / (MAX_SPEED_BPM - MIN_SPEED_BPM);
      return PAD_TOP + (1 - norm) * plotH;
    },
    [plotH],
  );

  const pyToBpm = useCallback(
    (py: number) => {
      const ratio = Math.max(0, Math.min(1, 1 - (py - PAD_TOP) / plotH));
      const raw = MIN_SPEED_BPM + ratio * (MAX_SPEED_BPM - MIN_SPEED_BPM);
      return clampBpm(Math.round(raw), baseBpm);
    },
    [baseBpm, plotH],
  );

  const snapBeatInRange = useCallback(
    (rawBeat: number, minBeat: number, maxBeat: number) => {
      const clamped = Math.max(minBeat, Math.min(maxBeat, rawBeat));
      const snapped =
        minBeat + Math.round((clamped - minBeat) / snapStep) * snapStep;
      return Math.max(minBeat, Math.min(maxBeat, Number(snapped.toFixed(4))));
    },
    [snapStep],
  );

  const evaluatePointsAtBeat = useCallback(
    (pts: InternalPoint[], beat: number): number => {
      if (pts.length === 0) return 1;
      if (pts.length === 1) return pts[0].volume;
      if (beat <= pts[0].beat) return pts[0].volume;
      const last = pts[pts.length - 1];
      if (beat >= last.beat) return last.volume;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (beat >= a.beat && beat <= b.beat) {
          const d = b.beat - a.beat;
          if (d <= 0.0001) return b.volume;
          const t = (beat - a.beat) / d;
          return a.volume + (b.volume - a.volume) * t;
        }
      }
      return last.volume;
    },
    [],
  );

  const findSectionAtBeat = useCallback(
    (beat: number): SectionRenderEntry | null => {
      const matches = sectionEntries.filter(
        (e) => beat >= e.startBeat - 0.001 && beat <= e.endBeat + 0.001,
      );
      if (matches.length === 0) return null;
      return (
        matches.find((e) => e.section.id === focusedSectionId) ??
        matches[matches.length - 1]
      );
    },
    [focusedSectionId, sectionEntries],
  );

  const formatBeatPos = useCallback(
    (beat: number): string => {
      const absBeat = Math.max(0, beat);
      const bar = Math.floor(absBeat / beatsPerBar) + 1;
      const beatInBar = (absBeat % beatsPerBar) + 1;
      return `B${bar}.${Number(beatInBar.toFixed(2))}`;
    },
    [beatsPerBar],
  );

  // Render Left Y-Axis Scale aligned with Piano Keys column
  useEffect(() => {
    if (collapsed) return;
    const canvas = axisCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(labelWidth * dpr);
    canvas.height = Math.floor(GRAPH_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, labelWidth, GRAPH_HEIGHT);

    ctx.fillStyle = '#131722';
    ctx.fillRect(0, 0, labelWidth, GRAPH_HEIGHT);

    if (activeTab === 'speed') {
      const bpmLevels = [20, 120, 220, 320];
      for (const tick of bpmLevels) {
        const py = bpmToPy(tick);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${tick}`, labelWidth - 8, py);
      }

      ctx.fillStyle = SPEED_ACCENT;
      ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('BPM', 8, GRAPH_HEIGHT - 3);
    } else {
      const volLevels = [0, 0.5, 1.0, 1.5];
      for (const v of volLevels) {
        const py = volToPy(v);
        const isUnity = Math.abs(v - 1.0) < 0.001;
        ctx.fillStyle = isUnity ? '#FBBF24' : '#94A3B8';
        ctx.font = `${isUnity ? '700' : '500'} 10px "JetBrains Mono", monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.round(v * 100)}%`, labelWidth - 8, py);
      }

      ctx.fillStyle = '#64748B';
      ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('VOL', 8, GRAPH_HEIGHT - 3);
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(labelWidth - 0.5, 0);
    ctx.lineTo(labelWidth - 0.5, GRAPH_HEIGHT);
    ctx.stroke();
  }, [activeTab, bpmToPy, collapsed, labelWidth, volToPy]);

  // Render Synchronized Volume Curve Canvas
  useEffect(() => {
    if (collapsed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = Math.max(100, gridWidth);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(GRAPH_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, GRAPH_HEIGHT);

    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(0, 0, width, GRAPH_HEIGHT);

    // Helper to draw one curve + gradient + control points for a range
    const drawCurveAndPoints = (
      pts: InternalPoint[],
      startBeat: number,
      endBeat: number,
      color: string,
      muted: boolean,
      ownerId: string,
      isFocused: boolean,
    ) => {
      const curvePts: Array<{ px: number; py: number }> = [];
      if (pts.length === 0) {
        const py = volToPy(1);
        curvePts.push(
          { px: beatToPx(startBeat), py },
          { px: beatToPx(endBeat), py },
        );
      } else {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (first.beat > startBeat + 0.0001) {
          curvePts.push({ px: beatToPx(startBeat), py: volToPy(first.volume) });
        }
        for (const pt of pts) {
          curvePts.push({ px: beatToPx(pt.beat), py: volToPy(pt.volume) });
        }
        if (last.beat < endBeat - 0.0001) {
          curvePts.push({ px: beatToPx(endBeat), py: volToPy(last.volume) });
        }
      }

      if (curvePts.length >= 2) {
        const zeroY = volToPy(0);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(curvePts[0].px, zeroY);
        for (const cp of curvePts) {
          ctx.lineTo(cp.px, cp.py);
        }
        ctx.lineTo(curvePts[curvePts.length - 1].px, zeroY);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, PAD_TOP, 0, PAD_TOP + plotH);
        grad.addColorStop(0, isFocused ? `${color}54` : `${color}34`);
        grad.addColorStop(1, `${color}08`);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = muted ? '#64748B' : color;
        ctx.lineWidth = pts.length === 0 ? 1.5 : isFocused ? 2.5 : 2;
        if (pts.length === 0) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        curvePts.forEach((cp, idx) => {
          if (idx === 0) ctx.moveTo(cp.px, cp.py);
          else ctx.lineTo(cp.px, cp.py);
        });
        ctx.stroke();
        ctx.restore();
      }

      for (const pt of pts) {
        const px = beatToPx(pt.beat);
        if (px < -18 || px > width + 18) continue;
        const py = volToPy(pt.volume);
        const isSelected =
          selectedPointRef?.tab === activeTab &&
          selectedPointRef.ownerId === ownerId &&
          selectedPointRef.pointId === pt.id;
        const isHovered =
          hoverInfo?.hoveredPointId === pt.id &&
          hoverInfo?.hoveredOwnerId === ownerId;

        if (isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(px, py, 9.5, 0, Math.PI * 2);
          ctx.fillStyle = `${color}33`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(px, py, isSelected ? 6 : 5, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? '#FFFFFF' : color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#090C12';
        ctx.stroke();

        if (isSelected || isHovered) {
          const label = `${Math.round(pt.volume * 100)}%`;
          ctx.font = '700 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(label).width + 10;
          const bx = Math.max(2, Math.min(width - tw - 2, px - tw / 2));
          const by = py < PAD_TOP + 22 ? py + 11 : py - 21;
          ctx.fillStyle = 'rgba(11, 14, 20, 0.92)';
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 16, 4);
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#F8FAFC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, bx + tw / 2, by + 8);
        }
      }
    };

    // Vertical Bar & Beat Gridlines synced with Note Graph
    const firstBeat = Math.max(0, Math.floor(scrollX / beatWidth));
    const lastBeat = Math.min(
      Math.ceil(totalBeats),
      Math.ceil((scrollX + width) / beatWidth),
    );

    for (let b = firstBeat; b <= lastBeat; b++) {
      const x = beatToPx(b);
      const isBar = b % beatsPerBar === 0;

      if (hoverInfo && Math.floor(hoverInfo.beat) === b && b < totalBeats) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.fillRect(x, PAD_TOP, beatWidth, plotH);
      }

      if (isPlaying && Math.floor(playheadBeat) === b && b < totalBeats) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
        ctx.fillRect(x, PAD_TOP, beatWidth, plotH);
      }

      ctx.strokeStyle = isBar
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, PAD_TOP);
      ctx.lineTo(x + 0.5, PAD_TOP + plotH);
      ctx.stroke();

      if (isBar && b < totalBeats) {
        const barNum = Math.floor(b / beatsPerBar) + 1;
        ctx.fillStyle = '#64748B';
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`B${barNum}`, x + 3, PAD_TOP + plotH + 3);
      }
    }

    if (activeTab === 'speed') {
      // Horizontal BPM Guide Lines (20, 120, 220, 320 + Base BPM dashed reference)
      const bpmLevels = [20, 120, 220, 320];
      for (const tick of bpmLevels) {
        const py = bpmToPy(tick);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
        ctx.stroke();
      }
      const basePy = bpmToPy(baseBpm);
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(0, basePy);
      ctx.lineTo(width, basePy);
      ctx.stroke();
      ctx.restore();

      // Subtle section region headers & guides so parts of music are visible in Speed Control
      for (const entry of sectionEntries) {
        const sx1 = beatToPx(entry.startBeat);
        const sx2 = beatToPx(entry.endBeat);
        if (sx2 < -20 || sx1 > width + 20) continue;
        const drawX = Math.max(0, sx1);
        const drawW = Math.min(width, sx2) - drawX;
        if (drawW > 1) {
          ctx.fillStyle = `${entry.color}14`;
          ctx.fillRect(drawX, 0, drawW, PAD_TOP - 1);
          ctx.fillStyle = `${entry.color}88`;
          ctx.fillRect(drawX, 0, drawW, 1.5);
          if (drawW > 28) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(drawX + 2, 0, drawW - 4, PAD_TOP);
            ctx.clip();
            ctx.fillStyle = '#CBD5E1';
            ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(entry.section.name, drawX + 5, 8.5);
            ctx.restore();
          }
        }
        ctx.save();
        ctx.strokeStyle = `${entry.color}40`;
        ctx.lineWidth = 1;
        if (sx1 >= 0 && sx1 <= width) {
          ctx.beginPath();
          ctx.moveTo(sx1, 0);
          ctx.lineTo(sx1, PAD_TOP + plotH);
          ctx.stroke();
        }
        if (sx2 >= 0 && sx2 <= width) {
          ctx.beginPath();
          ctx.moveTo(sx2, 0);
          ctx.lineTo(sx2, PAD_TOP + plotH);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw Speed BPM Curve & Nodes
      const curvePts: Array<{ px: number; py: number }> = [];
      if (speedPoints.length === 0) {
        const py = bpmToPy(baseBpm);
        curvePts.push({ px: beatToPx(0), py }, { px: beatToPx(totalBeats), py });
      } else {
        const first = speedPoints[0];
        const last = speedPoints[speedPoints.length - 1];
        if (first.beat > 0.0001) {
          curvePts.push({ px: beatToPx(0), py: bpmToPy(first.bpm) });
        }
        for (const pt of speedPoints) {
          curvePts.push({ px: beatToPx(pt.beat), py: bpmToPy(pt.bpm) });
        }
        if (last.beat < totalBeats - 0.0001) {
          curvePts.push({ px: beatToPx(totalBeats), py: bpmToPy(last.bpm) });
        }
      }

      if (curvePts.length >= 2) {
        const bottomY = PAD_TOP + plotH;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(curvePts[0].px, bottomY);
        for (const cp of curvePts) {
          ctx.lineTo(cp.px, cp.py);
        }
        ctx.lineTo(curvePts[curvePts.length - 1].px, bottomY);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, PAD_TOP, 0, bottomY);
        grad.addColorStop(0, `${SPEED_ACCENT}52`);
        grad.addColorStop(1, `${SPEED_ACCENT}08`);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = SPEED_ACCENT;
        ctx.lineWidth = speedPoints.length === 0 ? 1.5 : 2.5;
        if (speedPoints.length === 0) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        curvePts.forEach((cp, idx) => {
          if (idx === 0) ctx.moveTo(cp.px, cp.py);
          else ctx.lineTo(cp.px, cp.py);
        });
        ctx.stroke();
        ctx.restore();
      }

      for (const pt of speedPoints) {
        const px = beatToPx(pt.beat);
        if (px < -18 || px > width + 18) continue;
        const py = bpmToPy(pt.bpm);
        const isSelected =
          selectedPointRef?.tab === 'speed' &&
          selectedPointRef.pointId === pt.id;
        const isHovered =
          hoverInfo?.hoveredPointId === pt.id &&
          hoverInfo?.hoveredOwnerId === 'speed';

        if (isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(px, py, 9.5, 0, Math.PI * 2);
          ctx.fillStyle = `${SPEED_ACCENT}33`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(px, py, isSelected ? 6 : 5, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? '#FFFFFF' : SPEED_ACCENT;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#090C12';
        ctx.stroke();

        if (isSelected || isHovered) {
          const label = `${Math.round(pt.bpm)} BPM`;
          ctx.font = '700 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(label).width + 10;
          const bx = Math.max(2, Math.min(width - tw - 2, px - tw / 2));
          const by = py < PAD_TOP + 22 ? py + 11 : py - 21;
          ctx.fillStyle = 'rgba(11, 14, 20, 0.92)';
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 16, 4);
          ctx.fill();
          ctx.strokeStyle = SPEED_ACCENT;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#F8FAFC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, bx + tw / 2, by + 8);
        }
      }
    } else {
      // Horizontal Volume Guide Lines
      const volLevels = [0, 0.5, 1.0, 1.5];
      for (const v of volLevels) {
        const py = volToPy(v);
        const isUnity = Math.abs(v - 1.0) < 0.001;
        ctx.save();
        ctx.strokeStyle = isUnity
          ? 'rgba(245, 158, 11, 0.4)'
          : 'rgba(255, 255, 255, 0.07)';
        ctx.lineWidth = isUnity ? 1.25 : 1;
        if (isUnity) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
        ctx.stroke();
        ctx.restore();
      }

      if (activeTab === 'section') {
        // Dim areas outside any section so each section volume curve aligns directly under its section
        const coveredIntervals = sectionEntries
          .map((e) => [e.startBeat, e.endBeat] as [number, number])
          .sort((a, b) => a[0] - b[0]);
        const merged: Array<[number, number]> = [];
        for (const iv of coveredIntervals) {
          if (merged.length === 0 || iv[0] > merged[merged.length - 1][1]) {
            merged.push([iv[0], iv[1]]);
          } else {
            merged[merged.length - 1][1] = Math.max(
              merged[merged.length - 1][1],
              iv[1],
            );
          }
        }
        ctx.fillStyle = 'rgba(4, 7, 13, 0.58)';
        let cursorBeat = 0;
        for (const [sB, eB] of merged) {
          if (sB > cursorBeat) {
            const x1 = beatToPx(cursorBeat);
            const x2 = beatToPx(sB);
            if (x2 > 0 && x1 < width) {
              ctx.fillRect(
                Math.max(0, x1),
                PAD_TOP,
                Math.min(width, x2) - Math.max(0, x1),
                plotH,
              );
            }
          }
          cursorBeat = Math.max(cursorBeat, eB);
        }
        if (cursorBeat < totalBeats) {
          const x1 = beatToPx(cursorBeat);
          const x2 = beatToPx(totalBeats);
          if (x2 > 0 && x1 < width) {
            ctx.fillRect(
              Math.max(0, x1),
              PAD_TOP,
              Math.min(width, x2) - Math.max(0, x1),
              plotH,
            );
          }
        }

        // Render each section's header band, boundaries, and curve directly under its bars
        for (const entry of sectionEntries) {
          const sx1 = beatToPx(entry.startBeat);
          const sx2 = beatToPx(entry.endBeat);
          if (sx2 < -20 || sx1 > width + 20) continue;

          const isFocused = entry.section.id === focusedSectionEntry?.section.id;
          const drawX = Math.max(0, sx1);
          const drawW = Math.min(width, sx2) - drawX;

          if (drawW > 1) {
            // Top strip matching section region under ruler
            ctx.fillStyle = isFocused ? `${entry.color}2E` : `${entry.color}18`;
            ctx.fillRect(drawX, 0, drawW, PAD_TOP - 1);
            ctx.fillStyle = entry.muted ? '#64748B' : entry.color;
            ctx.fillRect(drawX, 0, drawW, isFocused ? 2.5 : 1.5);

            if (drawW > 26) {
              ctx.save();
              ctx.beginPath();
              ctx.rect(drawX + 2, 0, drawW - 4, PAD_TOP);
              ctx.clip();
              ctx.fillStyle = isFocused ? '#F8FAFC' : '#CBD5E1';
              ctx.font = `${isFocused ? '700' : '600'} 10px "Plus Jakarta Sans", sans-serif`;
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              const suffix = entry.locked
                ? ' (Locked)'
                : entry.muted
                  ? ' (Muted)'
                  : '';
              ctx.fillText(`${entry.section.name}${suffix}`, drawX + 5, 8.5);
              ctx.restore();
            }
          }

          // Section boundary verticals
          ctx.save();
          ctx.strokeStyle = isFocused ? entry.color : `${entry.color}88`;
          ctx.lineWidth = isFocused ? 1.5 : 1;
          if (sx1 >= 0 && sx1 <= width) {
            ctx.beginPath();
            ctx.moveTo(sx1, 0);
            ctx.lineTo(sx1, PAD_TOP + plotH);
            ctx.stroke();
          }
          if (sx2 >= 0 && sx2 <= width) {
            ctx.beginPath();
            ctx.moveTo(sx2, 0);
            ctx.lineTo(sx2, PAD_TOP + plotH);
            ctx.stroke();
          }
          ctx.restore();

          drawCurveAndPoints(
            entry.points,
            entry.startBeat,
            entry.endBeat,
            entry.color,
            entry.muted,
            entry.section.id,
            isFocused,
          );
        }
      } else if (activeLayer) {
        const layerColor = normalizeHexColor(activeLayer.color, '#F59E0B');
        drawCurveAndPoints(
          layerPoints,
          0,
          totalBeats,
          layerColor,
          Boolean(activeLayer.muted),
          activeLayer.id,
          true,
        );
      }
    }

    // Song end shade
    const songEndX = beatToPx(totalBeats);
    if (songEndX < width) {
      ctx.fillStyle = 'rgba(5, 7, 11, 0.72)';
      ctx.fillRect(
        Math.max(0, songEndX),
        PAD_TOP,
        width - Math.max(0, songEndX),
        plotH,
      );
    }

    // Point A-B isolation outside shade
    if (isolation.enabled) {
      const aX = beatToPx(Math.min(isolation.pointABeat, isolation.pointBBeat));
      const bX = beatToPx(Math.max(isolation.pointABeat, isolation.pointBBeat));
      ctx.fillStyle = 'rgba(4, 7, 13, 0.45)';
      if (aX > 0) ctx.fillRect(0, PAD_TOP, Math.min(width, aX), plotH);
      if (bX < width) {
        ctx.fillRect(
          Math.max(0, bX),
          PAD_TOP,
          width - Math.max(0, bX),
          plotH,
        );
      }
    }

    // Playhead / Ruler vertical marker synced with Note Graph
    const activeBeat = isPlaying ? playheadBeat : rulerBeat;
    const lineX = beatToPx(activeBeat);
    if (lineX >= -2 && lineX <= width + 2) {
      ctx.strokeStyle = isPlaying ? '#10B981' : '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lineX, 0);
      ctx.lineTo(lineX, GRAPH_HEIGHT);
      ctx.stroke();
    }
  }, [
    activeLayer,
    activeTab,
    baseBpm,
    beatToPx,
    beatWidth,
    beatsPerBar,
    bpmToPy,
    collapsed,
    focusedSectionEntry,
    gridWidth,
    hoverInfo,
    isPlaying,
    isolation.enabled,
    isolation.pointABeat,
    isolation.pointBBeat,
    layerPoints,
    playheadBeat,
    plotH,
    rulerBeat,
    scrollX,
    sectionEntries,
    selectedPointRef,
    speedPoints,
    totalBeats,
    volToPy,
  ]);

  const findPointHit = useCallback(
    (
      cx: number,
      cy: number,
    ): {
      ownerId: string;
      pointId: string;
      beat: number;
      value: number;
      locked: boolean;
    } | null => {
      if (activeTab === 'layers') {
        if (!activeLayer) return null;
        let best: InternalPoint | null = null;
        let bestDist = 14;
        for (const pt of layerPoints) {
          const d = Math.hypot(cx - beatToPx(pt.beat), cy - volToPy(pt.volume));
          if (d <= bestDist) {
            bestDist = d;
            best = pt;
          }
        }
        return best
          ? {
              ownerId: activeLayer.id,
              pointId: best.id,
              beat: best.beat,
              value: best.volume,
              locked: Boolean(activeLayer.locked || activeLayer.volumeLocked),
            }
          : null;
      }

      if (activeTab === 'speed') {
        let best: SpeedPoint | null = null;
        let bestDist = 14;
        for (const pt of speedPoints) {
          const d = Math.hypot(cx - beatToPx(pt.beat), cy - bpmToPy(pt.bpm));
          if (d <= bestDist) {
            bestDist = d;
            best = pt;
          }
        }
        return best
          ? {
              ownerId: 'speed',
              pointId: best.id,
              beat: best.beat,
              value: best.bpm,
              locked: false,
            }
          : null;
      }

      // In Section tab, prioritize focused section if overlapping, else search all sections
      const orderedEntries = focusedSectionEntry
        ? [
            ...sectionEntries.filter(
              (e) => e.section.id !== focusedSectionEntry.section.id,
            ),
            focusedSectionEntry,
          ]
        : sectionEntries;

      let bestMatch: {
        ownerId: string;
        pointId: string;
        beat: number;
        value: number;
        locked: boolean;
      } | null = null;
      let bestDist = 14;
      for (const entry of orderedEntries) {
        for (const pt of entry.points) {
          const d = Math.hypot(cx - beatToPx(pt.beat), cy - volToPy(pt.volume));
          if (d <= bestDist) {
            bestDist = d;
            bestMatch = {
              ownerId: entry.section.id,
              pointId: pt.id,
              beat: pt.beat,
              value: pt.volume,
              locked: entry.locked,
            };
          }
        }
      }
      return bestMatch;
    },
    [
      activeLayer,
      activeTab,
      beatToPx,
      bpmToPy,
      focusedSectionEntry,
      layerPoints,
      sectionEntries,
      speedPoints,
      volToPy,
    ],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    // Pan tool or middle mouse drags synchronized Timeline horizontal scroll
    if (e.button === 1 || (tool === 'pan' && e.button === 0)) {
      canvas.setPointerCapture(e.pointerId);
      dragRef.current = { kind: 'pan', startX: e.clientX, origScrollX: scrollX };
      setIsPanning(true);
      return;
    }

    // Zoom Horizontal tool zooms synchronized Timeline & Graph around cursor
    if (tool === 'zoom') {
      if (e.button === 2 || e.shiftKey || e.altKey) {
        onZoomHorizontal(1 / 1.5, cx);
      } else if (e.button === 0) {
        onZoomHorizontal(1.5, cx);
      }
      return;
    }

    const rawBeat = pxToBeat(cx);

    // Right-click deletes point in Select / Add modes
    if (e.button === 2) {
      const hit = findPointHit(cx, cy);
      if (hit) {
        if (activeTab === 'section') setFocusedSectionId(hit.ownerId);
        if (!hit.locked) {
          if (activeTab === 'layers' && activeLayer) {
            commitLayerPoints(
              activeLayer,
              layerPoints.filter((p) => p.id !== hit.pointId),
            );
          } else if (activeTab === 'speed') {
            commitSpeedPoints(speedPoints.filter((p) => p.id !== hit.pointId));
          } else {
            const entry = sectionEntries.find((s) => s.section.id === hit.ownerId);
            if (entry) {
              commitSectionPoints(
                entry,
                entry.points.filter((p) => p.id !== hit.pointId),
              );
            }
          }
          if (selectedPointRef?.pointId === hit.pointId) {
            setSelectedPointRef(null);
          }
        }
      }
      return;
    }

    const hit = findPointHit(cx, cy);
    if (hit) {
      if (activeTab === 'section') {
        setFocusedSectionId(hit.ownerId);
      }
      setSelectedPointRef({
        tab: activeTab,
        ownerId: hit.ownerId,
        pointId: hit.pointId,
      });
      if (!hit.locked) {
        canvas.setPointerCapture(e.pointerId);
        dragRef.current = {
          kind: 'point',
          tab: activeTab,
          ownerId: hit.ownerId,
          pointId: hit.pointId,
        };
      }
      return;
    }

    if (tool === 'select') {
      setSelectedPointRef(null);
      if (activeTab === 'section') {
        const secAtBeat = findSectionAtBeat(rawBeat);
        if (secAtBeat) setFocusedSectionId(secAtBeat.section.id);
      }
      return;
    }

    // Add Point tool
    if (activeTab === 'layers') {
      if (!activeLayer || activeLayer.locked || activeLayer.volumeLocked) return;
      if (rawBeat < -0.1 || rawBeat > totalBeats + 0.1) return;

      const newBeat = snapBeatInRange(rawBeat, 0, totalBeats);
      const newVol = pyToVol(cy);
      const newPt: InternalPoint = {
        id: makeId('vp'),
        beat: newBeat,
        volume: newVol,
      };

      let next: InternalPoint[];
      if (layerPoints.length === 0) {
        const seeded: InternalPoint[] = [];
        if (newBeat > 0.05) {
          seeded.push({ id: makeId('vp'), beat: 0, volume: 1 });
        }
        seeded.push(newPt);
        if (newBeat < totalBeats - 0.05) {
          seeded.push({ id: makeId('vp'), beat: totalBeats, volume: 1 });
        }
        next = seeded;
      } else {
        next = [...layerPoints, newPt].sort((a, b) => a.beat - b.beat);
      }

      canvas.setPointerCapture(e.pointerId);
      commitLayerPoints(activeLayer, next);
      setSelectedPointRef({
        tab: 'layers',
        ownerId: activeLayer.id,
        pointId: newPt.id,
      });
      dragRef.current = {
        kind: 'point',
        tab: 'layers',
        ownerId: activeLayer.id,
        pointId: newPt.id,
      };
      return;
    }

    if (activeTab === 'speed') {
      if (rawBeat < -0.1 || rawBeat > totalBeats + 0.1) return;

      const newBeat = snapBeatInRange(rawBeat, 0, totalBeats);
      const newBpm = pyToBpm(cy);
      const newPt: SpeedPoint = {
        id: makeId('sp'),
        beat: newBeat,
        bpm: newBpm,
      };

      let next: SpeedPoint[];
      if (speedPoints.length === 0) {
        const seeded: SpeedPoint[] = [];
        if (newBeat > 0.05) {
          seeded.push({ id: makeId('sp'), beat: 0, bpm: baseBpm });
        }
        seeded.push(newPt);
        if (newBeat < totalBeats - 0.05) {
          seeded.push({ id: makeId('sp'), beat: totalBeats, bpm: baseBpm });
        }
        next = seeded;
      } else {
        next = [...speedPoints, newPt].sort((a, b) => a.beat - b.beat);
      }

      canvas.setPointerCapture(e.pointerId);
      commitSpeedPoints(next);
      setSelectedPointRef({
        tab: 'speed',
        ownerId: 'speed',
        pointId: newPt.id,
      });
      dragRef.current = {
        kind: 'point',
        tab: 'speed',
        ownerId: 'speed',
        pointId: newPt.id,
      };
      return;
    }

    // Add Point inside the Section where the beat belongs
    const targetEntry = findSectionAtBeat(rawBeat);
    if (!targetEntry) return;
    setFocusedSectionId(targetEntry.section.id);
    if (targetEntry.locked) return;

    const newBeat = snapBeatInRange(
      rawBeat,
      targetEntry.startBeat,
      targetEntry.endBeat,
    );
    const newVol = pyToVol(cy);
    const newPt: InternalPoint = {
      id: makeId('vp'),
      beat: newBeat,
      volume: newVol,
    };

    let next: InternalPoint[];
    if (targetEntry.points.length === 0) {
      const seeded: InternalPoint[] = [];
      if (newBeat > targetEntry.startBeat + 0.05) {
        seeded.push({
          id: makeId('vp'),
          beat: targetEntry.startBeat,
          volume: 1,
        });
      }
      seeded.push(newPt);
      if (newBeat < targetEntry.endBeat - 0.05) {
        seeded.push({
          id: makeId('vp'),
          beat: targetEntry.endBeat,
          volume: 1,
        });
      }
      next = seeded;
    } else {
      next = [...targetEntry.points, newPt].sort((a, b) => a.beat - b.beat);
    }

    canvas.setPointerCapture(e.pointerId);
    commitSectionPoints(targetEntry, next);
    setSelectedPointRef({
      tab: 'section',
      ownerId: targetEntry.section.id,
      pointId: newPt.id,
    });
    dragRef.current = {
      kind: 'point',
      tab: 'section',
      ownerId: targetEntry.section.id,
      pointId: newPt.id,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    if (dragRef.current?.kind === 'pan') {
      const dx = e.clientX - dragRef.current.startX;
      onPanHorizontal(dragRef.current.origScrollX - dx);
      return;
    }

    if (dragRef.current?.kind === 'point') {
      const drag = dragRef.current;
      if (drag.tab === 'speed') {
        const snappedBeat = snapBeatInRange(pxToBeat(cx), 0, totalBeats);
        const nextBpm = pyToBpm(cy);
        const updated = speedPoints.map((p) =>
          p.id === drag.pointId ? { ...p, beat: snappedBeat, bpm: nextBpm } : p,
        );
        commitSpeedPoints(updated);
        setHoverInfo({
          beat: snappedBeat,
          value: nextBpm,
          hoveredPointId: drag.pointId,
          hoveredOwnerId: 'speed',
        });
        return;
      }

      const nextVol = pyToVol(cy);
      if (drag.tab === 'layers' && activeLayer && !activeLayer.locked && !activeLayer.volumeLocked) {
        const snappedBeat = snapBeatInRange(pxToBeat(cx), 0, totalBeats);
        const updated = layerPoints.map((p) =>
          p.id === drag.pointId ? { ...p, beat: snappedBeat, volume: nextVol } : p,
        );
        commitLayerPoints(activeLayer, updated);
        setHoverInfo({
          beat: snappedBeat,
          value: nextVol,
          hoveredPointId: drag.pointId,
          hoveredOwnerId: activeLayer.id,
        });
      } else if (drag.tab === 'section') {
        const entry = sectionEntries.find((s) => s.section.id === drag.ownerId);
        if (entry && !entry.locked) {
          const snappedBeat = snapBeatInRange(
            pxToBeat(cx),
            entry.startBeat,
            entry.endBeat,
          );
          const updated = entry.points.map((p) =>
            p.id === drag.pointId
              ? { ...p, beat: snappedBeat, volume: nextVol }
              : p,
          );
          commitSectionPoints(entry, updated);
          setHoverInfo({
            beat: snappedBeat,
            value: nextVol,
            hoveredPointId: drag.pointId,
            hoveredOwnerId: entry.section.id,
          });
        }
      }
      return;
    }

    const hit = findPointHit(cx, cy);
    const beat = pxToBeat(cx);
    if (activeTab === 'layers') {
      setHoverInfo({
        beat,
        value: hit ? hit.value : evaluatePointsAtBeat(layerPoints, beat),
        hoveredPointId: hit?.pointId ?? null,
        hoveredOwnerId: hit?.ownerId ?? null,
      });
    } else if (activeTab === 'speed') {
      setHoverInfo({
        beat,
        value: hit ? hit.value : evaluateSpeedAtBeat(baseBpm, speedPoints, beat),
        hoveredPointId: hit?.pointId ?? null,
        hoveredOwnerId: hit?.ownerId ?? null,
      });
    } else {
      const secAtBeat = findSectionAtBeat(beat);
      setHoverInfo({
        beat,
        value: hit
          ? hit.value
          : secAtBeat
            ? evaluatePointsAtBeat(secAtBeat.points, beat)
            : 1,
        hoveredPointId: hit?.pointId ?? null,
        hoveredOwnerId: hit?.ownerId ?? null,
        outsideSection: !hit && !secAtBeat,
      });
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsPanning(false);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool !== 'add' && tool !== 'select') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const hit = findPointHit(cx, cy);
    if (!hit || hit.locked) return;
    if (activeTab === 'layers' && activeLayer) {
      commitLayerPoints(
        activeLayer,
        layerPoints.filter((p) => p.id !== hit.pointId),
      );
    } else if (activeTab === 'speed') {
      commitSpeedPoints(speedPoints.filter((p) => p.id !== hit.pointId));
    } else {
      const entry = sectionEntries.find((s) => s.section.id === hit.ownerId);
      if (entry) {
        commitSectionPoints(
          entry,
          entry.points.filter((p) => p.id !== hit.pointId),
        );
      }
    }
    if (selectedPointRef?.pointId === hit.pointId) {
      setSelectedPointRef(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    if (e.altKey) {
      onZoomHorizontal(e.deltaY < 0 ? 1.15 : 0.87, cx);
      return;
    }
    const delta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    onPanHorizontal(scrollX + delta);
  };

  // Resolve current target metadata for controls bar (when expanded)
  const isSectionTab = activeTab === 'section';
  const isSpeedTab = activeTab === 'speed';
  const currentTargetSection = isSectionTab ? focusedSectionEntry?.section ?? null : null;
  const currentTargetLocked = isSpeedTab
    ? false
    : isSectionTab
      ? Boolean(focusedSectionEntry?.locked)
      : Boolean(activeLayer?.locked || activeLayer?.volumeLocked);
  const currentTargetMuteLocked = isSectionTab
    ? Boolean(focusedSectionEntry?.section.locked)
    : Boolean(activeLayer?.locked);
  const currentTargetMuted = isSectionTab
    ? Boolean(focusedSectionEntry?.muted)
    : Boolean(activeLayer?.muted);
  const currentTargetColor = isSpeedTab
    ? SPEED_ACCENT
    : isSectionTab
      ? focusedSectionEntry?.color ?? '#38BDF8'
      : normalizeHexColor(activeLayer?.color ?? '#F59E0B', '#F59E0B');
  const currentTargetPointCount = isSpeedTab
    ? speedPoints.length
    : isSectionTab
      ? (focusedSectionEntry?.points ?? []).length
      : layerPoints.length;
  const currentBaseVolume = isSectionTab
    ? typeof currentTargetSection?.volume === 'number'
      ? currentTargetSection.volume
      : 1
    : activeLayer?.volume ?? 0.85;

  // Selected point lookup
  const selectedPointInfo = useMemo(() => {
    if (!selectedPointRef || selectedPointRef.tab !== activeTab) return null;
    if (activeTab === 'layers') {
      if (!activeLayer || selectedPointRef.ownerId !== activeLayer.id) return null;
      const pt = layerPoints.find((p) => p.id === selectedPointRef.pointId);
      return pt
        ? {
            id: pt.id,
            beat: pt.beat,
            value: pt.volume,
            locked: Boolean(activeLayer.locked || activeLayer.volumeLocked),
            layer: activeLayer,
            entry: null as SectionRenderEntry | null,
            isSpeed: false,
          }
        : null;
    }
    if (activeTab === 'speed') {
      const pt = speedPoints.find((p) => p.id === selectedPointRef.pointId);
      return pt
        ? {
            id: pt.id,
            beat: pt.beat,
            value: pt.bpm,
            locked: false,
            layer: null as Layer | null,
            entry: null as SectionRenderEntry | null,
            isSpeed: true,
          }
        : null;
    }
    const entry = sectionEntries.find(
      (s) => s.section.id === selectedPointRef.ownerId,
    );
    if (!entry) return null;
    const pt = entry.points.find((p) => p.id === selectedPointRef.pointId);
    return pt
      ? {
          id: pt.id,
          beat: pt.beat,
          value: pt.volume,
          locked: entry.locked,
          layer: null as Layer | null,
          entry,
          isSpeed: false,
        }
      : null;
  }, [activeLayer, activeTab, layerPoints, sectionEntries, selectedPointRef, speedPoints]);

  const activeToolMeta = TOOL_OPTIONS.find((t) => t.id === tool) ?? TOOL_OPTIONS[1];

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      if (next) setToolMenuOpen(false);
      return next;
    });
  };

  return (
    <section
      aria-label="Graphs"
      className="shrink-0 flex flex-col bg-[#0B0E14] border-t border-white/[0.12] z-20"
    >
      {/* Controls Bar */}
      <div className="bg-[#131722] border-b border-white/[0.08] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-200 whitespace-nowrap pl-0.5">
            Graphs
          </span>

          {/* 3 Tabs: Layers Volume, Sections Volume, Speed Control */}
          <div
            role="tablist"
            aria-label="Graph Mode"
            className="flex items-center p-0.5 rounded-lg bg-[#0B0E14] border border-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'layers'}
              onClick={() => setActiveTab('layers')}
              className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'layers'
                  ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Layers Volume
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'section'}
              onClick={() => setActiveTab('section')}
              className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'section'
                  ? 'bg-sky-500 text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Sections Volume
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'speed'}
              onClick={() => setActiveTab('speed')}
              className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'speed'
                  ? 'bg-emerald-500 text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Speed Control
            </button>
          </div>

          {/* Tool Selection Dropdown + Target Controls (Hidden when collapsed) */}
          {!collapsed && (
            <>
              {/* Graph Tool Dropdown Menu */}
              <div ref={toolMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={toolMenuOpen}
                  aria-haspopup="listbox"
                  onClick={() => setToolMenuOpen((o) => !o)}
                  className={`h-8 px-2.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                    toolMenuOpen
                      ? 'bg-sky-500/15 border-sky-400/55 text-sky-200'
                      : 'bg-[#0B0E14] border-white/[0.1] text-slate-200 hover:border-white/25'
                  }`}
                >
                  {renderToolIcon(tool, 'w-3.5 h-3.5 text-amber-400 shrink-0')}
                  <span className="font-medium whitespace-nowrap">
                    {activeToolMeta.label}
                  </span>
                  <SvgChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                      toolMenuOpen ? 'rotate-180 text-sky-300' : ''
                    }`}
                  />
                </button>

                {toolMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Graph Editing Tool"
                    className="absolute left-0 bottom-full mb-1.5 w-[248px] max-w-[calc(100vw-24px)] max-h-[55dvh] overflow-y-auto studio-scroll rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-50 space-y-0.5"
                  >
                    <div className="px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                      Graph Tool
                    </div>
                    {TOOL_OPTIONS.map((opt) => {
                      const isSel = opt.id === tool;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="option"
                          aria-selected={isSel}
                          onClick={() => {
                            setTool(opt.id);
                            setToolMenuOpen(false);
                          }}
                          className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-amber-500/20 text-amber-200 font-semibold'
                              : 'text-slate-200 hover:bg-white/[0.06]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            {renderToolIcon(
                              opt.id,
                              `w-3.5 h-3.5 shrink-0 ${
                                isSel ? 'text-amber-300' : 'text-slate-400'
                              }`,
                            )}
                            <span className="min-w-0">
                              <span className="block truncate">{opt.label}</span>
                              <span className="block text-[10px] font-normal text-slate-400 truncate">
                                {opt.description}
                              </span>
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Speed Control Base BPM Slider OR Layer/Section Base Volume Slider */}
              {isSpeedTab ? (
                <div className="flex items-center gap-1.5 bg-[#0B0E14] px-2 h-8 rounded-lg border border-white/[0.07]">
                  <SvgSpeedControl className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-[11px] font-medium text-slate-300 hidden sm:inline">
                    Base
                  </span>
                  <input
                    type="range"
                    min={MIN_SPEED_BPM}
                    max={MAX_SPEED_BPM}
                    step={1}
                    value={baseBpm}
                    aria-label="Base BPM Slider"
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (!Number.isNaN(v)) onChangeBpm(clampBpm(v, 120));
                    }}
                    className="studio-slider w-16 sm:w-24"
                  />
                  <span className="text-[11px] font-mono-tabular text-emerald-300 w-14 text-right whitespace-nowrap">
                    {Math.round(baseBpm)} BPM
                  </span>
                </div>
              ) : (isSectionTab ? currentTargetSection : activeLayer) ? (
                <div className="flex items-center gap-1.5 bg-[#0B0E14] px-2 h-8 rounded-lg border border-white/[0.07]">
                  <span
                    className={`w-2 h-2 shrink-0 ${
                      isSectionTab ? 'rounded-sm' : 'rounded-full'
                    }`}
                    style={{ backgroundColor: currentTargetColor }}
                  />
                  <span className="text-[11px] font-medium text-slate-300 max-w-[96px] truncate hidden sm:inline">
                    {isSectionTab
                      ? currentTargetSection?.name
                      : activeLayer?.name}
                  </span>
                  {currentTargetLocked && (
                    <SvgLock className="w-3 h-3 text-amber-400 shrink-0" />
                  )}
                  <button
                    type="button"
                    disabled={currentTargetMuteLocked}
                    aria-label={
                      currentTargetMuted ? 'Unmute Target' : 'Mute Target'
                    }
                    title={
                      currentTargetMuteLocked
                        ? 'Target is locked'
                        : currentTargetMuted
                          ? 'Unmute'
                          : 'Mute'
                    }
                    onClick={() => {
                      if (isSectionTab && currentTargetSection) {
                        onUpdateSection(currentTargetSection.id, {
                          enabled: currentTargetMuted,
                        });
                      } else if (activeLayer) {
                        onUpdateLayer(activeLayer.id, {
                          muted: !currentTargetMuted,
                        });
                      }
                    }}
                    className={`p-1 rounded cursor-pointer disabled:opacity-40 ${
                      currentTargetMuted
                        ? 'text-rose-400 hover:text-rose-300'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {currentTargetMuted ? (
                      <SvgMute className="w-3.5 h-3.5" />
                    ) : (
                      <SvgVolume className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    disabled={currentTargetLocked}
                    min={0}
                    max={isSectionTab ? 1.5 : 1.2}
                    step={0.01}
                    value={currentBaseVolume}
                    aria-label="Target Base Volume"
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (isSectionTab && currentTargetSection) {
                        onUpdateSection(currentTargetSection.id, { volume: v });
                      } else if (activeLayer) {
                        onUpdateLayer(activeLayer.id, { volume: v });
                      }
                    }}
                    className="studio-slider w-16 sm:w-20 disabled:opacity-45"
                  />
                  <span className="text-[11px] font-mono-tabular text-amber-300 w-9 text-right">
                    {Math.round(currentBaseVolume * 100)}%
                  </span>
                </div>
              ) : (
                isSectionTab && (
                  <span className="text-[11px] text-slate-400 px-2">
                    No sections created yet
                  </span>
                )
              )}
            </>
          )}
        </div>

        {/* Right: Selected Node Controls / Live Readout / Reset (Hidden when collapsed) & Collapse Toggle */}
        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          {!collapsed && (
            <>
              {selectedPointInfo && !selectedPointInfo.locked && (
                <div className="flex items-center gap-1.5 bg-[#0B0E14] px-2 h-8 rounded-lg border border-white/[0.08] text-[11px]">
                  <span className="text-slate-400 font-mono-tabular">
                    {formatBeatPos(selectedPointInfo.beat)}
                  </span>
                  {selectedPointInfo.isSpeed ? (
                    <>
                      <input
                        type="number"
                        min={MIN_SPEED_BPM}
                        max={MAX_SPEED_BPM}
                        step={1}
                        value={Math.round(selectedPointInfo.value)}
                        aria-label="Selected Speed Point BPM"
                        onChange={(e) => {
                          const raw = parseInt(e.target.value, 10);
                          if (Number.isNaN(raw)) return;
                          const nextBpm = clampBpm(raw, baseBpm);
                          commitSpeedPoints(
                            speedPoints.map((p) =>
                              p.id === selectedPointInfo.id
                                ? { ...p, bpm: nextBpm }
                                : p,
                            ),
                          );
                        }}
                        className="w-14 h-6 px-1 rounded bg-[#1A202E] border border-white/[0.08] text-right font-mono-tabular text-emerald-300"
                      />
                      <span className="text-slate-400">BPM</span>
                    </>
                  ) : (
                    <>
                      <input
                        type="number"
                        min={0}
                        max={150}
                        step={1}
                        value={Math.round(selectedPointInfo.value * 100)}
                        aria-label="Selected Volume Point Percent"
                        onChange={(e) => {
                          const pct = parseInt(e.target.value, 10);
                          if (Number.isNaN(pct)) return;
                          const vol = Math.max(0, Math.min(150, pct)) / 100;
                          if (selectedPointInfo.layer) {
                            commitLayerPoints(
                              selectedPointInfo.layer,
                              layerPoints.map((p) =>
                                p.id === selectedPointInfo.id
                                  ? { ...p, volume: vol }
                                  : p,
                              ),
                            );
                          } else if (selectedPointInfo.entry) {
                            commitSectionPoints(
                              selectedPointInfo.entry,
                              selectedPointInfo.entry.points.map((p) =>
                                p.id === selectedPointInfo.id
                                  ? { ...p, volume: vol }
                                  : p,
                              ),
                            );
                          }
                        }}
                        className="w-12 h-6 px-1 rounded bg-[#1A202E] border border-white/[0.08] text-right font-mono-tabular text-amber-300"
                      />
                      <span className="text-slate-400">%</span>
                    </>
                  )}
                  <button
                    type="button"
                    title="Remove Selected Point"
                    aria-label="Remove Selected Point"
                    onClick={() => {
                      if (selectedPointInfo.isSpeed) {
                        commitSpeedPoints(
                          speedPoints.filter(
                            (p) => p.id !== selectedPointInfo.id,
                          ),
                        );
                      } else if (selectedPointInfo.layer) {
                        commitLayerPoints(
                          selectedPointInfo.layer,
                          layerPoints.filter(
                            (p) => p.id !== selectedPointInfo.id,
                          ),
                        );
                      } else if (selectedPointInfo.entry) {
                        commitSectionPoints(
                          selectedPointInfo.entry,
                          selectedPointInfo.entry.points.filter(
                            (p) => p.id !== selectedPointInfo.id,
                          ),
                        );
                      }
                      setSelectedPointRef(null);
                    }}
                    className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <SvgClear className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {!selectedPointInfo && (
                <span className="hidden md:inline text-[11px] font-mono-tabular text-slate-400 px-1">
                  {hoverInfo
                    ? hoverInfo.outsideSection && isSectionTab
                      ? `${formatBeatPos(hoverInfo.beat)} · Outside section`
                      : isSpeedTab
                        ? `${formatBeatPos(hoverInfo.beat)} · ${Math.round(hoverInfo.value)} BPM`
                        : `${formatBeatPos(hoverInfo.beat)} · ${Math.round(hoverInfo.value * 100)}%`
                    : currentTargetPointCount === 0
                      ? isSpeedTab
                        ? `Flat ${Math.round(baseBpm)} BPM`
                        : 'Flat 100%'
                      : `${currentTargetPointCount} pts`}
                </span>
              )}

              {currentTargetPointCount > 0 && !currentTargetLocked && (
                <button
                  type="button"
                  onClick={() => {
                    if (isSpeedTab) {
                      commitSpeedPoints([]);
                    } else if (isSectionTab && focusedSectionEntry) {
                      commitSectionPoints(focusedSectionEntry, []);
                    } else if (activeLayer) {
                      commitLayerPoints(activeLayer, []);
                    }
                    setSelectedPointRef(null);
                  }}
                  title={
                    isSpeedTab
                      ? `Reset Speed Curve to ${Math.round(baseBpm)} BPM`
                      : 'Reset Volume Curve to Flat 100%'
                  }
                  className="h-8 px-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={handleToggleCollapse}
            title={collapsed ? 'Expand Graphs' : 'Collapse Graphs'}
            aria-label={collapsed ? 'Expand Graphs' : 'Collapse Graphs'}
            className="h-8 px-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 flex items-center gap-1 text-[11px] cursor-pointer"
          >
            <SvgChevronDown
              className={`w-3.5 h-3.5 transition-transform ${
                collapsed ? 'rotate-180' : ''
              }`}
            />
            <span className="hidden sm:inline">
              {collapsed ? 'Show' : 'Hide'}
            </span>
          </button>
        </div>
      </div>

      {/* Synchronized Graph Row (Frozen Left Y-Axis + Scroll-Aligned Envelope Canvas) */}
      {!collapsed && (
        <div className="flex shrink-0" style={{ height: GRAPH_HEIGHT }}>
          <canvas
            ref={axisCanvasRef}
            style={{ width: labelWidth, height: GRAPH_HEIGHT }}
            className="shrink-0 block"
          />
          <canvas
            ref={canvasRef}
            style={{ height: GRAPH_HEIGHT }}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => {
              if (!dragRef.current) setHoverInfo(null);
            }}
            onDoubleClick={handleDoubleClick}
            onWheel={handleWheel}
            className={`flex-1 min-w-0 h-full touch-canvas block ${
              tool === 'pan'
                ? isPanning
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : tool === 'zoom'
                  ? 'cursor-zoom-in'
                  : isSectionTab && hoverInfo?.outsideSection
                    ? 'cursor-not-allowed'
                    : currentTargetLocked && !hoverInfo?.hoveredPointId
                      ? 'cursor-not-allowed opacity-75'
                      : tool === 'select'
                        ? hoverInfo?.hoveredPointId
                          ? 'cursor-pointer'
                          : 'cursor-default'
                        : 'cursor-crosshair'
            }`}
          />
        </div>
      )}
    </section>
  );
};
