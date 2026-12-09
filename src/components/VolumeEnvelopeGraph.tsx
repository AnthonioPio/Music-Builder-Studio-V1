import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { makeId } from '../utils/projectStorage';
import {
  SvgClear,
  SvgPan,
  SvgPlus,
  SvgSelect,
  SvgZoomIn,
  SvgZoomOut,
} from './Icons';

export interface GraphEnvelopePoint {
  id: string;
  x: number;
  volume: number;
}

export interface GraphBackdropNote {
  startBeat: number;
  duration: number;
  midi: number;
}

interface VolumeEnvelopeGraphProps {
  title: string;
  subtitle?: string;
  accentColor: string;
  xMin: number;
  xMax: number;
  beatsPerBar: number;
  barOffset: number;
  baseVolume: number;
  disabled?: boolean;
  points: GraphEnvelopePoint[];
  backdropNotes: GraphBackdropNote[];
  playheadX: number | null;
  isPlaying: boolean;
  onChangePoints: (next: GraphEnvelopePoint[]) => void;
}

type SnapMode =
  | 'free'
  | 'bar'
  | 'beat'
  | '1/2'
  | '1/4'
  | '1/8'
  | '1/16'
  | '1/32'
  | '1/64'
  | '1/128';
type GraphTool = 'select' | 'add' | 'pan' | 'zoom';

const MIN_ZOOM = 1;
const MAX_ZOOM = 128;
const ZOOM_PRESETS = [1, 2, 4, 8, 16, 32, 64, 128];

const SNAP_OPTIONS: Array<{ id: SnapMode; label: string; beats?: number }> = [
  { id: 'free', label: 'Free' },
  { id: 'bar', label: 'Bar' },
  { id: 'beat', label: 'Beat', beats: 1 },
  { id: '1/2', label: '1/2', beats: 0.5 },
  { id: '1/4', label: '1/4', beats: 0.25 },
  { id: '1/8', label: '1/8', beats: 0.125 },
  { id: '1/16', label: '1/16', beats: 0.0625 },
  { id: '1/32', label: '1/32', beats: 0.03125 },
  { id: '1/64', label: '1/64', beats: 0.015625 },
  { id: '1/128', label: '1/128', beats: 0.0078125 },
];

const MAX_ENV_VOL = 1.5;
const GRAPH_HEIGHT = 290;
const PAD_LEFT = 48;
const PAD_RIGHT = 20;
const PAD_TOP = 24;
const PAD_BOTTOM = 34;

