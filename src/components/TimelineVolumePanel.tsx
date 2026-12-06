import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeHexColor } from '../constants/audioCatalog';
import type {
  IsolationRange,
  Layer,
  LayerVolumePoint,
  Section,
  SectionVolumePoint,
} from '../types/music';
import { makeId } from '../utils/projectStorage';
import {
  SvgCheck,
  SvgChevronDown,
  SvgClear,
  SvgLock,
  SvgMute,
  SvgPan,
  SvgPlus,
  SvgSelect,
  SvgVolume,
  SvgZoomIn,
} from './Icons';

export type VolumeGraphTool = 'select' | 'add' | 'pan' | 'zoom';

export type VolumeTargetRef =
  | { kind: 'layer'; id: string }
  | { kind: 'section'; id: string };

interface TimelineVolumePanelProps {
  layers: Layer[];
  sections: Section[];
  activeLayerId: string;
  bars: number;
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
  onPanHorizontal: (nextScrollX: number) => void;
  onZoomHorizontal: (factor: number, anchorCanvasX?: number) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onUpdateSection: (id: string, patch: Partial<Section>) => void;
}

interface InternalPoint {
  id: string;
  beat: number;
  volume: number;
}

const MAX_ENV_VOL = 1.5;
const GRAPH_HEIGHT = 148;
const PAD_TOP = 14;
const PAD_BOTTOM = 16;

