import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_MIDI,
  MIN_MIDI,
  darkenHexColor,
  findSegmentForSongBeat,
  getPlayableBeatSegments,
  getTotalPlayableBeats,
  isBeatInDisabledSection,
  isBeatInHiddenSection,
  isBlackKey,
  midiToNoteName,
  normalizeHexColor,
  playableOffsetToSongBeat,
  songBeatToPlayableOffset,
} from '../constants/audioCatalog';
import type { Layer, ProjectData } from '../types/music';
import {
  buildPlayableTimeMap,
  playableOffsetToTimeSec,
  timeSecToPlayableOffset,
} from '../utils/speedAutomation';
import { getProjectViewMemory, setProjectViewMemory } from '../utils/viewMemory';
import { SvgChevronDown, SvgLock, SvgMute, SvgVolume } from './Icons';

interface PianoViewProps {
  project: ProjectData;
  activeLayerId: string;
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  onSetRulerBeat: (beat: number) => void;
  onAuditionNote: (midi: number, layerId?: string) => void;
  onTogglePlayStop: () => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
}

type RangePreset = 'auto' | '3oct' | '4oct' | '5oct' | '6oct' | '7oct';

interface PianoKeyGeometry {
  midi: number;
  isBlack: boolean;
  x: number;
  width: number;
}

function snapRangeToWhiteEdges(minMidi: number, maxMidi: number): [number, number] {
  let lo = Math.max(MIN_MIDI, Math.min(MAX_MIDI, minMidi));
  let hi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, maxMidi));
  if (isBlackKey(lo) && lo > MIN_MIDI) lo -= 1;
  if (isBlackKey(hi) && hi < MAX_MIDI) hi += 1;
  return [lo, hi];
}

function buildPianoKeyGeometry(
  minMidi: number,
  maxMidi: number,
  totalWidth: number,
): {
  keys: PianoKeyGeometry[];
  keyByMidi: Map<number, PianoKeyGeometry>;
  whiteKeys: PianoKeyGeometry[];
  blackKeys: PianoKeyGeometry[];
} {
  const [lo, hi] = snapRangeToWhiteEdges(minMidi, maxMidi);
  let whiteCount = 0;
  for (let m = lo; m <= hi; m++) {
    if (!isBlackKey(m)) whiteCount++;
  }

  const whiteWidth = totalWidth / Math.max(1, whiteCount);
  const blackWidth = whiteWidth * 0.62;

  const keys: PianoKeyGeometry[] = [];
  const whiteKeys: PianoKeyGeometry[] = [];
  const blackKeys: PianoKeyGeometry[] = [];
  const keyByMidi = new Map<number, PianoKeyGeometry>();

  let whiteIdx = 0;
  for (let m = lo; m <= hi; m++) {
    if (!isBlackKey(m)) {
      const geo: PianoKeyGeometry = {
        midi: m,
        isBlack: false,
        x: whiteIdx * whiteWidth,
        width: whiteWidth,
      };
      keys.push(geo);
      whiteKeys.push(geo);
      keyByMidi.set(m, geo);
      whiteIdx++;
    } else {
      const x = whiteIdx * whiteWidth - blackWidth / 2;
      const geo: PianoKeyGeometry = {
        midi: m,
        isBlack: true,
        x,
        width: blackWidth,
      };
      keys.push(geo);
      blackKeys.push(geo);
      keyByMidi.set(m, geo);
    }
  }

  return { keys, keyByMidi, whiteKeys, blackKeys };
}