export const VolumeEnvelopeGraph: React.FC<VolumeEnvelopeGraphProps> = ({
  title,
  subtitle,
  accentColor,
  xMin,
  xMax,
  beatsPerBar,
  barOffset,
  baseVolume,
  disabled = false,
  points,
  backdropNotes,
  playheadX,
  isPlaying,
  onChangePoints,
}) => {
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [wrapWidth, setWrapWidth] = useState<number>(760);
  const [scrollLeft, setScrollLeft] = useState<number>(0);
  const [zoomFactor, setZoomFactor] = useState<number>(1);
  const [activeTool, setActiveTool] = useState<GraphTool>('add');
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [snapMode, setSnapMode] = useState<SnapMode>('beat');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    volume: number;
    hoveredPointId: string | null;
  } | null>(null);

  const dragRef = useRef<
    | { kind: 'point'; pointId: string }
    | { kind: 'pan'; startClientX: number; startScrollLeft: number }
    | null
  >(null);

  const spanX = Math.max(0.25, xMax - xMin);
  const sortedPoints = useMemo(
    () => [...points].sort((a, b) => a.x - b.x),
    [points],
  );

  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setWrapWidth(Math.max(320, Math.floor(entry.contentRect.width)));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (selectedPointId && !points.some((p) => p.id === selectedPointId)) {
      setSelectedPointId(null);
    }
  }, [points, selectedPointId]);

  const virtualWidth = Math.max(wrapWidth, Math.round(wrapWidth * zoomFactor));
  const virtualPlotW = Math.max(120, virtualWidth - PAD_LEFT - PAD_RIGHT);
  const visiblePlotW = Math.max(120, wrapWidth - PAD_LEFT - PAD_RIGHT);
  const plotH = Math.max(100, GRAPH_HEIGHT - PAD_TOP - PAD_BOTTOM);

  const xToPx = useCallback(
    (x: number) => PAD_LEFT + ((x - xMin) / spanX) * virtualPlotW - scrollLeft,
    [scrollLeft, spanX, virtualPlotW, xMin],
  );

  const pxToX = useCallback(
    (cx: number) => {
      const ratio = Math.max(
        0,
        Math.min(1, (cx + scrollLeft - PAD_LEFT) / virtualPlotW),
      );
      return xMin + ratio * spanX;
    },
    [scrollLeft, spanX, virtualPlotW, xMin],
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

  const snapXValue = useCallback(
    (rawX: number) => {
      const clamped = Math.max(xMin, Math.min(xMax, rawX));
      if (snapMode === 'free') return Number(clamped.toFixed(7));
      const opt = SNAP_OPTIONS.find((s) => s.id === snapMode);
      const step =
        snapMode === 'bar'
          ? Math.max(1, beatsPerBar)
          : (opt?.beats ?? 1);
      const snapped = xMin + Math.round((clamped - xMin) / step) * step;
      return Math.max(xMin, Math.min(xMax, Number(snapped.toFixed(7))));
    },
    [beatsPerBar, snapMode, xMax, xMin],
  );

  const evaluateAtX = useCallback(
    (x: number): number => {
      if (sortedPoints.length === 0) return 1;
      if (sortedPoints.length === 1) return sortedPoints[0].volume;
      if (x <= sortedPoints[0].x) return sortedPoints[0].volume;
      const last = sortedPoints[sortedPoints.length - 1];
      if (x >= last.x) return last.volume;
      for (let i = 0; i < sortedPoints.length - 1; i++) {
        const a = sortedPoints[i];
        const b = sortedPoints[i + 1];
        if (x >= a.x && x <= b.x) {
          const d = b.x - a.x;
          if (d <= 0.0001) return b.volume;
          const t = (x - a.x) / d;
          return a.volume + (b.volume - a.volume) * t;
        }
      }
      return last.volume;
    },
    [sortedPoints],
  );

  const formatBeatPos = useCallback(
    (relBeat: number): string => {
      const absBeat = Math.max(0, relBeat);
      const bar = barOffset + Math.floor(absBeat / beatsPerBar) + 1;
      const beatInBar = (absBeat % beatsPerBar) + 1;
      return `Bar ${bar} · Bt ${Number(beatInBar.toFixed(2))}`;
    },
    [barOffset, beatsPerBar],
  );

  // Render viewport-locked canvas synced with horizontal scroll (supports up to 32x cleanly)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(wrapWidth * dpr);
    canvas.height = Math.floor(GRAPH_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, wrapWidth, GRAPH_HEIGHT);

    // Outer background
    ctx.fillStyle = '#090C12';
    ctx.fillRect(0, 0, wrapWidth, GRAPH_HEIGHT);

    // Plot area background
    ctx.fillStyle = '#0D121C';
    ctx.fillRect(PAD_LEFT, PAD_TOP, visiblePlotW, plotH);

    // Horizontal Volume Gridlines (0%, 50%, 100%, 150%) — fixed Y-axis
    const volLevels = [0, 0.5, 1.0, 1.5];
    for (const v of volLevels) {
      const py = volToPy(v);
      const isUnity = Math.abs(v - 1.0) < 0.001;
      ctx.save();
      ctx.strokeStyle = isUnity
        ? 'rgba(245, 158, 11, 0.4)'
        : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = isUnity ? 1.25 : 1;
      if (isUnity) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(PAD_LEFT, py);
      ctx.lineTo(PAD_LEFT + visiblePlotW, py);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = isUnity ? '#FBBF24' : '#64748B';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(v * 100)}%`, PAD_LEFT - 8, py);
    }

    // Clip horizontally scrollable geometry inside plot + bottom bar labels band
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD_LEFT, 0, visiblePlotW + 4, GRAPH_HEIGHT);
    ctx.clip();

    // Subtle note backdrop so users see where notes occur in this layer/section
    if (backdropNotes.length > 0) {
      let minMidi = 127;
      let maxMidi = 0;
      for (const n of backdropNotes) {
        if (n.midi < minMidi) minMidi = n.midi;
        if (n.midi > maxMidi) maxMidi = n.midi;
      }
      const midiSpan = Math.max(12, maxMidi - minMidi);
      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.14;
      for (const n of backdropNotes) {
        if (n.startBeat + n.duration < xMin || n.startBeat > xMax) continue;
        const nx1 = xToPx(Math.max(xMin, n.startBeat));
        const nx2 = xToPx(Math.min(xMax, n.startBeat + n.duration));
        if (nx2 < PAD_LEFT || nx1 > PAD_LEFT + visiblePlotW) continue;
        const cx1 = Math.max(PAD_LEFT, nx1);
        const cx2 = Math.min(PAD_LEFT + visiblePlotW, nx2);
        const nw = Math.max(2, cx2 - cx1);
        const normY = (n.midi - minMidi) / midiSpan;
        const ny = PAD_TOP + plotH * (0.85 - normY * 0.7);
        ctx.fillRect(cx1, ny - 2, nw, 4);
      }
      ctx.globalAlpha = 1;
    }

    // Vertical Bar & Beat Gridlines (visible range only for O(viewport) speed at 32x)
    const pxPerBeat = virtualPlotW / spanX;
    const pxPerBar = pxPerBeat * beatsPerBar;
    const barLabelStep = pxPerBar >= 44 ? 1 : pxPerBar >= 22 ? 2 : 4;
    const firstVisB = Math.max(0, Math.floor(pxToX(PAD_LEFT) - xMin));
    const lastVisB = Math.min(
      Math.ceil(spanX),
      Math.ceil(pxToX(PAD_LEFT + visiblePlotW) - xMin),
    );
    const totalBars = Math.ceil(spanX / beatsPerBar);

    for (let b = firstVisB; b <= lastVisB; b++) {
      const xVal = xMin + b;
      if (xVal > xMax + 0.001) break;
      const px = xToPx(xVal);
      const isBar = b % beatsPerBar === 0;
      const barIdx = Math.round(b / beatsPerBar);

      if (isBar || pxPerBeat >= 14) {
        ctx.strokeStyle = isBar
          ? 'rgba(255, 255, 255, 0.16)'
          : 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 0.5, PAD_TOP);
        ctx.lineTo(px + 0.5, PAD_TOP + plotH);
        ctx.stroke();
      }

      // High-zoom sub-beat subdivisions (scales down to 1/128 beat when zoomed in up to 128x)
      if (xVal < xMax - 0.001 && pxPerBeat >= 32) {
        let subDivs = 128;
        while (subDivs > 2 && pxPerBeat / subDivs < 10) {
          subDivs = Math.floor(subDivs / 2);
        }
        if (pxPerBeat / subDivs >= 8) {
          for (let s = 1; s < subDivs; s++) {
            const sx = xVal + s / subDivs;
            if (sx >= xMax) break;
            const spx = xToPx(sx);
            const isHalf = subDivs >= 2 && s === subDivs / 2;
            const isQuarter = subDivs >= 4 && s % (subDivs / 4) === 0;
            ctx.strokeStyle = isHalf
              ? 'rgba(255, 255, 255, 0.065)'
              : isQuarter
                ? 'rgba(255, 255, 255, 0.04)'
                : 'rgba(255, 255, 255, 0.022)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(spx + 0.5, PAD_TOP);
            ctx.lineTo(spx + 0.5, PAD_TOP + plotH);
            ctx.stroke();
          }
        }
      }

      if (isBar && barIdx < totalBars + 1 && barIdx % barLabelStep === 0) {
        const displayBar = barOffset + barIdx + 1;
        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`B${displayBar}`, px + 3, PAD_TOP + plotH + 8);
      } else if (!isBar && pxPerBeat >= 36 && b < Math.ceil(spanX)) {
        const beatInBar = (b % beatsPerBar) + 1;
        ctx.fillStyle = '#64748B';
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`.${beatInBar}`, px + 3, PAD_TOP + plotH + 9);
      }
    }

    // Envelope Curve & Area Fill
    const curvePts: Array<{ px: number; py: number }> = [];
    if (sortedPoints.length === 0) {
      const py = volToPy(1);
      curvePts.push({ px: xToPx(xMin), py }, { px: xToPx(xMax), py });
    } else {
      const first = sortedPoints[0];
      const last = sortedPoints[sortedPoints.length - 1];
      if (first.x > xMin + 0.0001) {
        curvePts.push({ px: xToPx(xMin), py: volToPy(first.volume) });
      }
      for (const pt of sortedPoints) {
        curvePts.push({ px: xToPx(pt.x), py: volToPy(pt.volume) });
      }
      if (last.x < xMax - 0.0001) {
        curvePts.push({ px: xToPx(xMax), py: volToPy(last.volume) });
      }
    }

    // Fill area under curve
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

    // Curve stroke
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = sortedPoints.length === 0 ? 2 : 2.75;
    if (sortedPoints.length === 0) {
      ctx.setLineDash([6, 4]);
    }
    ctx.beginPath();
    curvePts.forEach((cp, idx) => {
      if (idx === 0) ctx.moveTo(cp.px, cp.py);
      else ctx.lineTo(cp.px, cp.py);
    });
    ctx.stroke();
    ctx.restore();

    // Playhead / Ruler vertical marker
    if (playheadX !== null && playheadX >= xMin && playheadX <= xMax) {
      const phPx = xToPx(playheadX);
      if (phPx >= PAD_LEFT && phPx <= PAD_LEFT + visiblePlotW) {
        ctx.save();
        ctx.strokeStyle = isPlaying ? '#10B981' : '#F59E0B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(phPx, PAD_TOP);
        ctx.lineTo(phPx, PAD_TOP + plotH);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Interactive control points
    for (const pt of sortedPoints) {
      const px = xToPx(pt.x);
      if (px < PAD_LEFT - 16 || px > PAD_LEFT + visiblePlotW + 16) continue;
      const py = volToPy(pt.volume);
      const isSelected = pt.id === selectedPointId;
      const isHovered = hoverInfo?.hoveredPointId === pt.id;

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fillStyle = `${accentColor}33`;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 6.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#FFFFFF' : accentColor;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#090C12';
      ctx.stroke();

      if (isSelected || isHovered) {
        const label = `${Math.round(pt.volume * 100)}%`;
        ctx.font = '700 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width + 10;
        const bx = Math.max(
          PAD_LEFT + 2,
          Math.min(PAD_LEFT + visiblePlotW - tw - 2, px - tw / 2),
        );
        const by = py < PAD_TOP + 24 ? py + 12 : py - 22;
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

    ctx.restore();

    // Border around fixed visible plot area
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD_LEFT + 0.5, PAD_TOP + 0.5, visiblePlotW - 1, plotH - 1);
  }, [
    accentColor,
    backdropNotes,
    barOffset,
    beatsPerBar,
    hoverInfo?.hoveredPointId,
    isPlaying,
    playheadX,
    plotH,
    pxToX,
    selectedPointId,
    sortedPoints,
    spanX,
    virtualPlotW,
    visiblePlotW,
    volToPy,
    wrapWidth,
    xMax,
    xMin,
    xToPx,
  ]);

  const findPointAtCanvasPos = useCallback(
    (cx: number, cy: number): GraphEnvelopePoint | null => {
      let best: GraphEnvelopePoint | null = null;
      let bestDist = 15;
      for (const pt of sortedPoints) {
        const px = xToPx(pt.x);
        const py = volToPy(pt.volume);
        const d = Math.hypot(cx - px, cy - py);
        if (d <= bestDist) {
          bestDist = d;
          best = pt;
        }
      }
      return best;
    },
    [sortedPoints, volToPy, xToPx],
  );

  const applyZoomAnchored = useCallback(
    (nextZoomRaw: number, canvasLocalX?: number) => {
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Number(nextZoomRaw.toFixed(2))),
      );
      const el = scrollWrapRef.current;
      if (!el) {
        setZoomFactor(nextZoom);
        return;
      }

      const currentScroll = el.scrollLeft;
      const anchorCanvasX =
        typeof canvasLocalX === 'number'
          ? Math.max(PAD_LEFT, Math.min(wrapWidth - PAD_RIGHT, canvasLocalX))
          : PAD_LEFT + visiblePlotW * 0.5;
      const ratio = Math.max(
        0,
        Math.min(1, (anchorCanvasX + currentScroll - PAD_LEFT) / virtualPlotW),
      );

      const nextVirtualW = Math.max(wrapWidth, Math.round(wrapWidth * nextZoom));
      const nextVirtualPlotW = Math.max(120, nextVirtualW - PAD_LEFT - PAD_RIGHT);
      const nextScroll = Math.max(
        0,
        Math.round(PAD_LEFT + ratio * nextVirtualPlotW - anchorCanvasX),
      );

      setZoomFactor(nextZoom);
      setScrollLeft(nextScroll);
      requestAnimationFrame(() => {
        if (scrollWrapRef.current) {
          scrollWrapRef.current.scrollLeft = nextScroll;
        }
      });
    },
    [virtualPlotW, visiblePlotW, wrapWidth],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    // Middle mouse or Pan tool starts horizontal timeline panning
    if (e.button === 1 || (activeTool === 'pan' && e.button === 0)) {
      const el = scrollWrapRef.current;
      if (!el) return;
      canvas.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startScrollLeft: el.scrollLeft,
      };
      setIsPanning(true);
      return;
    }

    // Zoom Horizontal tool: click zooms in at cursor; Shift/Alt/Right-click zooms out
    if (activeTool === 'zoom') {
      if (e.button === 2 || e.shiftKey || e.altKey) {
        applyZoomAnchored(zoomFactor / 1.6, cx);
      } else if (e.button === 0) {
        applyZoomAnchored(zoomFactor * 1.6, cx);
      }
      return;
    }

    if (disabled) return;

    // Right click deletes point directly in Select/Add mode
    if (e.button === 2) {
      const hit = findPointAtCanvasPos(cx, cy);
      if (hit) {
        onChangePoints(sortedPoints.filter((p) => p.id !== hit.id));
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

    // In Select Point mode, clicking empty space only clears selection
    if (activeTool === 'select') {
      setSelectedPointId(null);
      return;
    }

    if (
      cx < PAD_LEFT - 8 ||
      cx > PAD_LEFT + visiblePlotW + 8 ||
      cy < PAD_TOP - 8 ||
      cy > PAD_TOP + plotH + 8
    ) {
      return;
    }

    // Add Point mode: create node (and seed boundary anchors on first point)
    const newX = snapXValue(pxToX(cx));
    const newVol = pyToVol(cy);
    const newPoint: GraphEnvelopePoint = {
      id: makeId('vp'),
      x: newX,
      volume: newVol,
    };

    let nextPoints: GraphEnvelopePoint[];
    if (sortedPoints.length === 0) {
      const seeded: GraphEnvelopePoint[] = [];
      if (newX > xMin + 0.05) {
        seeded.push({ id: makeId('vp'), x: xMin, volume: 1 });
      }
      seeded.push(newPoint);
      if (newX < xMax - 0.05) {
        seeded.push({ id: makeId('vp'), x: xMax, volume: 1 });
      }
      nextPoints = seeded;
    } else {
      nextPoints = [...sortedPoints, newPoint].sort((a, b) => a.x - b.x);
    }

    canvas.setPointerCapture(e.pointerId);
    onChangePoints(nextPoints);
    setSelectedPointId(newPoint.id);
    dragRef.current = { kind: 'point', pointId: newPoint.id };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    if (dragRef.current?.kind === 'pan') {
      const el = scrollWrapRef.current;
      if (el) {
        const dx = e.clientX - dragRef.current.startClientX;
        const nextScroll = Math.max(0, dragRef.current.startScrollLeft - dx);
        el.scrollLeft = nextScroll;
        setScrollLeft(el.scrollLeft);
      }
      return;
    }

    if (dragRef.current?.kind === 'point' && !disabled) {
      const snappedX = snapXValue(pxToX(cx));
      const nextVol = pyToVol(cy);
      const pid = dragRef.current.pointId;
      const updated = sortedPoints
        .map((p) => (p.id === pid ? { ...p, x: snappedX, volume: nextVol } : p))
        .sort((a, b) => a.x - b.x);
      onChangePoints(updated);
      setHoverInfo({ x: snappedX, volume: nextVol, hoveredPointId: pid });
      return;
    }

    const hit = findPointAtCanvasPos(cx, cy);
    const rx = pxToX(cx);
    setHoverInfo({
      x: rx,
      volume: hit ? hit.volume : evaluateAtX(rx),
      hoveredPointId: hit?.id ?? null,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsPanning(false);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (disabled || (activeTool !== 'add' && activeTool !== 'select')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const hit = findPointAtCanvasPos(cx, cy);
    if (hit) {
      onChangePoints(sortedPoints.filter((p) => p.id !== hit.id));
      if (selectedPointId === hit.id) setSelectedPointId(null);
    }
  };

  const applyPreset = (preset: 'flat' | 'fadeIn' | 'fadeOut' | 'swell' | 'dip') => {
    if (disabled) return;
    if (preset === 'flat') {
      onChangePoints([]);
      setSelectedPointId(null);
      return;
    }
    const mid = Number((xMin + spanX * 0.5).toFixed(3));
    if (preset === 'fadeIn') {
      onChangePoints([
        { id: makeId('vp'), x: xMin, volume: 0.1 },
        { id: makeId('vp'), x: Number((xMin + spanX * 0.35).toFixed(3)), volume: 0.85 },
        { id: makeId('vp'), x: xMax, volume: 1.0 },
      ]);
    } else if (preset === 'fadeOut') {
      onChangePoints([
        { id: makeId('vp'), x: xMin, volume: 1.0 },
        { id: makeId('vp'), x: Number((xMin + spanX * 0.65).toFixed(3)), volume: 0.85 },
        { id: makeId('vp'), x: xMax, volume: 0.05 },
      ]);
    } else if (preset === 'swell') {
      onChangePoints([
        { id: makeId('vp'), x: xMin, volume: 0.45 },
        { id: makeId('vp'), x: mid, volume: 1.2 },
        { id: makeId('vp'), x: xMax, volume: 0.45 },
      ]);
    } else if (preset === 'dip') {
      onChangePoints([
        { id: makeId('vp'), x: xMin, volume: 1.0 },
        { id: makeId('vp'), x: Number((xMin + spanX * 0.3).toFixed(3)), volume: 0.35 },
        { id: makeId('vp'), x: Number((xMin + spanX * 0.7).toFixed(3)), volume: 0.35 },
        { id: makeId('vp'), x: xMax, volume: 1.0 },
      ]);
    }
    setSelectedPointId(null);
  };

  const selectedPoint = sortedPoints.find((p) => p.id === selectedPointId) ?? null;

  return (
    <div className="bg-[#131722] rounded-2xl border border-white/[0.08] p-4 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-3 h-3 rounded-full shrink-0"
            style={{ backgroundColor: accentColor }}
          />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-100 truncate">{title}</h3>
            {subtitle && (
              <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        {/* Graph Tools (Select Point / Add Point / Pan / Zoom Horizontal) + Snap + Zoom up to 32x */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Volume Graph Tools"
            className="flex flex-wrap items-center gap-0.5 bg-[#0B0E14] p-0.5 rounded-lg border border-white/[0.08]"
          >
            <button
              type="button"
              onClick={() => setActiveTool('select')}
              aria-pressed={activeTool === 'select'}
              title="Select & Move Existing Point"
              className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                activeTool === 'select'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <SvgSelect className="w-3.5 h-3.5" />
              <span>Select Point</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool('add')}
              aria-pressed={activeTool === 'add'}
              title="Add & Edit Volume Points"
              className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                activeTool === 'add'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <SvgPlus className="w-3.5 h-3.5" />
              <span>Add Point</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool('pan')}
              aria-pressed={activeTool === 'pan'}
              title="Pan Graph Horizontally"
              className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                activeTool === 'pan'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <SvgPan className="w-3.5 h-3.5" />
              <span>Pan</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool('zoom')}
              aria-pressed={activeTool === 'zoom'}
              title="Zoom Horizontal (Click to zoom in up to 128x, Shift/Right-click to zoom out)"
              className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                activeTool === 'zoom'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <SvgZoomIn className="w-3.5 h-3.5" />
              <span>Zoom Horizontal</span>
            </button>
          </div>

          <div className="flex items-center gap-1 bg-[#0B0E14] px-2 py-0.5 rounded-lg border border-white/[0.07]">
            <span className="text-[10px] font-semibold text-slate-400">Snap</span>
            <select
              aria-label="Graph Snap Resolution"
              value={snapMode}
              onChange={(e) => setSnapMode(e.target.value as SnapMode)}
              className="h-6 bg-transparent text-[11px] font-mono-tabular font-semibold text-amber-300 cursor-pointer focus:outline-none"
            >
              {SNAP_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-[#131722] text-slate-100">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-0.5 bg-[#0B0E14] p-0.5 rounded-lg border border-white/[0.07]">
            <button
              type="button"
              disabled={zoomFactor <= MIN_ZOOM}
              onClick={() => applyZoomAnchored(zoomFactor / 1.6)}
              title="Zoom Out Horizontally"
              aria-label="Zoom Out Horizontally"
              className="px-1.5 py-1 rounded-md text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <SvgZoomOut className="w-3.5 h-3.5" />
            </button>
            <select
              aria-label="Horizontal Zoom Resolution"
              value={String(zoomFactor)}
              onChange={(e) => applyZoomAnchored(parseFloat(e.target.value))}
              className="h-6 px-1.5 rounded bg-transparent text-[11px] font-mono-tabular text-sky-300 cursor-pointer focus:outline-none"
            >
              {!ZOOM_PRESETS.includes(zoomFactor) && (
                <option value={String(zoomFactor)} className="bg-[#131722]">
                  {Number(zoomFactor.toFixed(1))}x
                </option>
              )}
              {ZOOM_PRESETS.map((z) => (
                <option key={z} value={String(z)} className="bg-[#131722]">
                  {z}x
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={zoomFactor >= MAX_ZOOM}
              onClick={() => applyZoomAnchored(zoomFactor * 1.6)}
              title="Zoom In Horizontally (up to 128x)"
              aria-label="Zoom In Horizontally"
              className="px-1.5 py-1 rounded-md text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <SvgZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Presets & Quick Info Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-400 mr-1">Shapes:</span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => applyPreset('flat')}
            className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 disabled:opacity-40 cursor-pointer"
          >
            Flat 100%
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => applyPreset('fadeIn')}
            className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 disabled:opacity-40 cursor-pointer"
          >
            Fade In
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => applyPreset('fadeOut')}
            className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 disabled:opacity-40 cursor-pointer"
          >
            Fade Out
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => applyPreset('swell')}
            className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 disabled:opacity-40 cursor-pointer"
          >
            Swell
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => applyPreset('dip')}
            className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 disabled:opacity-40 cursor-pointer"
          >
            Dip Middle
          </button>
        </div>

        <div className="font-mono-tabular text-slate-400">
          {hoverInfo ? (
            <span>
              {formatBeatPos(hoverInfo.x)} · Curve{' '}
              <span className="text-amber-300">{Math.round(hoverInfo.volume * 100)}%</span>{' '}
              (Eff {Math.round(hoverInfo.volume * baseVolume * 100)}%)
            </span>
          ) : activeTool === 'select' ? (
            <span>
              Click a point to select or drag · Double-click or right-click point to remove
            </span>
          ) : activeTool === 'pan' ? (
            <span>
              Drag left or right on graph to pan horizontally
            </span>
          ) : activeTool === 'zoom' ? (
            <span>
              Click to zoom in up to 32x at cursor · Shift-click or right-click to zoom out
            </span>
          ) : (
            <span>
              Click graph to add points · Drag to shape · Double-click or right-click to remove
            </span>
          )}
        </div>
      </div>

      {/* Scrollable Canvas Container (Sticky viewport canvas handles up to 32x smoothly) */}
      <div
        ref={scrollWrapRef}
        onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
        className="w-full overflow-x-auto studio-scroll rounded-xl border border-white/[0.08] bg-[#090C12]"
      >
        <div style={{ width: virtualWidth, height: GRAPH_HEIGHT }} className="relative">
          <canvas
            ref={canvasRef}
            style={{ width: wrapWidth, height: GRAPH_HEIGHT }}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => {
              if (!dragRef.current) setHoverInfo(null);
            }}
            onDoubleClick={handleDoubleClick}
            className={`sticky left-0 top-0 block touch-none ${
              activeTool === 'pan'
                ? isPanning
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : activeTool === 'zoom'
                  ? 'cursor-zoom-in'
                  : disabled
                    ? 'cursor-not-allowed opacity-70'
                    : activeTool === 'select'
                      ? hoverInfo?.hoveredPointId
                        ? 'cursor-pointer'
                        : 'cursor-default'
                      : 'cursor-crosshair'
            }`}
          />
        </div>
      </div>

      {/* Selected Point Inspector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B0E14] rounded-xl px-3 py-2 border border-white/[0.07]">
        {selectedPoint ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-slate-200">
                Selected Point ({formatBeatPos(selectedPoint.x)})
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">Level</span>
                <input
                  type="range"
                  disabled={disabled}
                  min={0}
                  max={1.5}
                  step={0.01}
                  value={selectedPoint.volume}
                  onChange={(e) => {
                    const nextVol = parseFloat(e.target.value);
                    onChangePoints(
                      sortedPoints.map((p) =>
                        p.id === selectedPoint.id ? { ...p, volume: nextVol } : p,
                      ),
                    );
                  }}
                  className="studio-slider w-28 sm:w-36 disabled:opacity-45"
                />
                <input
                  type="number"
                  disabled={disabled}
                  min={0}
                  max={150}
                  step={1}
                  value={Math.round(selectedPoint.volume * 100)}
                  onChange={(e) => {
                    const pct = parseInt(e.target.value, 10);
                    if (Number.isNaN(pct)) return;
                    const clamped = Math.max(0, Math.min(150, pct)) / 100;
                    onChangePoints(
                      sortedPoints.map((p) =>
                        p.id === selectedPoint.id ? { ...p, volume: clamped } : p,
                      ),
                    );
                  }}
                  className="w-16 h-7 px-1.5 rounded bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-right text-amber-300"
                />
                <span className="text-[11px] text-slate-400">%</span>
              </div>
            </div>

            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onChangePoints(sortedPoints.filter((p) => p.id !== selectedPoint.id));
                setSelectedPointId(null);
              }}
              className="h-7 px-2.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <SvgClear className="w-3.5 h-3.5" />
              <span>Remove Point</span>
            </button>
          </>
        ) : (
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              {sortedPoints.length === 0
                ? 'No envelope points yet — playing at flat 100% of fader level.'
                : `${sortedPoints.length} automation point${sortedPoints.length === 1 ? '' : 's'} active.`}
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                const midX = snapXValue(xMin + spanX * 0.5);
                const pt: GraphEnvelopePoint = { id: makeId('vp'), x: midX, volume: 0.75 };
                const next =
                  sortedPoints.length === 0
                    ? [
                        { id: makeId('vp'), x: xMin, volume: 1 },
                        pt,
                        { id: makeId('vp'), x: xMax, volume: 1 },
                      ]
                    : [...sortedPoints, pt].sort((a, b) => a.x - b.x);
                onChangePoints(next);
                setSelectedPointId(pt.id);
              }}
              className="h-7 px-2.5 rounded-md bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <SvgPlus className="w-3.5 h-3.5 text-amber-400" />
              <span>Add Mid Point</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