const TOOL_OPTIONS: Array<{
  id: VolumeGraphTool;
  label: string;
  description: string;
}> = [
  {
    id: 'select',
    label: 'Select Point',
    description: 'Select & drag existing volume points',
  },
  {
    id: 'add',
    label: 'Add Point',
    description: 'Click graph to add & drag volume points',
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
  onPanHorizontal,
  onZoomHorizontal,
  onUpdateLayer,
  onUpdateSection,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const axisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetMenuRef = useRef<HTMLDivElement | null>(null);
  const toolMenuRef = useRef<HTMLDivElement | null>(null);

  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [target, setTarget] = useState<VolumeTargetRef>(() => ({
    kind: 'layer',
    id: activeLayerId || layers[0]?.id || '',
  }));
  const [tool, setTool] = useState<VolumeGraphTool>('add');
  const [targetMenuOpen, setTargetMenuOpen] = useState<boolean>(false);
  const [toolMenuOpen, setToolMenuOpen] = useState<boolean>(false);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [hoverInfo, setHoverInfo] = useState<{
    beat: number;
    volume: number;
    hoveredPointId: string | null;
  } | null>(null);

  const dragRef = useRef<
    | { kind: 'point'; pointId: string }
    | { kind: 'pan'; startX: number; origScrollX: number }
    | null
  >(null);

  // Fall back cleanly if a layer or section is deleted
  useEffect(() => {
    if (target.kind === 'layer') {
      if (!layers.some((l) => l.id === target.id)) {
        setTarget({
          kind: 'layer',
          id: layers.find((l) => l.id === activeLayerId)?.id ?? layers[0]?.id ?? '',
        });
      }
    } else if (!sections.some((s) => s.id === target.id)) {
      if (layers.length > 0) {
        setTarget({
          kind: 'layer',
          id: layers.find((l) => l.id === activeLayerId)?.id ?? layers[0]?.id ?? '',
        });
      } else if (sections.length > 0) {
        setTarget({ kind: 'section', id: sections[0].id });
      }
    }
  }, [activeLayerId, layers, sections, target]);

  // Outside click / Escape closes dropdowns
  useEffect(() => {
    if (!targetMenuOpen && !toolMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const node = e.target as Node;
      if (targetMenuOpen && !targetMenuRef.current?.contains(node)) {
        setTargetMenuOpen(false);
      }
      if (toolMenuOpen && !toolMenuRef.current?.contains(node)) {
        setToolMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTargetMenuOpen(false);
        setToolMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [targetMenuOpen, toolMenuOpen]);

  const totalBeats = Math.max(1, bars * beatsPerBar);

  const selectedLayer =
    target.kind === 'layer'
      ? layers.find((l) => l.id === target.id) ?? layers[0] ?? null
      : null;
  const selectedSection =
    target.kind === 'section'
      ? sections.find((s) => s.id === target.id) ?? null
      : null;

  const isSectionTarget = target.kind === 'section' && selectedSection !== null;

  const rangeStartBeat = isSectionTarget
    ? Math.max(0, (selectedSection.barFrom - 1) * beatsPerBar)
    : 0;
  const rangeSpanBeats = isSectionTarget
    ? Math.max(
        beatsPerBar,
        (selectedSection.barTo - selectedSection.barFrom + 1) * beatsPerBar,
      )
    : totalBeats;
  const rangeEndBeat = isSectionTarget
    ? rangeStartBeat + rangeSpanBeats
    : totalBeats;

  const accentColor = isSectionTarget
    ? normalizeHexColor(selectedSection.color, '#38BDF8')
    : normalizeHexColor(selectedLayer?.color ?? '#F59E0B', '#F59E0B');

  const isTargetLocked = isSectionTarget
    ? Boolean(selectedSection.locked)
    : Boolean(selectedLayer?.locked);

  const isTargetMuted = isSectionTarget
    ? selectedSection.enabled === false
    : Boolean(selectedLayer?.muted);

  const baseVolume = isSectionTarget
    ? typeof selectedSection.volume === 'number'
      ? selectedSection.volume
      : 1
    : selectedLayer?.volume ?? 0.85;

  const points: InternalPoint[] = useMemo(() => {
    if (isSectionTarget && selectedSection) {
      return (selectedSection.volumeEnvelope ?? [])
        .map((p) => ({
          id: p.id,
          beat:
            rangeStartBeat +
            Math.max(0, Math.min(1, p.progress)) * rangeSpanBeats,
          volume: p.volume,
        }))
        .sort((a, b) => a.beat - b.beat);
    }
    if (selectedLayer) {
      return (selectedLayer.volumeEnvelope ?? [])
        .map((p) => ({
          id: p.id,
          beat: Math.max(0, Math.min(totalBeats, p.beat)),
          volume: p.volume,
        }))
        .sort((a, b) => a.beat - b.beat);
    }
    return [];
  }, [
    isSectionTarget,
    rangeSpanBeats,
    rangeStartBeat,
    selectedLayer,
    selectedSection,
    totalBeats,
  ]);

  useEffect(() => {
    if (selectedPointId && !points.some((p) => p.id === selectedPointId)) {
      setSelectedPointId(null);
    }
  }, [points, selectedPointId]);

  const commitPoints = useCallback(
    (next: InternalPoint[]) => {
      const sorted = [...next].sort((a, b) => a.beat - b.beat);
      if (isSectionTarget && selectedSection) {
        const nextEnv: SectionVolumePoint[] = sorted.map((p) => ({
          id: p.id,
          progress: Math.max(
            0,
            Math.min(1, (p.beat - rangeStartBeat) / Math.max(0.25, rangeSpanBeats)),
          ),
          volume: p.volume,
        }));
        onUpdateSection(selectedSection.id, { volumeEnvelope: nextEnv });
      } else if (selectedLayer) {
        const nextEnv: LayerVolumePoint[] = sorted.map((p) => ({
          id: p.id,
          beat: Math.max(0, Math.min(totalBeats, p.beat)),
          volume: p.volume,
        }));
        onUpdateLayer(selectedLayer.id, { volumeEnvelope: nextEnv });
      }
    },
    [
      isSectionTarget,
      onUpdateLayer,
      onUpdateSection,
      rangeSpanBeats,
      rangeStartBeat,
      selectedLayer,
      selectedSection,
      totalBeats,
    ],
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

  const snapBeatInRange = useCallback(
    (rawBeat: number) => {
      const clamped = Math.max(rangeStartBeat, Math.min(rangeEndBeat, rawBeat));
      const snapped =
        rangeStartBeat + Math.round((clamped - rangeStartBeat) / snapStep) * snapStep;
      return Math.max(
        rangeStartBeat,
        Math.min(rangeEndBeat, Number(snapped.toFixed(4))),
      );
    },
    [rangeEndBeat, rangeStartBeat, snapStep],
  );

  const evaluateAtBeat = useCallback(
    (beat: number): number => {
      if (points.length === 0) return 1;
      if (points.length === 1) return points[0].volume;
      if (beat <= points[0].beat) return points[0].volume;
      const last = points[points.length - 1];
      if (beat >= last.beat) return last.volume;
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        if (beat >= a.beat && beat <= b.beat) {
          const d = b.beat - a.beat;
          if (d <= 0.0001) return b.volume;
          const t = (beat - a.beat) / d;
          return a.volume + (b.volume - a.volume) * t;
        }
      }
      return last.volume;
    },
    [points],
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

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(labelWidth - 0.5, 0);
    ctx.lineTo(labelWidth - 0.5, GRAPH_HEIGHT);
    ctx.stroke();
  }, [collapsed, labelWidth, volToPy]);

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

    // Base fill
    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(0, 0, width, GRAPH_HEIGHT);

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

    // Out-of-section dimming when editing a Section's volume curve
    if (isSectionTarget) {
      const secStartX = beatToPx(rangeStartBeat);
      const secEndX = beatToPx(rangeEndBeat);
      ctx.fillStyle = 'rgba(4, 7, 13, 0.62)';
      if (secStartX > 0) {
        ctx.fillRect(0, PAD_TOP, Math.min(width, secStartX), plotH);
      }
      if (secEndX < width) {
        ctx.fillRect(Math.max(0, secEndX), PAD_TOP, width - Math.max(0, secEndX), plotH);
      }
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.5;
      if (secStartX >= 0 && secStartX <= width) {
        ctx.beginPath();
        ctx.moveTo(secStartX, PAD_TOP);
        ctx.lineTo(secStartX, PAD_TOP + plotH);
        ctx.stroke();
      }
      if (secEndX >= 0 && secEndX <= width) {
        ctx.beginPath();
        ctx.moveTo(secEndX, PAD_TOP);
        ctx.lineTo(secEndX, PAD_TOP + plotH);
        ctx.stroke();
      }
    }

    // Song end shade
    const songEndX = beatToPx(totalBeats);
    if (songEndX < width) {
      ctx.fillStyle = 'rgba(5, 7, 11, 0.72)';
      ctx.fillRect(Math.max(0, songEndX), PAD_TOP, width - Math.max(0, songEndX), plotH);
    }

    // Point A-B isolation outside shade
    if (isolation.enabled) {
      const aX = beatToPx(Math.min(isolation.pointABeat, isolation.pointBBeat));
      const bX = beatToPx(Math.max(isolation.pointABeat, isolation.pointBBeat));
      ctx.fillStyle = 'rgba(4, 7, 13, 0.45)';
      if (aX > 0) ctx.fillRect(0, PAD_TOP, Math.min(width, aX), plotH);
      if (bX < width) ctx.fillRect(Math.max(0, bX), PAD_TOP, width - Math.max(0, bX), plotH);
    }

    // Envelope Curve & Gradient Area
    const curvePts: Array<{ px: number; py: number }> = [];
    if (points.length === 0) {
      const py = volToPy(1);
      curvePts.push(
        { px: beatToPx(rangeStartBeat), py },
        { px: beatToPx(rangeEndBeat), py },
      );
    } else {
      const first = points[0];
      const last = points[points.length - 1];
      if (first.beat > rangeStartBeat + 0.0001) {
        curvePts.push({ px: beatToPx(rangeStartBeat), py: volToPy(first.volume) });
      }
      for (const pt of points) {
        curvePts.push({ px: beatToPx(pt.beat), py: volToPy(pt.volume) });
      }
      if (last.beat < rangeEndBeat - 0.0001) {
        curvePts.push({ px: beatToPx(rangeEndBeat), py: volToPy(last.volume) });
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
      grad.addColorStop(0, `${accentColor}4A`);
      grad.addColorStop(1, `${accentColor}08`);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = isTargetMuted ? '#64748B' : accentColor;
      ctx.lineWidth = points.length === 0 ? 1.75 : 2.5;
      if (points.length === 0) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      curvePts.forEach((cp, idx) => {
        if (idx === 0) ctx.moveTo(cp.px, cp.py);
        else ctx.lineTo(cp.px, cp.py);
      });
      ctx.stroke();
      ctx.restore();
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

    // Control Points
    for (const pt of points) {
      const px = beatToPx(pt.beat);
      if (px < -18 || px > width + 18) continue;
      const py = volToPy(pt.volume);
      const isSelected = pt.id === selectedPointId;
      const isHovered = hoverInfo?.hoveredPointId === pt.id;

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(px, py, 9.5, 0, Math.PI * 2);
        ctx.fillStyle = `${accentColor}33`;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 6 : 5, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#FFFFFF' : accentColor;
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
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + tw / 2, by + 8);
      }
    }
  }, [
    accentColor,
    beatToPx,
    beatWidth,
    beatsPerBar,
    collapsed,
    gridWidth,
    hoverInfo,
    isPlaying,
    isSectionTarget,
    isTargetMuted,
    isolation.enabled,
    isolation.pointABeat,
    isolation.pointBBeat,
    playheadBeat,
    plotH,
    points,
    rangeEndBeat,
    rangeStartBeat,
    rulerBeat,
    scrollX,
    selectedPointId,
    totalBeats,
    volToPy,
  ]);

  const findPointAtCanvasPos = useCallback(
    (cx: number, cy: number): InternalPoint | null => {
      let best: InternalPoint | null = null;
      let bestDist = 14;
      for (const pt of points) {
        const px = beatToPx(pt.beat);
        const py = volToPy(pt.volume);
        const d = Math.hypot(cx - px, cy - py);
        if (d <= bestDist) {
          bestDist = d;
          best = pt;
        }
      }
      return best;
    },
    [beatToPx, points, volToPy],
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

    // Zoom Horizontal tool zooms synchronized Timeline & Volume Graph around cursor
    if (tool === 'zoom') {
      if (e.button === 2 || e.shiftKey || e.altKey) {
        onZoomHorizontal(1 / 1.5, cx);
      } else if (e.button === 0) {
        onZoomHorizontal(1.5, cx);
      }
      return;
    }

    if (isTargetLocked) return;

    // Right-click deletes point in Select / Add modes
    if (e.button === 2) {
      const hit = findPointAtCanvasPos(cx, cy);
      if (hit) {
        commitPoints(points.filter((p) => p.id !== hit.id));
        if (selectedPointId === hit.id) setSelectedPointId(null);
      }
      return;
    }

    const hit = findPointAtCanvasPos(cx, cy);
    if (hit) {
      canvas.setPointerCapture(e.pointerId);
      setSelectedPointId(hit.id);
      dragRef.current = { kind: 'point', pointId: hit.id };
      return;
    }

    if (tool === 'select') {
      setSelectedPointId(null);
      return;
    }

    // Add Point tool
    const rawBeat = pxToBeat(cx);
    if (rawBeat < rangeStartBeat - 0.1 || rawBeat > rangeEndBeat + 0.1) {
      return;
    }

    const newBeat = snapBeatInRange(rawBeat);
    const newVol = pyToVol(cy);
    const newPt: InternalPoint = {
      id: makeId('vp'),
      beat: newBeat,
      volume: newVol,
    };

    let next: InternalPoint[];
    if (points.length === 0) {
      const seeded: InternalPoint[] = [];
      if (newBeat > rangeStartBeat + 0.05) {
        seeded.push({ id: makeId('vp'), beat: rangeStartBeat, volume: 1 });
      }
      seeded.push(newPt);
      if (newBeat < rangeEndBeat - 0.05) {
        seeded.push({ id: makeId('vp'), beat: rangeEndBeat, volume: 1 });
      }
      next = seeded;
    } else {
      next = [...points, newPt].sort((a, b) => a.beat - b.beat);
    }

    canvas.setPointerCapture(e.pointerId);
    commitPoints(next);
    setSelectedPointId(newPt.id);
    dragRef.current = { kind: 'point', pointId: newPt.id };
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

    if (dragRef.current?.kind === 'point' && !isTargetLocked) {
      const snappedBeat = snapBeatInRange(pxToBeat(cx));
      const nextVol = pyToVol(cy);
      const pid = dragRef.current.pointId;
      const updated = points.map((p) =>
        p.id === pid ? { ...p, beat: snappedBeat, volume: nextVol } : p,
      );
      commitPoints(updated);
      setHoverInfo({ beat: snappedBeat, volume: nextVol, hoveredPointId: pid });
      return;
    }

    const hit = findPointAtCanvasPos(cx, cy);
    const beat = pxToBeat(cx);
    setHoverInfo({
      beat,
      volume: hit ? hit.volume : evaluateAtBeat(beat),
      hoveredPointId: hit?.id ?? null,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsPanning(false);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isTargetLocked || (tool !== 'add' && tool !== 'select')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const hit = findPointAtCanvasPos(cx, cy);
    if (hit) {
      commitPoints(points.filter((p) => p.id !== hit.id));
      if (selectedPointId === hit.id) setSelectedPointId(null);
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

  const selectedPoint = points.find((p) => p.id === selectedPointId) ?? null;
  const activeToolMeta = TOOL_OPTIONS.find((t) => t.id === tool) ?? TOOL_OPTIONS[1];

  return (
    <section
      aria-label="Volume Automation Graph"
      className="shrink-0 flex flex-col bg-[#0B0E14] border-t border-white/[0.12] z-20"
    >
      {/* Controls Bar */}
      <div className="bg-[#131722] border-b border-white/[0.08] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Target Selector Dropdown (Layers & Sections) */}
          <div ref={targetMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={targetMenuOpen}
              aria-haspopup="listbox"
              onClick={() => {
                setToolMenuOpen(false);
                setTargetMenuOpen((o) => !o);
              }}
              className={`h-8 px-2.5 rounded-lg border text-xs flex items-center gap-2 transition-colors cursor-pointer ${
                targetMenuOpen
                  ? 'bg-amber-500/15 border-amber-400/55 text-amber-200'
                  : 'bg-[#0B0E14] border-white/[0.1] text-slate-200 hover:border-white/25'
              }`}
            >
              <span
                className={`w-2.5 h-2.5 shrink-0 ${
                  isSectionTarget ? 'rounded-sm' : 'rounded-full'
                }`}
                style={{ backgroundColor: accentColor }}
              />
              <span className="text-[10px] text-slate-400 shrink-0">
                {isSectionTarget ? 'Section:' : 'Layer:'}
              </span>
              <span className="font-semibold max-w-[130px] truncate">
                {isSectionTarget
                  ? selectedSection.name
                  : selectedLayer?.name ?? 'Select Target'}
              </span>
              {isSectionTarget && selectedSection && (
                <span className="text-[10px] font-mono-tabular text-slate-400 hidden sm:inline">
                  B{selectedSection.barFrom}–{selectedSection.barTo}
                </span>
              )}
              {isTargetLocked && (
                <SvgLock className="w-3 h-3 text-amber-400 shrink-0" />
              )}
              <SvgChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  targetMenuOpen ? 'rotate-180 text-amber-300' : ''
                }`}
              />
            </button>

            {targetMenuOpen && (
              <div
                role="listbox"
                aria-label="Select Layer or Section for Volume Graph"
                className="absolute left-0 bottom-full mb-1.5 w-[285px] sm:w-[310px] rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-50 space-y-1.5"
              >
                <div className="max-h-[280px] overflow-y-auto studio-scroll space-y-2">
                  <div>
                    <div className="px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                      Layers ({layers.length})
                    </div>
                    <div className="space-y-0.5 mt-0.5">
                      {layers.map((layer) => {
                        const isSel =
                          target.kind === 'layer' && target.id === layer.id;
                        const pts = layer.volumeEnvelope?.length ?? 0;
                        return (
                          <button
                            key={layer.id}
                            type="button"
                            role="option"
                            aria-selected={isSel}
                            onClick={() => {
                              setTarget({ kind: 'layer', id: layer.id });
                              setTargetMenuOpen(false);
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isSel
                                ? 'bg-amber-500/20 text-amber-200 font-semibold'
                                : 'text-slate-200 hover:bg-white/[0.06]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: layer.color }}
                              />
                              <span className="truncate">{layer.name}</span>
                            </span>
                            <span className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono-tabular">
                              {pts > 0 && (
                                <span className="text-amber-300">{pts}pt</span>
                              )}
                              {layer.locked && (
                                <SvgLock className="w-3 h-3 text-amber-400" />
                              )}
                              <span className={layer.muted ? 'text-rose-300' : 'text-slate-400'}>
                                {layer.muted ? 'Muted' : `${Math.round(layer.volume * 100)}%`}
                              </span>
                              {isSel && <SvgCheck className="w-3.5 h-3.5 text-amber-300" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-white/[0.07]">
                    <div className="px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                      Sections ({sections.length})
                    </div>
                    {sections.length === 0 ? (
                      <div className="px-2.5 py-1.5 text-[11px] text-slate-500">
                        No sections created yet
                      </div>
                    ) : (
                      <div className="space-y-0.5 mt-0.5">
                        {sections.map((sec) => {
                          const isSel =
                            target.kind === 'section' && target.id === sec.id;
                          const secColor = normalizeHexColor(sec.color, '#38BDF8');
                          const secVol = typeof sec.volume === 'number' ? sec.volume : 1;
                          const pts = sec.volumeEnvelope?.length ?? 0;
                          const muted = sec.enabled === false;
                          return (
                            <button
                              key={sec.id}
                              type="button"
                              role="option"
                              aria-selected={isSel}
                              onClick={() => {
                                setTarget({ kind: 'section', id: sec.id });
                                setTargetMenuOpen(false);
                              }}
                              className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                isSel
                                  ? 'bg-sky-500/20 text-sky-200 font-semibold'
                                  : 'text-slate-200 hover:bg-white/[0.06]'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                                  style={{ backgroundColor: secColor }}
                                />
                                <span className="truncate">{sec.name}</span>
                                <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                                  B{sec.barFrom}–{sec.barTo}
                                </span>
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono-tabular">
                                {pts > 0 && (
                                  <span className="text-sky-300">{pts}pt</span>
                                )}
                                {sec.locked && (
                                  <SvgLock className="w-3 h-3 text-amber-400" />
                                )}
                                <span className={muted ? 'text-rose-300' : 'text-slate-400'}>
                                  {muted ? 'Muted' : `${Math.round(secVol * 100)}%`}
                                </span>
                                {isSel && <SvgCheck className="w-3.5 h-3.5 text-sky-300" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Volume Graph Tool Dropdown Menu */}
          <div ref={toolMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={toolMenuOpen}
              aria-haspopup="listbox"
              onClick={() => {
                setTargetMenuOpen(false);
                setToolMenuOpen((o) => !o);
              }}
              className={`h-8 px-2.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                toolMenuOpen
                  ? 'bg-sky-500/15 border-sky-400/55 text-sky-200'
                  : 'bg-[#0B0E14] border-white/[0.1] text-slate-200 hover:border-white/25'
              }`}
            >
              {renderToolIcon(tool, 'w-3.5 h-3.5 text-amber-400 shrink-0')}
              <span className="font-medium whitespace-nowrap">{activeToolMeta.label}</span>
              <SvgChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                  toolMenuOpen ? 'rotate-180 text-sky-300' : ''
                }`}
              />
            </button>

            {toolMenuOpen && (
              <div
                role="listbox"
                aria-label="Volume Graph Editing Tool"
                className="absolute left-0 bottom-full mb-1.5 w-[248px] rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-50 space-y-0.5"
              >
                <div className="px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                  Volume Graph Tool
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
                          `w-3.5 h-3.5 shrink-0 ${isSel ? 'text-amber-300' : 'text-slate-400'}`,
                        )}
                        <span className="min-w-0">
                          <span className="block truncate">{opt.label}</span>
                          <span className="block text-[10px] font-normal text-slate-400 truncate">
                            {opt.description}
                          </span>
                        </span>
                      </span>
                      {isSel && <SvgCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Base Target Volume Slider & Mute */}
          {(selectedLayer || selectedSection) && (
            <div className="flex items-center gap-1.5 bg-[#0B0E14] px-2 h-8 rounded-lg border border-white/[0.07]">
              <button
                type="button"
                disabled={isTargetLocked}
                aria-label={isTargetMuted ? 'Unmute Target' : 'Mute Target'}
                title={isTargetLocked ? 'Target is locked' : isTargetMuted ? 'Unmute' : 'Mute'}
                onClick={() => {
                  if (isSectionTarget && selectedSection) {
                    onUpdateSection(selectedSection.id, { enabled: isTargetMuted });
                  } else if (selectedLayer) {
                    onUpdateLayer(selectedLayer.id, { muted: !isTargetMuted });
                  }
                }}
                className={`p-1 rounded cursor-pointer disabled:opacity-40 ${
                  isTargetMuted
                    ? 'text-rose-400 hover:text-rose-300'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {isTargetMuted ? (
                  <SvgMute className="w-3.5 h-3.5" />
                ) : (
                  <SvgVolume className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="range"
                disabled={isTargetLocked}
                min={0}
                max={isSectionTarget ? 1.5 : 1.2}
                step={0.01}
                value={baseVolume}
                aria-label="Target Base Volume"
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (isSectionTarget && selectedSection) {
                    onUpdateSection(selectedSection.id, { volume: v });
                  } else if (selectedLayer) {
                    onUpdateLayer(selectedLayer.id, { volume: v });
                  }
                }}
                className="studio-slider w-16 sm:w-20 disabled:opacity-45"
              />
              <span className="text-[11px] font-mono-tabular text-amber-300 w-9 text-right">
                {Math.round(baseVolume * 100)}%
              </span>
            </div>
          )}
        </div>

        {/* Right: Selected Node Controls / Live Readout / Reset & Collapse */}
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedPoint && !isTargetLocked && (
            <div className="flex items-center gap-1.5 bg-[#0B0E14] px-2 h-8 rounded-lg border border-white/[0.08] text-[11px]">
              <span className="text-slate-400 font-mono-tabular">
                {formatBeatPos(selectedPoint.beat)}
              </span>
              <input
                type="number"
                min={0}
                max={150}
                step={1}
                value={Math.round(selectedPoint.volume * 100)}
                aria-label="Selected Volume Point Percent"
                onChange={(e) => {
                  const pct = parseInt(e.target.value, 10);
                  if (Number.isNaN(pct)) return;
                  const vol = Math.max(0, Math.min(150, pct)) / 100;
                  commitPoints(
                    points.map((p) =>
                      p.id === selectedPoint.id ? { ...p, volume: vol } : p,
                    ),
                  );
                }}
                className="w-12 h-6 px-1 rounded bg-[#1A202E] border border-white/[0.08] text-right font-mono-tabular text-amber-300"
              />
              <span className="text-slate-400">%</span>
              <button
                type="button"
                title="Remove Selected Point"
                aria-label="Remove Selected Point"
                onClick={() => {
                  commitPoints(points.filter((p) => p.id !== selectedPoint.id));
                  setSelectedPointId(null);
                }}
                className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
              >
                <SvgClear className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!selectedPoint && (
            <span className="hidden md:inline text-[11px] font-mono-tabular text-slate-400 px-1">
              {hoverInfo
                ? `${formatBeatPos(hoverInfo.beat)} · ${Math.round(hoverInfo.volume * 100)}%`
                : points.length === 0
                  ? 'Flat 100%'
                  : `${points.length} pts`}
            </span>
          )}

          {points.length > 0 && !isTargetLocked && (
            <button
              type="button"
              onClick={() => {
                commitPoints([]);
                setSelectedPointId(null);
              }}
              title="Reset Volume Curve to Flat 100%"
              className="h-8 px-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer"
            >
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand Volume Graph' : 'Collapse Volume Graph'}
            aria-label={collapsed ? 'Expand Volume Graph' : 'Collapse Volume Graph'}
            className="h-8 px-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 flex items-center gap-1 text-[11px] cursor-pointer"
          >
            <SvgChevronDown
              className={`w-3.5 h-3.5 transition-transform ${collapsed ? 'rotate-180' : ''}`}
            />
            <span className="hidden sm:inline">{collapsed ? 'Show' : 'Hide'}</span>
          </button>
        </div>
      </div>

      {/* Synchronized Volume Graph Row (Frozen Left Y-Axis + Scroll-Aligned Envelope Canvas) */}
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
                  : isTargetLocked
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
