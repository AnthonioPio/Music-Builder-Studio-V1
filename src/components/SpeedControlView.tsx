import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeHexColor } from '../constants/audioCatalog';
import type { ProjectData, SpeedPoint } from '../types/music';
import { makeId } from '../utils/projectStorage';
import {
  MAX_SPEED_BPM,
  MIN_SPEED_BPM,
  clampBpm,
  evaluateSpeedAtBeat,
  getSortedSpeedEnvelope,
} from '../utils/speedAutomation';
import {
  SvgClear,
  SvgPan,
  SvgPlus,
  SvgSelect,
  SvgSpeedControl,
  SvgZoomIn,
  SvgZoomOut,
} from './Icons';

interface SpeedControlViewProps {
  project: ProjectData;
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  onChangeBpm: (bpm: number) => void;
  onChangeSpeedEnvelope: (next: SpeedPoint[]) => void;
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

const GRAPH_HEIGHT = 310;
const PAD_LEFT = 54;
const PAD_RIGHT = 20;
const PAD_TOP = 30;
const PAD_BOTTOM = 34;
const SPEED_ACCENT = '#10B981';

export const SpeedControlView: React.FC<SpeedControlViewProps> = ({
  project,
  rulerBeat,
  playheadBeat,
  isPlaying,
  onChangeBpm,
  onChangeSpeedEnvelope,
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
  const [focusedSectionId, setFocusedSectionId] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    beat: number;
    bpm: number;
    hoveredPointId: string | null;
  } | null>(null);

  const dragRef = useRef<
    | { kind: 'point'; pointId: string }
    | { kind: 'pan'; startClientX: number; startScrollLeft: number }
    | null
  >(null);

  const beatsPerBar = Math.max(1, project.beatsPerBar || 4);
  const totalBeats = Math.max(1, project.bars * beatsPerBar);
  const baseBpm = clampBpm(project.bpm, 120);
  const activePlayBeat = isPlaying ? playheadBeat : rulerBeat;

  const sortedPoints = useMemo(
    () =>
      getSortedSpeedEnvelope(project.speedEnvelope).map((pt) => ({
        ...pt,
        beat: Math.max(0, Math.min(totalBeats, pt.beat)),
        bpm: clampBpm(pt.bpm, baseBpm),
      })),
    [baseBpm, project.speedEnvelope, totalBeats],
  );

  const sectionEntries = useMemo(
    () =>
      project.sections.map((sec) => {
        const startBeat = Math.max(0, (sec.barFrom - 1) * beatsPerBar);
        const endBeat = Math.min(
          totalBeats,
          Math.max(startBeat + beatsPerBar, sec.barTo * beatsPerBar),
        );
        return {
          section: sec,
          startBeat,
          endBeat,
          spanBeats: Math.max(1, endBeat - startBeat),
          color: normalizeHexColor(sec.color, '#38BDF8'),
        };
      }),
    [beatsPerBar, project.sections, totalBeats],
  );

  const backdropNotes = useMemo(() => {
    const visibleLayerIds = new Set(
      project.layers.filter((l) => !l.hidden).map((l) => l.id),
    );
    return project.notes
      .filter((n) => visibleLayerIds.size === 0 || visibleLayerIds.has(n.layerId))
      .map((n) => ({
        startBeat: n.startBeat,
        duration: n.duration,
        midi: n.midi,
      }));
  }, [project.layers, project.notes]);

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
    if (selectedPointId && !sortedPoints.some((p) => p.id === selectedPointId)) {
      setSelectedPointId(null);
    }
  }, [selectedPointId, sortedPoints]);

  useEffect(() => {
    if (
      focusedSectionId &&
      !sectionEntries.some((s) => s.section.id === focusedSectionId)
    ) {
      setFocusedSectionId(null);
    }
  }, [focusedSectionId, sectionEntries]);

  const virtualWidth = Math.max(wrapWidth, Math.round(wrapWidth * zoomFactor));
  const virtualPlotW = Math.max(120, virtualWidth - PAD_LEFT - PAD_RIGHT);
  const visiblePlotW = Math.max(120, wrapWidth - PAD_LEFT - PAD_RIGHT);
  const plotH = Math.max(110, GRAPH_HEIGHT - PAD_TOP - PAD_BOTTOM);

  const beatToPx = useCallback(
    (beat: number) => PAD_LEFT + (beat / totalBeats) * virtualPlotW - scrollLeft,
    [scrollLeft, totalBeats, virtualPlotW],
  );

  const pxToBeat = useCallback(
    (cx: number) => {
      const ratio = Math.max(
        0,
        Math.min(1, (cx + scrollLeft - PAD_LEFT) / virtualPlotW),
      );
      return ratio * totalBeats;
    },
    [scrollLeft, totalBeats, virtualPlotW],
  );

  const bpmToPy = useCallback(
    (bpm: number) => {
      const clamped = Math.max(MIN_SPEED_BPM, Math.min(MAX_SPEED_BPM, bpm));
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

  const snapBeat = useCallback(
    (rawBeat: number) => {
      const clamped = Math.max(0, Math.min(totalBeats, rawBeat));
      if (snapMode === 'free') return Number(clamped.toFixed(7));
      const opt = SNAP_OPTIONS.find((s) => s.id === snapMode);
      const step =
        snapMode === 'bar'
          ? Math.max(1, beatsPerBar)
          : (opt?.beats ?? 1);
      const snapped = Math.round(clamped / step) * step;
      return Math.max(0, Math.min(totalBeats, Number(snapped.toFixed(7))));
    },
    [beatsPerBar, snapMode, totalBeats],
  );

  const formatBeatPos = useCallback(
    (beat: number): string => {
      const absBeat = Math.max(0, beat);
      const bar = Math.floor(absBeat / beatsPerBar) + 1;
      const beatInBar = (absBeat % beatsPerBar) + 1;
      return `Bar ${bar} · Bt ${Number(beatInBar.toFixed(2))}`;
    },
    [beatsPerBar],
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

  const focusSectionRange = useCallback(
    (sectionId: string | null) => {
      setFocusedSectionId(sectionId);
      if (!sectionId) {
        applyZoomAnchored(1);
        setScrollLeft(0);
        if (scrollWrapRef.current) scrollWrapRef.current.scrollLeft = 0;
        return;
      }
      const entry = sectionEntries.find((s) => s.section.id === sectionId);
      if (!entry) return;
      const desiredZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Number((totalBeats / Math.max(1, entry.spanBeats)).toFixed(2))),
      );
      const nextVirtualW = Math.max(wrapWidth, Math.round(wrapWidth * desiredZoom));
      const nextVirtualPlotW = Math.max(120, nextVirtualW - PAD_LEFT - PAD_RIGHT);
      const centerBeat = (entry.startBeat + entry.endBeat) * 0.5;
      const centerRatio = centerBeat / totalBeats;
      const nextScroll = Math.max(
        0,
        Math.round(centerRatio * nextVirtualPlotW - visiblePlotW * 0.5),
      );
      setZoomFactor(desiredZoom);
      setScrollLeft(nextScroll);
      requestAnimationFrame(() => {
        if (scrollWrapRef.current) {
          scrollWrapRef.current.scrollLeft = nextScroll;
        }
      });
    },
    [applyZoomAnchored, sectionEntries, totalBeats, visiblePlotW, wrapWidth],
  );

  // Render viewport-locked BPM automation canvas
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

    ctx.fillStyle = '#090C12';
    ctx.fillRect(0, 0, wrapWidth, GRAPH_HEIGHT);

    ctx.fillStyle = '#0D121C';
    ctx.fillRect(PAD_LEFT, PAD_TOP, visiblePlotW, plotH);

    // Horizontal BPM gridlines
    const bpmTicks = [20, 80, 140, 200, 260, 320];
    for (const tick of bpmTicks) {
      const py = bpmToPy(tick);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PAD_LEFT, py);
      ctx.lineTo(PAD_LEFT + visiblePlotW, py);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${tick}`, PAD_LEFT - 8, py);
    }

    // Highlighted Base BPM reference guide line
    const basePy = bpmToPy(baseBpm);
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(PAD_LEFT, basePy);
    ctx.lineTo(PAD_LEFT + visiblePlotW, basePy);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#FBBF24';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('BPM', 8, PAD_TOP - 8);

    // Clip scrollable region
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD_LEFT, 0, visiblePlotW + 2, GRAPH_HEIGHT);
    ctx.clip();

    // Section bands at top header + subtle boundary guides
    for (const entry of sectionEntries) {
      const sx1 = beatToPx(entry.startBeat);
      const sx2 = beatToPx(entry.endBeat);
      if (sx2 < PAD_LEFT || sx1 > PAD_LEFT + visiblePlotW) continue;
      const drawX = Math.max(PAD_LEFT, sx1);
      const drawRight = Math.min(PAD_LEFT + visiblePlotW, sx2);
      const drawW = drawRight - drawX;
      const isFocused = focusedSectionId === entry.section.id;

      if (drawW > 1) {
        ctx.fillStyle = isFocused ? `${entry.color}30` : `${entry.color}18`;
        ctx.fillRect(drawX, 6, drawW, PAD_TOP - 8);
        ctx.fillStyle = entry.color;
        ctx.fillRect(drawX, 6, drawW, isFocused ? 2.5 : 1.5);

        if (drawW > 26) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(drawX + 2, 6, drawW - 4, PAD_TOP - 8);
          ctx.clip();
          ctx.fillStyle = isFocused ? '#F8FAFC' : '#CBD5E1';
          ctx.font = `${isFocused ? '700' : '600'} 10px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(entry.section.name, drawX + 5, 17);
          ctx.restore();
        }
      }

      ctx.save();
      ctx.strokeStyle = isFocused ? `${entry.color}AA` : `${entry.color}44`;
      ctx.lineWidth = isFocused ? 1.5 : 1;
      if (sx1 >= PAD_LEFT && sx1 <= PAD_LEFT + visiblePlotW) {
        ctx.beginPath();
        ctx.moveTo(sx1, PAD_TOP);
        ctx.lineTo(sx1, PAD_TOP + plotH);
        ctx.stroke();
      }
      if (sx2 >= PAD_LEFT && sx2 <= PAD_LEFT + visiblePlotW) {
        ctx.beginPath();
        ctx.moveTo(sx2, PAD_TOP);
        ctx.lineTo(sx2, PAD_TOP + plotH);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle note backdrop so users can align tempo curves with phrases
    if (backdropNotes.length > 0) {
      let minMidi = 127;
      let maxMidi = 0;
      for (const n of backdropNotes) {
        if (n.midi < minMidi) minMidi = n.midi;
        if (n.midi > maxMidi) maxMidi = n.midi;
      }
      const midiSpan = Math.max(12, maxMidi - minMidi);
      ctx.fillStyle = '#38BDF8';
      ctx.globalAlpha = 0.13;
      for (const n of backdropNotes) {
        if (n.startBeat + n.duration < 0 || n.startBeat > totalBeats) continue;
        const nx1 = beatToPx(Math.max(0, n.startBeat));
        const nx2 = beatToPx(Math.min(totalBeats, n.startBeat + n.duration));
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

    // Bar & beat vertical gridlines
    const pxPerBeat = virtualPlotW / totalBeats;
    const pxPerBar = pxPerBeat * beatsPerBar;
    const barLabelStep = pxPerBar >= 44 ? 1 : pxPerBar >= 22 ? 2 : 4;
    const firstVisB = Math.max(0, Math.floor(pxToBeat(PAD_LEFT)));
    const lastVisB = Math.min(
      Math.ceil(totalBeats),
      Math.ceil(pxToBeat(PAD_LEFT + visiblePlotW)),
    );
    const totalBars = Math.ceil(totalBeats / beatsPerBar);

    for (let b = firstVisB; b <= lastVisB; b++) {
      if (b > totalBeats + 0.001) break;
      const px = beatToPx(b);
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

      if (b < totalBeats - 0.001 && pxPerBeat >= 32) {
        let subDivs = 128;
        while (subDivs > 2 && pxPerBeat / subDivs < 10) {
          subDivs = Math.floor(subDivs / 2);
        }
        if (pxPerBeat / subDivs >= 8) {
          for (let s = 1; s < subDivs; s++) {
            const sx = b + s / subDivs;
            if (sx >= totalBeats) break;
            const spx = beatToPx(sx);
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
        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`B${barIdx + 1}`, px + 3, PAD_TOP + plotH + 8);
      } else if (!isBar && pxPerBeat >= 36 && b < Math.ceil(totalBeats)) {
        const beatInBar = (b % beatsPerBar) + 1;
        ctx.fillStyle = '#64748B';
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`.${beatInBar}`, px + 3, PAD_TOP + plotH + 9);
      }
    }

    // BPM Curve & Fill
    const curvePts: Array<{ px: number; py: number }> = [];
    if (sortedPoints.length === 0) {
      const py = bpmToPy(baseBpm);
      curvePts.push({ px: beatToPx(0), py }, { px: beatToPx(totalBeats), py });
    } else {
      const first = sortedPoints[0];
      const last = sortedPoints[sortedPoints.length - 1];
      if (first.beat > 0.0001) {
        curvePts.push({ px: beatToPx(0), py: bpmToPy(first.bpm) });
      }
      for (const pt of sortedPoints) {
        curvePts.push({ px: beatToPx(pt.beat), py: bpmToPy(pt.bpm) });
      }
      if (last.beat < totalBeats - 0.0001) {
        curvePts.push({ px: beatToPx(totalBeats), py: bpmToPy(last.bpm) });
      }
    }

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
    grad.addColorStop(0, `${SPEED_ACCENT}4A`);
    grad.addColorStop(1, `${SPEED_ACCENT}08`);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = SPEED_ACCENT;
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
    if (activePlayBeat >= 0 && activePlayBeat <= totalBeats) {
      const phPx = beatToPx(activePlayBeat);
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

    // Control nodes
    for (const pt of sortedPoints) {
      const px = beatToPx(pt.beat);
      if (px < PAD_LEFT - 16 || px > PAD_LEFT + visiblePlotW + 16) continue;
      const py = bpmToPy(pt.bpm);
      const isSelected = pt.id === selectedPointId;
      const isHovered = hoverInfo?.hoveredPointId === pt.id;

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fillStyle = `${SPEED_ACCENT}33`;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 6.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#FFFFFF' : SPEED_ACCENT;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#090C12';
      ctx.stroke();

      if (isSelected || isHovered) {
        const label = `${Math.round(pt.bpm)} BPM`;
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
        ctx.strokeStyle = SPEED_ACCENT;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + tw / 2, by + 8);
      }
    }

    ctx.restore();

    // Plot border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.strokeRect(PAD_LEFT + 0.5, PAD_TOP + 0.5, visiblePlotW - 1, plotH - 1);
  }, [
    activePlayBeat,
    backdropNotes,
    baseBpm,
    beatToPx,
    beatsPerBar,
    bpmToPy,
    focusedSectionId,
    hoverInfo?.hoveredPointId,
    isPlaying,
    plotH,
    pxToBeat,
    sectionEntries,
    selectedPointId,
    sortedPoints,
    totalBeats,
    virtualPlotW,
    visiblePlotW,
    wrapWidth,
  ]);

  const findPointAtCanvasPos = useCallback(
    (cx: number, cy: number): SpeedPoint | null => {
      let best: SpeedPoint | null = null;
      let bestDist = 15;
      for (const pt of sortedPoints) {
        const px = beatToPx(pt.beat);
        const py = bpmToPy(pt.bpm);
        const d = Math.hypot(cx - px, cy - py);
        if (d <= bestDist) {
          bestDist = d;
          best = pt;
        }
      }
      return best;
    },
    [beatToPx, bpmToPy, sortedPoints],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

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

    if (activeTool === 'zoom') {
      if (e.button === 2 || e.shiftKey || e.altKey) {
        applyZoomAnchored(zoomFactor / 1.6, cx);
      } else if (e.button === 0) {
        applyZoomAnchored(zoomFactor * 1.6, cx);
      }
      return;
    }

    if (e.button === 2) {
      const hit = findPointAtCanvasPos(cx, cy);
      if (hit) {
        onChangeSpeedEnvelope(sortedPoints.filter((p) => p.id !== hit.id));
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

    const newBeat = snapBeat(pxToBeat(cx));
    const newBpm = pyToBpm(cy);
    const newPoint: SpeedPoint = {
      id: makeId('sp'),
      beat: newBeat,
      bpm: newBpm,
    };

    let nextPoints: SpeedPoint[];
    if (sortedPoints.length === 0) {
      const seeded: SpeedPoint[] = [];
      if (newBeat > 0.05) {
        seeded.push({ id: makeId('sp'), beat: 0, bpm: baseBpm });
      }
      seeded.push(newPoint);
      if (newBeat < totalBeats - 0.05) {
        seeded.push({ id: makeId('sp'), beat: totalBeats, bpm: baseBpm });
      }
      nextPoints = seeded;
    } else {
      nextPoints = [...sortedPoints, newPoint].sort((a, b) => a.beat - b.beat);
    }

    canvas.setPointerCapture(e.pointerId);
    onChangeSpeedEnvelope(nextPoints);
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

    if (dragRef.current?.kind === 'point') {
      const snappedBeat = snapBeat(pxToBeat(cx));
      const nextBpm = pyToBpm(cy);
      const pid = dragRef.current.pointId;
      const updated = sortedPoints
        .map((p) => (p.id === pid ? { ...p, beat: snappedBeat, bpm: nextBpm } : p))
        .sort((a, b) => a.beat - b.beat);
      onChangeSpeedEnvelope(updated);
      setHoverInfo({ beat: snappedBeat, bpm: nextBpm, hoveredPointId: pid });
      return;
    }

    const hit = findPointAtCanvasPos(cx, cy);
    const beat = pxToBeat(cx);
    setHoverInfo({
      beat,
      bpm: hit ? hit.bpm : evaluateSpeedAtBeat(baseBpm, sortedPoints, beat),
      hoveredPointId: hit?.id ?? null,
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsPanning(false);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTool !== 'add' && activeTool !== 'select') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const hit = findPointAtCanvasPos(cx, cy);
    if (hit) {
      onChangeSpeedEnvelope(sortedPoints.filter((p) => p.id !== hit.id));
      if (selectedPointId === hit.id) setSelectedPointId(null);
    }
  };

  const applyPreset = (
    preset: 'flat' | 'accelerando' | 'ritardando' | 'endingSlow' | 'swell' | 'halftime',
  ) => {
    if (preset === 'flat') {
      onChangeSpeedEnvelope([]);
      setSelectedPointId(null);
      return;
    }
    const mid = Number((totalBeats * 0.5).toFixed(3));
    if (preset === 'accelerando') {
      onChangeSpeedEnvelope([
        { id: makeId('sp'), beat: 0, bpm: clampBpm(Math.round(baseBpm * 0.72), baseBpm) },
        { id: makeId('sp'), beat: mid, bpm: baseBpm },
        { id: makeId('sp'), beat: totalBeats, bpm: clampBpm(Math.round(baseBpm * 1.28), baseBpm) },
      ]);
    } else if (preset === 'ritardando') {
      onChangeSpeedEnvelope([
        { id: makeId('sp'), beat: 0, bpm: clampBpm(Math.round(baseBpm * 1.22), baseBpm) },
        { id: makeId('sp'), beat: mid, bpm: baseBpm },
        { id: makeId('sp'), beat: totalBeats, bpm: clampBpm(Math.round(baseBpm * 0.68), baseBpm) },
      ]);
    } else if (preset === 'endingSlow') {
      onChangeSpeedEnvelope([
        { id: makeId('sp'), beat: 0, bpm: baseBpm },
        { id: makeId('sp'), beat: Number((totalBeats * 0.72).toFixed(3)), bpm: baseBpm },
        { id: makeId('sp'), beat: totalBeats, bpm: clampBpm(Math.round(baseBpm * 0.62), baseBpm) },
      ]);
    } else if (preset === 'swell') {
      onChangeSpeedEnvelope([
        { id: makeId('sp'), beat: 0, bpm: baseBpm },
        { id: makeId('sp'), beat: Number((totalBeats * 0.28).toFixed(3)), bpm: baseBpm },
        { id: makeId('sp'), beat: mid, bpm: clampBpm(Math.round(baseBpm * 1.25), baseBpm) },
        { id: makeId('sp'), beat: Number((totalBeats * 0.72).toFixed(3)), bpm: baseBpm },
        { id: makeId('sp'), beat: totalBeats, bpm: baseBpm },
      ]);
    } else if (preset === 'halftime') {
      onChangeSpeedEnvelope([
        { id: makeId('sp'), beat: 0, bpm: baseBpm },
        { id: makeId('sp'), beat: Number((totalBeats * 0.3).toFixed(3)), bpm: clampBpm(Math.round(baseBpm * 0.65), baseBpm) },
        { id: makeId('sp'), beat: Number((totalBeats * 0.7).toFixed(3)), bpm: clampBpm(Math.round(baseBpm * 0.65), baseBpm) },
        { id: makeId('sp'), beat: totalBeats, bpm: baseBpm },
      ]);
    }
    setSelectedPointId(null);
  };

  const selectedPoint = sortedPoints.find((p) => p.id === selectedPointId) ?? null;
  const livePlayBpm = Math.round(
    evaluateSpeedAtBeat(baseBpm, sortedPoints, activePlayBeat),
  );
  const currentSectionAtBeat = sectionEntries.find(
    (s) => activePlayBeat >= s.startBeat && activePlayBeat <= s.endBeat,
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto studio-scroll bg-[#0B0E14] p-3 sm:p-5">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Base Song Tempo & Live Speed Summary Card */}
        <div className="bg-[#131722] rounded-2xl border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <SvgSpeedControl className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-semibold text-slate-100">
                Speed Control
              </h3>
              <p className="text-xs text-slate-400">
                Automate tempo (BPM) changes across parts and sections of the song.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Base Tempo Slider + Numeric Input */}
            <div className="flex items-center gap-2 bg-[#0B0E14] px-3 py-1.5 rounded-xl border border-white/[0.08]">
              <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                Base BPM
              </span>
              <input
                type="range"
                min={MIN_SPEED_BPM}
                max={MAX_SPEED_BPM}
                step={1}
                value={baseBpm}
                aria-label="Base Song BPM Slider"
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val)) onChangeBpm(clampBpm(val, 120));
                }}
                className="studio-slider w-24 sm:w-32"
              />
              <input
                type="number"
                min={MIN_SPEED_BPM}
                max={MAX_SPEED_BPM}
                step={1}
                value={Math.round(baseBpm)}
                aria-label="Base Song BPM Value"
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  if (!Number.isNaN(val)) onChangeBpm(clampBpm(val, 120));
                }}
                className="w-14 h-7 px-1.5 rounded bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-right text-amber-300"
              />
            </div>

            {/* Instant Tempo Readout */}
            <div className="flex items-center gap-2 bg-[#0B0E14] px-3 py-1.5 rounded-xl border border-emerald-500/25">
              <span className="text-[11px] text-slate-400">
                {isPlaying ? 'Playhead' : 'Ruler'}
              </span>
              <span className="text-sm font-bold font-mono-tabular text-emerald-300">
                {livePlayBpm} BPM
              </span>
              {currentSectionAtBeat && (
                <span className="text-[11px] text-slate-400 truncate max-w-[110px]">
                  · {currentSectionAtBeat.section.name}
                </span>
              )}
            </div>

            {sortedPoints.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onChangeSpeedEnvelope([]);
                  setSelectedPointId(null);
                }}
                className="h-8 px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium cursor-pointer transition-colors"
              >
                Reset Speed Curve
              </button>
            )}
          </div>
        </div>

        {/* Interactive Speed Automation Curve Card */}
        <div className="bg-[#131722] rounded-2xl border border-white/[0.08] p-4 space-y-3">
          {/* Header & Tooling */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: SPEED_ACCENT }}
              />
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-slate-100 truncate">
                  Song Tempo Curve ({MIN_SPEED_BPM}–{MAX_SPEED_BPM} BPM)
                </h4>
                <p className="text-[11px] text-slate-400 truncate">
                  Bars 1–{project.bars} · {sortedPoints.length === 0 ? `Flat at ${Math.round(baseBpm)} BPM` : `${sortedPoints.length} tempo point${sortedPoints.length === 1 ? '' : 's'}`}
                </p>
              </div>
            </div>

            {/* Graph Tools + Snap + Horizontal Zoom */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div
                role="group"
                aria-label="Speed Graph Tools"
                className="flex flex-wrap items-center gap-0.5 bg-[#0B0E14] p-0.5 rounded-lg border border-white/[0.08]"
              >
                <button
                  type="button"
                  onClick={() => setActiveTool('select')}
                  aria-pressed={activeTool === 'select'}
                  title="Select & Move Existing Point"
                  className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    activeTool === 'select'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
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
                  title="Add & Edit Speed Points"
                  className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    activeTool === 'add'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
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
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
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
                  aria-label="Speed Graph Snap Resolution"
                  value={snapMode}
                  onChange={(e) => setSnapMode(e.target.value as SnapMode)}
                  className="h-6 bg-transparent text-[11px] font-mono-tabular font-semibold text-emerald-300 cursor-pointer focus:outline-none"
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

          {/* Section Focus Pills (when song has sections) */}
          {sectionEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-400 mr-1">Focus Section:</span>
              <button
                type="button"
                onClick={() => focusSectionRange(null)}
                className={`px-2 py-1 rounded-md border cursor-pointer transition-colors ${
                  focusedSectionId === null
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 font-semibold'
                    : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:bg-[#1A202E]'
                }`}
              >
                Whole Song
              </button>
              {sectionEntries.map((entry) => {
                const isFocused = focusedSectionId === entry.section.id;
                return (
                  <button
                    key={entry.section.id}
                    type="button"
                    onClick={() => focusSectionRange(entry.section.id)}
                    className={`px-2 py-1 rounded-md border flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isFocused
                        ? 'bg-[#1A2232] border-sky-400/60 text-white font-semibold'
                        : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:bg-[#1A202E]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-sm shrink-0"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span>{entry.section.name}</span>
                    <span className="text-slate-400 font-mono-tabular">
                      B{entry.section.barFrom}–{entry.section.barTo}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Presets & Live Hover Info */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400 mr-1">Shapes:</span>
              <button
                type="button"
                onClick={() => applyPreset('flat')}
                className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 cursor-pointer"
              >
                Flat ({Math.round(baseBpm)})
              </button>
              <button
                type="button"
                onClick={() => applyPreset('accelerando')}
                className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 cursor-pointer"
              >
                Accelerando
              </button>
              <button
                type="button"
                onClick={() => applyPreset('ritardando')}
                className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 cursor-pointer"
              >
                Ritardando
              </button>
              <button
                type="button"
                onClick={() => applyPreset('endingSlow')}
                className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 cursor-pointer"
              >
                Ending Slowdown
              </button>
              <button
                type="button"
                onClick={() => applyPreset('swell')}
                className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 cursor-pointer"
              >
                Speed Swell
              </button>
              <button
                type="button"
                onClick={() => applyPreset('halftime')}
                className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-slate-300 cursor-pointer"
              >
                Half-Time Dip
              </button>
            </div>

            <div className="font-mono-tabular text-slate-400">
              {hoverInfo ? (
                <span>
                  {formatBeatPos(hoverInfo.beat)} ·{' '}
                  <span className="text-emerald-300">
                    {Math.round(hoverInfo.bpm)} BPM
                  </span>
                </span>
              ) : activeTool === 'select' ? (
                <span>
                  Click a point to select or drag · Double-click or right-click point to remove
                </span>
              ) : activeTool === 'pan' ? (
                <span>Drag left or right on graph to pan horizontally</span>
              ) : activeTool === 'zoom' ? (
                <span>
                  Click to zoom in up to 32x at cursor · Shift-click or right-click to zoom out
                </span>
              ) : (
                <span>
                  Click graph to add BPM points · Drag to shape · Double-click or right-click to remove
                </span>
              )}
            </div>
          </div>

          {/* Scrollable Sticky Canvas Container */}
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
                    Selected Point ({formatBeatPos(selectedPoint.beat)})
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">Tempo</span>
                    <input
                      type="range"
                      min={MIN_SPEED_BPM}
                      max={MAX_SPEED_BPM}
                      step={1}
                      value={selectedPoint.bpm}
                      onChange={(e) => {
                        const nextBpm = clampBpm(parseFloat(e.target.value), baseBpm);
                        onChangeSpeedEnvelope(
                          sortedPoints.map((p) =>
                            p.id === selectedPoint.id ? { ...p, bpm: nextBpm } : p,
                          ),
                        );
                      }}
                      className="studio-slider w-28 sm:w-40"
                    />
                    <input
                      type="number"
                      min={MIN_SPEED_BPM}
                      max={MAX_SPEED_BPM}
                      step={1}
                      value={Math.round(selectedPoint.bpm)}
                      onChange={(e) => {
                        const raw = parseInt(e.target.value, 10);
                        if (Number.isNaN(raw)) return;
                        const clamped = clampBpm(raw, baseBpm);
                        onChangeSpeedEnvelope(
                          sortedPoints.map((p) =>
                            p.id === selectedPoint.id ? { ...p, bpm: clamped } : p,
                          ),
                        );
                      }}
                      className="w-16 h-7 px-1.5 rounded bg-[#1A202E] border border-white/[0.08] text-xs font-mono-tabular text-right text-emerald-300"
                    />
                    <span className="text-[11px] text-slate-400">BPM</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onChangeSpeedEnvelope(
                      sortedPoints.filter((p) => p.id !== selectedPoint.id),
                    );
                    setSelectedPointId(null);
                  }}
                  className="h-7 px-2.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <SvgClear className="w-3.5 h-3.5" />
                  <span>Remove Point</span>
                </button>
              </>
            ) : (
              <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  {sortedPoints.length === 0
                    ? `No speed automation points yet — playing at flat ${Math.round(baseBpm)} BPM.`
                    : `${sortedPoints.length} tempo point${sortedPoints.length === 1 ? '' : 's'} active.`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const midBeat = snapBeat(totalBeats * 0.5);
                    const targetBpm = clampBpm(Math.round(baseBpm * 0.85), baseBpm);
                    const pt: SpeedPoint = {
                      id: makeId('sp'),
                      beat: midBeat,
                      bpm: targetBpm,
                    };
                    const next =
                      sortedPoints.length === 0
                        ? [
                            { id: makeId('sp'), beat: 0, bpm: baseBpm },
                            pt,
                            { id: makeId('sp'), beat: totalBeats, bpm: baseBpm },
                          ]
                        : [...sortedPoints, pt].sort((a, b) => a.beat - b.beat);
                    onChangeSpeedEnvelope(next);
                    setSelectedPointId(pt.id);
                  }}
                  className="h-7 px-2.5 rounded-md bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <SvgPlus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Add Mid Point</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