export const PianoView: React.FC<PianoViewProps> = ({
  project,
  activeLayerId,
  rulerBeat,
  playheadBeat,
  isPlaying,
  onSetRulerBeat,
  onAuditionNote,
  onTogglePlayStop,
  onUpdateLayer,
}) => {
  const savedMemory = useMemo(() => getProjectViewMemory(project.id).piano, [project.id]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const keyboardCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [stageSize, setStageSize] = useState({ width: 960, height: 560 });
  const [fallWindowSec, setFallWindowSec] = useState<number>(
    () => savedMemory?.fallWindowSec ?? 3,
  );
  const [rangePreset, setRangePreset] = useState<RangePreset>(
    () => savedMemory?.rangePreset ?? 'auto',
  );
  const [layerFilterId, setLayerFilterId] = useState<string>(
    () => savedMemory?.layerFilterId ?? 'all',
  );
  const [showNoteLabels, setShowNoteLabels] = useState<boolean>(
    () => savedMemory?.showNoteLabels ?? true,
  );
  const [showSections, setShowSections] = useState<boolean>(
    () => savedMemory?.showSections ?? true,
  );
  const [muteMenuOpen, setMuteMenuOpen] = useState<boolean>(false);
  const [sectionsMenuOpen, setSectionsMenuOpen] = useState<boolean>(false);
  const [manualPressedMidis, setManualPressedMidis] = useState<Set<number>>(() => new Set());
  const muteMenuRef = useRef<HTMLDivElement | null>(null);
  const sectionsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setProjectViewMemory(project.id, 'piano', {
      fallWindowSec,
      rangePreset,
      layerFilterId,
      showNoteLabels,
      showSections,
    });
  }, [fallWindowSec, layerFilterId, project.id, rangePreset, showNoteLabels, showSections]);

  useEffect(() => {
    if (!muteMenuOpen && !sectionsMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (muteMenuOpen && muteMenuRef.current && !muteMenuRef.current.contains(target)) {
        setMuteMenuOpen(false);
      }
      if (
        sectionsMenuOpen &&
        sectionsMenuRef.current &&
        !sectionsMenuRef.current.contains(target)
      ) {
        setSectionsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMuteMenuOpen(false);
        setSectionsMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [muteMenuOpen, sectionsMenuOpen]);

  const activeLayerFilterValid =
    layerFilterId === 'all' || project.layers.some((l) => l.id === layerFilterId);
  const effectiveLayerFilter = activeLayerFilterValid ? layerFilterId : 'all';

  const layerMap = useMemo(
    () => new Map(project.layers.map((l) => [l.id, l])),
    [project.layers],
  );

  const totalBeats = project.bars * project.beatsPerBar;
  const rangeStart = project.isolation.enabled
    ? Math.min(project.isolation.pointABeat, project.isolation.pointBBeat)
    : 0;
  const rangeEnd = project.isolation.enabled
    ? Math.max(project.isolation.pointABeat, project.isolation.pointBBeat)
    : totalBeats;

  const segments = useMemo(
    () =>
      getPlayableBeatSegments(
        rangeStart,
        rangeEnd,
        project.sections,
        project.beatsPerBar,
      ),
    [rangeStart, rangeEnd, project.sections, project.beatsPerBar],
  );
  const totalPlayableBeats = useMemo(() => getTotalPlayableBeats(segments), [segments]);
  const skippedSectionCount = useMemo(
    () => project.sections.filter((s) => Boolean(s.skip)).length,
    [project.sections],
  );

  const playableNotes = useMemo(() => {
    const out: Array<{
      id: string;
      midi: number;
      layerId: string;
      color: string;
      velocity: number;
      playableStart: number;
      playableEnd: number;
    }> = [];

    for (const note of project.notes) {
      const layer = layerMap.get(note.layerId);
      if (!layer || layer.hidden || layer.muted) continue;
      if (effectiveLayerFilter !== 'all' && layer.id !== effectiveLayerFilter) continue;
      if (
        isBeatInHiddenSection(note.startBeat, project.sections, project.beatsPerBar) ||
        isBeatInDisabledSection(note.startBeat, project.sections, project.beatsPerBar)
      ) {
        continue;
      }

      const seg = findSegmentForSongBeat(note.startBeat, segments);
      if (!seg) continue;

      const playableStart = seg.playableStart + (note.startBeat - seg.startBeat);
      const clampedEnd = Math.min(note.startBeat + note.duration, seg.endBeat);
      const playableEnd = seg.playableStart + Math.max(0.04, clampedEnd - seg.startBeat);

      out.push({
        id: note.id,
        midi: note.midi,
        layerId: layer.id,
        color: layer.locked ? darkenHexColor(layer.color, 0.38) : layer.color,
        velocity: note.velocity,
        playableStart,
        playableEnd,
      });
    }

    return out;
  }, [
    project.notes,
    project.sections,
    project.beatsPerBar,
    layerMap,
    effectiveLayerFilter,
    segments,
  ]);

  const playableSections = useMemo(() => {
    const out: Array<{
      id: string;
      sectionId: string;
      name: string;
      color: string;
      enabled: boolean;
      barFrom: number;
      barTo: number;
      playableStart: number;
      playableEnd: number;
    }> = [];

    for (const sec of project.sections) {
      if (sec.skip || sec.hidden) continue;
      const secStart = (sec.barFrom - 1) * project.beatsPerBar;
      const secEnd = sec.barTo * project.beatsPerBar;
      for (const seg of segments) {
        const ovStart = Math.max(seg.startBeat, secStart);
        const ovEnd = Math.min(seg.endBeat, secEnd);
        if (ovEnd <= ovStart + 0.0001) continue;
        out.push({
          id: `${sec.id}_${seg.playableStart}`,
          sectionId: sec.id,
          name: sec.name,
          color: normalizeHexColor(sec.color, '#38BDF8'),
          enabled: sec.enabled !== false,
          barFrom: sec.barFrom,
          barTo: sec.barTo,
          playableStart: seg.playableStart + (ovStart - seg.startBeat),
          playableEnd: seg.playableStart + (ovEnd - seg.startBeat),
        });
      }
    }

    return out;
  }, [project.sections, project.beatsPerBar, segments]);

  // Compute keyboard MIDI bounds
  const [minMidi, maxMidi] = useMemo<[number, number]>(() => {
    if (rangePreset === '3oct') return [48, 83]; // C3 - B5
    if (rangePreset === '4oct') return [36, 83]; // C2 - B5
    if (rangePreset === '5oct') return [36, 95]; // C2 - B6
    if (rangePreset === '6oct') return [24, 95]; // C1 - B6
    if (rangePreset === '7oct') return [MIN_MIDI, MAX_MIDI]; // C1 - B7

    // Auto fit: at least C3 (48) .. B5 (83), expanding by whole octaves to fit all playable notes
    let minN = 48;
    let maxN = 83;
    for (const n of playableNotes) {
      if (n.midi < minN) minN = n.midi;
      if (n.midi > maxN) maxN = n.midi;
    }
    const loOct = Math.max(MIN_MIDI, Math.floor(minN / 12) * 12);
    const hiOct = Math.min(MAX_MIDI, Math.floor(maxN / 12) * 12 + 11);
    return [loOct, hiOct];
  }, [playableNotes, rangePreset]);

  // Measure available stage container
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setStageSize({
          width: Math.max(300, width),
          height: Math.max(140, height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Spacebar toggles Play / Stop in Piano View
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
      if (e.code === 'Space') {
        e.preventDefault();
        onTogglePlayStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onTogglePlayStop]);

  const keyboardHeight = Math.max(76, Math.min(188, Math.round(stageSize.height * 0.3)));
  const waterfallHeight = Math.max(64, stageSize.height - keyboardHeight);

  const keyGeometry = useMemo(
    () => buildPianoKeyGeometry(minMidi, maxMidi, stageSize.width),
    [minMidi, maxMidi, stageSize.width],
  );

  const activeSongBeat = isPlaying ? playheadBeat : rulerBeat;
  const currentPlayableOffset = useMemo(
    () => songBeatToPlayableOffset(activeSongBeat, segments),
    [activeSongBeat, segments],
  );
  const playableTimeMap = useMemo(
    () => buildPlayableTimeMap(segments, project.bpm, project.speedEnvelope),
    [project.bpm, project.speedEnvelope, segments],
  );
  const currentPlayableTimeSec = useMemo(
    () => playableOffsetToTimeSec(currentPlayableOffset, playableTimeMap),
    [currentPlayableOffset, playableTimeMap],
  );

  const dropdownSections = useMemo(() => {
    const out: Array<{
      sectionId: string;
      name: string;
      color: string;
      enabled: boolean;
      barFrom: number;
      barTo: number;
      isActive: boolean;
    }> = [];

    for (const sec of project.sections) {
      if (sec.skip || sec.hidden) continue;
      const secStart = (sec.barFrom - 1) * project.beatsPerBar;
      const secEnd = sec.barTo * project.beatsPerBar;
      const isActive =
        activeSongBeat >= secStart - 0.0001 && activeSongBeat < secEnd - 0.0001;
      out.push({
        sectionId: sec.id,
        name: sec.name,
        color: normalizeHexColor(sec.color, '#38BDF8'),
        enabled: sec.enabled !== false,
        barFrom: sec.barFrom,
        barTo: sec.barTo,
        isActive,
      });
    }

    return out;
  }, [activeSongBeat, project.beatsPerBar, project.sections]);

  // Active notes hitting the keyboard right now (plus their layer color)
  const hittingKeysMap = useMemo(() => {
    const active = new Map<number, string>();
    const eps = 0.008;
    for (const n of playableNotes) {
      if (
        currentPlayableOffset >= n.playableStart - eps &&
        currentPlayableOffset < n.playableEnd
      ) {
        active.set(n.midi, n.color);
      }
    }
    return active;
  }, [playableNotes, currentPlayableOffset]);

  // Draw Falling Notes Waterfall Canvas
  useEffect(() => {
    const canvas = waterfallCanvasRef.current;
    if (!canvas) return;
    const width = stageSize.width;
    const height = waterfallHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Flat dark backdrop
    ctx.fillStyle = '#090C12';
    ctx.fillRect(0, 0, width, height);

    const pxPerSec = height / fallWindowSec;
    const maxVisiblePlayableBeat = timeSecToPlayableOffset(
      currentPlayableTimeSec + fallWindowSec,
      playableTimeMap,
    );

    const visibleSectionRects: Array<{
      sec: (typeof playableSections)[number];
      yTop: number;
      yBottom: number;
      visTop: number;
      visBottom: number;
    }> = [];

    if (showSections) {
      for (const sec of playableSections) {
        const deltaStartSec =
          playableOffsetToTimeSec(sec.playableStart, playableTimeMap) -
          currentPlayableTimeSec;
        const deltaEndSec =
          playableOffsetToTimeSec(sec.playableEnd, playableTimeMap) -
          currentPlayableTimeSec;
        if (deltaEndSec < 0 || deltaStartSec > fallWindowSec) continue;
        const yBottom = height - deltaStartSec * pxPerSec;
        const yTop = height - deltaEndSec * pxPerSec;
        const visTop = Math.max(0, yTop);
        const visBottom = Math.min(height, yBottom);
        if (visBottom <= visTop) continue;
        visibleSectionRects.push({ sec, yTop, yBottom, visTop, visBottom });

        // Tinted section band + left accent bar
        ctx.fillStyle = sec.enabled ? `${sec.color}16` : `${sec.color}09`;
        ctx.fillRect(0, visTop, width, visBottom - visTop);
        ctx.fillStyle = sec.enabled ? `${sec.color}CC` : `${sec.color}4D`;
        ctx.fillRect(0, visTop, 4, visBottom - visTop);
      }
    }

    // Subtle vertical lane shading for black keys and octave markers on C
    for (const key of keyGeometry.whiteKeys) {
      const isC = key.midi % 12 === 0;
      ctx.strokeStyle = isC ? 'rgba(245, 158, 11, 0.22)' : 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(key.x + 0.5, 0);
      ctx.lineTo(key.x + 0.5, height);
      ctx.stroke();
    }

    for (const key of keyGeometry.blackKeys) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(key.x, 0, key.width, height);
    }

    // Falling beat & bar grid lines synced to playable timeline
    const firstBeatTick = Math.max(0, Math.floor(currentPlayableOffset));
    const lastBeatTick = Math.min(
      Math.ceil(totalPlayableBeats),
      Math.ceil(maxVisiblePlayableBeat),
    );
    for (let pb = firstBeatTick; pb <= lastBeatTick; pb++) {
      const deltaSec =
        playableOffsetToTimeSec(pb, playableTimeMap) - currentPlayableTimeSec;
      const y = height - deltaSec * pxPerSec;
      if (y < -2 || y > height + 2) continue;
      const songBeatAtTick = playableOffsetToSongBeat(pb, segments);
      const isBarLine = Math.abs(songBeatAtTick % project.beatsPerBar) < 0.01;
      ctx.strokeStyle = isBarLine ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Section horizontal entry/exit dividers falling with the grid
    if (showSections) {
      for (const { sec, yTop, yBottom } of visibleSectionRects) {
        if (yBottom >= 0 && yBottom <= height) {
          ctx.strokeStyle = sec.enabled ? `${sec.color}AA` : `${sec.color}55`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, yBottom);
          ctx.lineTo(width, yBottom);
          ctx.stroke();
        }
        if (yTop >= 0 && yTop <= height) {
          ctx.strokeStyle = sec.enabled ? `${sec.color}44` : `${sec.color}25`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, yTop);
          ctx.lineTo(width, yTop);
          ctx.stroke();
        }
      }
    }

    // Draw falling note bars (white-key lane notes first, then black-key lane notes cleanly on top)
    const drawFallingNote = (n: (typeof playableNotes)[number]) => {
      const geo = keyGeometry.keyByMidi.get(n.midi);
      if (!geo) return;

      const deltaStartSec =
        playableOffsetToTimeSec(n.playableStart, playableTimeMap) -
        currentPlayableTimeSec;
      const deltaEndSec =
        playableOffsetToTimeSec(n.playableEnd, playableTimeMap) -
        currentPlayableTimeSec;
      if (deltaEndSec < 0 || deltaStartSec > fallWindowSec) return;

      const yBottom = height - deltaStartSec * pxPerSec;
      const yTop = height - deltaEndSec * pxPerSec;
      const rawH = yBottom - yTop;
      const barH = Math.max(6, rawH);
      const drawTop = rawH < 6 ? yBottom - 6 : yTop;

      const inset = geo.isBlack ? 1 : 1.5;
      const x = geo.x + inset;
      const w = Math.max(4, geo.width - inset * 2);

      const isHitting = deltaStartSec <= 0.008 && deltaEndSec > 0;
      const radius = Math.min(5, w * 0.25);

      ctx.save();
      ctx.globalAlpha = isHitting ? 1 : 0.78 + n.velocity * 0.2;
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.roundRect(x, drawTop, w, barH, radius);
      ctx.fill();

      // Subtle inner highlight + crisp border
      ctx.strokeStyle = isHitting ? '#FFFFFF' : '#0B0E14';
      ctx.lineWidth = isHitting ? 1.75 : 1.1;
      ctx.stroke();

      // Leading bottom edge bright cap (impact edge)
      const capY = Math.min(height - 3, yBottom - 3);
      if (capY >= drawTop && capY < height) {
        ctx.fillStyle = isHitting ? '#FFFFFF' : 'rgba(255,255,255,0.45)';
        ctx.fillRect(x + 1.5, capY, Math.max(2, w - 3), 2.5);
      }

      if (showNoteLabels && w >= 18 && barH >= 16) {
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#0B0E14';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const labelY = Math.min(height - 5, yBottom - 5);
        if (labelY - 10 >= drawTop) {
          ctx.fillText(midiToNoteName(n.midi), x + w / 2, labelY);
        }
      }
      ctx.restore();
    };

    for (const n of playableNotes) {
      if (!isBlackKey(n.midi)) drawFallingNote(n);
    }
    for (const n of playableNotes) {
      if (isBlackKey(n.midi)) drawFallingNote(n);
    }

    // Impact glow along piano hit line for active notes
    for (const [midi, color] of hittingKeysMap.entries()) {
      const geo = keyGeometry.keyByMidi.get(midi);
      if (!geo) continue;
      const grad = ctx.createLinearGradient(0, height - 22, 0, height);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `${color}88`);
      ctx.fillStyle = grad;
      ctx.fillRect(geo.x, height - 22, geo.width, 22);
    }

    // Crisp hit boundary line right above the piano keys
    ctx.fillStyle = isPlaying ? 'rgba(245, 158, 11, 0.7)' : 'rgba(148, 163, 184, 0.35)';
    ctx.fillRect(0, height - 2, width, 2);
  }, [
    currentPlayableOffset,
    currentPlayableTimeSec,
    fallWindowSec,
    hittingKeysMap,
    isPlaying,
    keyGeometry,
    playableNotes,
    playableSections,
    playableTimeMap,
    project.beatsPerBar,
    segments,
    showNoteLabels,
    showSections,
    stageSize.width,
    totalPlayableBeats,
    waterfallHeight,
  ]);

  // Draw Interactive Piano Keyboard Canvas
  useEffect(() => {
    const canvas = keyboardCanvasRef.current;
    if (!canvas) return;
    const width = stageSize.width;
    const height = keyboardHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = '#070A0F';
    ctx.fillRect(0, 0, width, height);

    const activeLayerColor =
      layerMap.get(effectiveLayerFilter === 'all' ? activeLayerId : effectiveLayerFilter)
        ?.color ?? '#F59E0B';

    // 1. White Keys
    for (const key of keyGeometry.whiteKeys) {
      const hitColor = hittingKeysMap.get(key.midi);
      const isManual = manualPressedMidis.has(key.midi);
      const isPressed = Boolean(hitColor) || isManual;
      const fillTint = hitColor ?? (isManual ? activeLayerColor : null);
      const pressOffset = isPressed ? 2 : 0;

      if (isPressed && fillTint) {
        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, fillTint);
        grad.addColorStop(1, darkenHexColor(fillTint, 0.24));
        ctx.fillStyle = grad;
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, '#E2E8F0');
        grad.addColorStop(0.15, '#F8FAFC');
        grad.addColorStop(1, '#CBD5E1');
        ctx.fillStyle = grad;
      }

      ctx.beginPath();
      ctx.roundRect(key.x + 0.5, pressOffset, Math.max(2, key.width - 1), height - 3 - pressOffset, [0, 0, 4, 4]);
      ctx.fill();

      // Key separator
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Subtle bottom bevel
      if (!isPressed) {
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(key.x + 1, height - 6, Math.max(1, key.width - 2), 3);
      }

      // Octave / Note Label on white keys
      const isC = key.midi % 12 === 0;
      if ((isC && key.width >= 12) || (showNoteLabels && key.width >= 20)) {
        ctx.fillStyle = isPressed ? '#090C12' : isC ? '#0F172A' : '#64748B';
        ctx.font = `${isC ? '700' : '500'} ${key.width < 18 ? 8 : 10}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(midiToNoteName(key.midi), key.x + key.width / 2, height - 9);
      }
    }

    // 2. Black Keys
    const blackHeight = Math.round(height * 0.62);
    for (const key of keyGeometry.blackKeys) {
      const hitColor = hittingKeysMap.get(key.midi);
      const isManual = manualPressedMidis.has(key.midi);
      const isPressed = Boolean(hitColor) || isManual;
      const fillTint = hitColor ?? (isManual ? activeLayerColor : null);
      const pressOffset = isPressed ? 2 : 0;

      if (isPressed && fillTint) {
        ctx.fillStyle = fillTint;
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, blackHeight);
        grad.addColorStop(0, '#1E293B');
        grad.addColorStop(0.75, '#0F172A');
        grad.addColorStop(1, '#020617');
        ctx.fillStyle = grad;
      }

      ctx.beginPath();
      ctx.roundRect(key.x, pressOffset, key.width, blackHeight - pressOffset, [0, 0, 3, 3]);
      ctx.fill();

      ctx.strokeStyle = isPressed ? '#FFFFFF' : '#020617';
      ctx.lineWidth = isPressed ? 1.25 : 1;
      ctx.stroke();

      if (!isPressed && key.width >= 6) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(key.x + 1.5, 2, Math.max(1, key.width - 3), 3);
      }
    }
  }, [
    activeLayerId,
    effectiveLayerFilter,
    hittingKeysMap,
    keyGeometry,
    keyboardHeight,
    layerMap,
    manualPressedMidis,
    showNoteLabels,
    stageSize.width,
  ]);

  // Interactive Keyboard Pointer / Glissando Support
  const activePointerKeysRef = useRef<Map<number, number>>(new Map());

  const findKeyMidiAt = useCallback(
    (x: number, y: number): number | null => {
      const blackHeight = Math.round(keyboardHeight * 0.62);
      if (y <= blackHeight) {
        for (const bk of keyGeometry.blackKeys) {
          if (x >= bk.x && x <= bk.x + bk.width) return bk.midi;
        }
      }
      for (const wk of keyGeometry.whiteKeys) {
        if (x >= wk.x && x <= wk.x + wk.width) return wk.midi;
      }
      return null;
    },
    [keyGeometry, keyboardHeight],
  );

  const syncManualPressedFromPointers = useCallback(() => {
    setManualPressedMidis(new Set(activePointerKeysRef.current.values()));
  }, []);

  const auditionLayerId =
    effectiveLayerFilter !== 'all' ? effectiveLayerFilter : activeLayerId;

  const handleKeyboardPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.setPointerCapture(e.pointerId);
    const midi = findKeyMidiAt(x, y);
    if (midi !== null) {
      activePointerKeysRef.current.set(e.pointerId, midi);
      syncManualPressedFromPointers();
      onAuditionNote(midi, auditionLayerId);
    }
  };

  const handleKeyboardPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePointerKeysRef.current.has(e.pointerId)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const midi = findKeyMidiAt(x, y);
    const prev = activePointerKeysRef.current.get(e.pointerId);
    if (midi !== null && midi !== prev) {
      activePointerKeysRef.current.set(e.pointerId, midi);
      syncManualPressedFromPointers();
      onAuditionNote(midi, auditionLayerId);
    }
  };

  const handleKeyboardPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerKeysRef.current.delete(e.pointerId)) {
      syncManualPressedFromPointers();
    }
  };

  // Waterfall Scrubbing when paused (drag up/down or mouse wheel)
  const scrubDragRef = useRef<{ startY: number; startOffset: number } | null>(null);

  const handleWaterfallPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPlaying || totalPlayableBeats <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubDragRef.current = {
      startY: e.clientY,
      startOffset: currentPlayableOffset,
    };
  };

  const handleWaterfallPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!scrubDragRef.current || isPlaying) return;
    const dy = e.clientY - scrubDragRef.current.startY;
    const secPerBeat = 60 / project.bpm;
    const pxPerBeat = (waterfallHeight / fallWindowSec) * secPerBeat;
    const deltaBeats = dy / Math.max(12, pxPerBeat);
    const nextOffset = Math.max(
      0,
      Math.min(totalPlayableBeats, scrubDragRef.current.startOffset + deltaBeats),
    );
    onSetRulerBeat(playableOffsetToSongBeat(nextOffset, segments));
  };

  const handleWaterfallPointerUp = () => {
    scrubDragRef.current = null;
  };

  const handleWaterfallWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (totalPlayableBeats <= 0) return;
    const stepBeats = (e.deltaY > 0 ? 1 : -1) * 0.5;
    const nextOffset = Math.max(
      0,
      Math.min(totalPlayableBeats, currentPlayableOffset + stepBeats),
    );
    onSetRulerBeat(playableOffsetToSongBeat(nextOffset, segments));
  };

  const currentBar = Math.floor(activeSongBeat / project.beatsPerBar) + 1;
  const currentBeatInBar = Math.floor(activeSongBeat % project.beatsPerBar) + 1;

  return (
    <main className="flex-1 min-h-0 flex flex-col bg-[#090C12] select-none overflow-hidden">
      {/* Compact Piano View Controls */}
      <div className="shrink-0 bg-[#131722] border-b border-white/[0.08] px-2.5 sm:px-4 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 h-8">
            <span className="text-[11px] font-medium text-slate-400">Pos</span>
            <span className="text-xs font-mono-tabular font-semibold text-amber-300">
              B{currentBar}.{currentBeatInBar}
            </span>
          </div>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
            <span className="text-[11px] text-slate-400">Fall</span>
            <select
              value={fallWindowSec}
              onChange={(e) => setFallWindowSec(Number(e.target.value))}
              aria-label="Fall duration window"
              className="bg-transparent text-xs font-mono-tabular text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value={2} className="bg-[#131722]">2s (Fast)</option>
              <option value={3} className="bg-[#131722]">3s</option>
              <option value={4} className="bg-[#131722]">4s</option>
              <option value={6} className="bg-[#131722]">6s (Slow)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
            <span className="text-[11px] text-slate-400">Keys</span>
            <select
              value={rangePreset}
              onChange={(e) => setRangePreset(e.target.value as RangePreset)}
              aria-label="Piano key range"
              className="bg-transparent text-xs text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="auto" className="bg-[#131722]">
                Auto Fit ({midiToNoteName(minMidi)}–{midiToNoteName(maxMidi)})
              </option>
              <option value="3oct" className="bg-[#131722]">3 Octaves (C3–B5)</option>
              <option value="4oct" className="bg-[#131722]">4 Octaves (C2–B5)</option>
              <option value="5oct" className="bg-[#131722]">5 Octaves (C2–B6)</option>
              <option value="6oct" className="bg-[#131722]">6 Octaves (C1–B6)</option>
              <option value="7oct" className="bg-[#131722]">Full 7 Oct (C1–B7)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
            <span className="text-[11px] text-slate-400">Layer</span>
            <select
              value={effectiveLayerFilter}
              onChange={(e) => setLayerFilterId(e.target.value)}
              aria-label="Filter falling notes by layer"
              className="bg-transparent text-xs text-slate-100 focus:outline-none cursor-pointer max-w-[140px]"
            >
              <option value="all" className="bg-[#131722]">All Active Layers</option>
              {project.layers.map((l) => (
                <option key={l.id} value={l.id} className="bg-[#131722]">
                  {l.name}
                  {l.muted ? ' (Muted)' : l.hidden ? ' (Hidden)' : ''}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setShowNoteLabels((v) => !v)}
            aria-pressed={showNoteLabels}
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              showNoteLabels
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
            }`}
          >
            Labels
          </button>

          <div ref={sectionsMenuRef} className="relative">
            {(() => {
              const activeSec = dropdownSections.find((s) => s.isActive);
              return (
                <>
                  <button
                    type="button"
                    onClick={() => setSectionsMenuOpen((v) => !v)}
                    aria-expanded={sectionsMenuOpen}
                    aria-haspopup="menu"
                    className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      sectionsMenuOpen
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                        : 'bg-[#0B0E14] border-white/[0.08] text-slate-200 hover:text-white hover:border-white/20'
                    }`}
                  >
                    {activeSec && (
                      <span
                        className="w-2 h-2 rounded-sm shrink-0"
                        style={{ backgroundColor: activeSec.color }}
                      />
                    )}
                    <span>{activeSec ? activeSec.name : 'Sections'}</span>
                    <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono-tabular text-slate-300">
                      {dropdownSections.length}
                    </span>
                    <SvgChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                        sectionsMenuOpen ? 'rotate-180 text-sky-300' : ''
                      }`}
                    />
                  </button>

                  {sectionsMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Jump to Section"
                      className="absolute left-0 top-full mt-1.5 w-64 max-w-[calc(100vw-24px)] rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl z-40 overflow-hidden"
                    >
                      <div className="px-3 py-2 border-b border-white/[0.08] bg-[#0E121B] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-200">
                          Jump to Section
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowSections((v) => !v)}
                            aria-pressed={showSections}
                            title="Toggle section tint bands on waterfall"
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                              showSections
                                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                                : 'bg-[#131722] border-white/[0.1] text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            Bands {showSections ? 'On' : 'Off'}
                          </button>
                          <span className="text-[10px] font-mono-tabular text-slate-400">
                            {dropdownSections.length} visible
                          </span>
                        </div>
                      </div>

                      <div className="max-h-[min(260px,50dvh)] overflow-y-auto studio-scroll p-1.5 space-y-1">
                        {dropdownSections.length === 0 ? (
                          <div className="px-2.5 py-3 text-xs text-slate-400 text-center">
                            No visible sections
                          </div>
                        ) : (
                          dropdownSections.map((sec) => (
                            <button
                              key={sec.sectionId}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onSetRulerBeat(
                                  Math.max(0, (sec.barFrom - 1) * project.beatsPerBar),
                                );
                                setSectionsMenuOpen(false);
                              }}
                              className={`w-full px-2.5 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                sec.isActive
                                  ? 'bg-[#1A202E] border-sky-400/45 text-slate-100 font-semibold'
                                  : 'bg-[#0B0E14] hover:bg-[#1A202E] border-white/[0.07] text-slate-200'
                              } ${!sec.enabled ? 'opacity-65' : ''}`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                                  style={{ backgroundColor: sec.color }}
                                />
                                <span className="truncate">{sec.name}</span>
                              </div>
                              <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                                B{sec.barFrom}–{sec.barTo}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {skippedSectionCount > 0 && (
            <span className="text-[11px] font-medium text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-md px-2 py-1">
              {skippedSectionCount} skipped section{skippedSectionCount > 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Layer Mute Dropdown (just above Scrub) + Playable Timeline Scrubber */}
        <div className="flex flex-col items-stretch sm:items-end gap-1.5 min-w-[220px] flex-1 max-w-[360px]">
          <div ref={muteMenuRef} className="relative flex items-center justify-end w-full">
            {(() => {
              const mutedCount = project.layers.filter((l) => Boolean(l.muted)).length;
              const activeCount = project.layers.length - mutedCount;
              const unlockedLayers = project.layers.filter((l) => !l.locked);
              const unlockedMutedCount = unlockedLayers.filter((l) => Boolean(l.muted)).length;

              return (
                <>
                  <button
                    type="button"
                    onClick={() => setMuteMenuOpen((v) => !v)}
                    aria-expanded={muteMenuOpen}
                    aria-haspopup="menu"
                    className={`h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                      muteMenuOpen
                        ? 'bg-[#1A202E] border-amber-500/50 text-slate-100'
                        : mutedCount > 0
                          ? 'bg-[#0B0E14] hover:bg-[#1A202E] border-rose-500/35 text-slate-200'
                          : 'bg-[#0B0E14] hover:bg-[#1A202E] border-white/[0.1] text-slate-200'
                    }`}
                  >
                    {mutedCount > 0 ? (
                      <SvgMute className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : (
                      <SvgVolume className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span>Mute Layers</span>
                    <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono-tabular text-slate-300">
                      {activeCount}/{project.layers.length} On
                    </span>
                    <SvgChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                        muteMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {muteMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Layer mute controls"
                      className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 w-72 max-w-[calc(100vw-24px)] rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl z-40 overflow-hidden"
                    >
                      <div className="px-3 py-2 border-b border-white/[0.08] bg-[#0E121B] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-200">
                          Layer Audio ({activeCount}/{project.layers.length} Active)
                        </span>
                        {unlockedLayers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const shouldUnmuteAll = unlockedMutedCount > 0;
                              for (const l of unlockedLayers) {
                                if (Boolean(l.muted) === shouldUnmuteAll) {
                                  onUpdateLayer(l.id, { muted: !shouldUnmuteAll });
                                }
                              }
                            }}
                            className="text-[10px] font-semibold text-sky-300 hover:text-sky-200 cursor-pointer"
                          >
                            {unlockedMutedCount > 0 ? 'Unmute All' : 'Mute All'}
                          </button>
                        )}
                      </div>

                      <div className="max-h-[min(260px,50dvh)] overflow-y-auto studio-scroll p-1.5 space-y-1">
                        {project.layers.map((layer) => {
                          const isMuted = Boolean(layer.muted);
                          const isLocked = Boolean(layer.locked);
                          const dotColor = isMuted
                            ? '#4B5563'
                            : isLocked
                              ? darkenHexColor(layer.color, 0.38)
                              : layer.color;

                          return (
                            <button
                              key={layer.id}
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={!isMuted}
                              disabled={isLocked}
                              onClick={() => onUpdateLayer(layer.id, { muted: !isMuted })}
                              title={
                                isLocked
                                  ? `${layer.name} is locked`
                                  : isMuted
                                    ? `Unmute ${layer.name}`
                                    : `Mute ${layer.name}`
                              }
                              className={`w-full px-2.5 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${
                                isMuted
                                  ? 'bg-[#191D26] border-slate-600/40 text-slate-400'
                                  : 'bg-[#0B0E14] hover:bg-[#1A202E] border-white/[0.07] text-slate-100'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: dotColor }}
                                />
                                <span
                                  className={`truncate font-medium ${
                                    isMuted ? 'line-through text-slate-400' : 'text-slate-100'
                                  }`}
                                >
                                  {layer.name}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {isLocked ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                                    <SvgLock className="w-3 h-3" />
                                    Locked
                                  </span>
                                ) : isMuted ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-300">
                                    <SvgMute className="w-3.5 h-3.5" />
                                    Muted
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                                    <SvgVolume className="w-3.5 h-3.5" />
                                    On
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          <div className="flex items-center gap-2.5 w-full">
            <span className="text-[11px] text-slate-400 whitespace-nowrap">Scrub</span>
            <input
              type="range"
              min={0}
              max={Math.max(0.25, totalPlayableBeats)}
              step={0.0625}
              value={Math.min(totalPlayableBeats, currentPlayableOffset)}
              onChange={(e) => {
                const offset = parseFloat(e.target.value);
                onSetRulerBeat(playableOffsetToSongBeat(offset, segments));
              }}
              aria-label="Scrub playable timeline"
              className="studio-slider flex-1"
            />
            <span className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap">
              {currentPlayableOffset.toFixed(1)}/{totalPlayableBeats.toFixed(1)}b
            </span>
          </div>
        </div>
      </div>

      {/* Falling Notes Stage + Piano Keyboard */}
      <div ref={stageRef} className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
        <canvas
          ref={waterfallCanvasRef}
          style={{ width: stageSize.width, height: waterfallHeight }}
          onPointerDown={handleWaterfallPointerDown}
          onPointerMove={handleWaterfallPointerMove}
          onPointerUp={handleWaterfallPointerUp}
          onPointerCancel={handleWaterfallPointerUp}
          onWheel={handleWaterfallWheel}
          className={`block touch-none ${isPlaying ? 'cursor-default' : 'cursor-ns-resize'}`}
        />

        {playableNotes.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-10 flex justify-center px-4">
            <div className="bg-[#131722]/90 border border-white/[0.1] rounded-xl px-4 py-2.5 text-xs text-slate-300 text-center">
              {totalPlayableBeats <= 0
                ? 'All sections are skipped — unskip a section to preview falling notes.'
                : 'No notes in active layers yet. Add notes in Timeline or tap the piano keys below.'}
            </div>
          </div>
        )}

        <canvas
          ref={keyboardCanvasRef}
          style={{ width: stageSize.width, height: keyboardHeight }}
          onPointerDown={handleKeyboardPointerDown}
          onPointerMove={handleKeyboardPointerMove}
          onPointerUp={handleKeyboardPointerUp}
          onPointerCancel={handleKeyboardPointerUp}
          className="block touch-none cursor-pointer shrink-0"
        />
      </div>
    </main>
  );
};
