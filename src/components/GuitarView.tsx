import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  darkenHexColor,
  findSegmentForSongBeat,
  getPlayableBeatSegments,
  getTotalPlayableBeats,
  isBeatInDisabledSection,
  isBeatInHiddenSection,
  midiToNoteName,
  normalizeHexColor,
  playableOffsetToSongBeat,
  songBeatToPlayableOffset,
} from '../constants/audioCatalog';
import type { Layer, ProjectData } from '../types/music';
import {
  getHandBoxWidth,
  mapNotesToFretboardErgonomic,
  type GuitarErgonomicContext,
  type HandPositionMode,
  type LockedFretEntry,
} from '../utils/guitarErgonomics';
import { getProjectViewMemory, setProjectViewMemory } from '../utils/viewMemory';
import { SvgChevronDown, SvgLock, SvgMute, SvgVolume } from './Icons';

interface GuitarViewProps {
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

type TuningId = 'standard' | 'dropD' | 'eb' | 'openG' | 'dadgad' | 'seven';
type VoicingMode = 'smart' | 'all';

interface TuningPreset {
  id: TuningId;
  label: string;
  /** High visual string (top) -> bass visual string (bottom), MIDI values */
  strings: number[];
}

const TUNING_PRESETS: TuningPreset[] = [
  { id: 'standard', label: 'Standard (E A D G B E)', strings: [64, 59, 55, 50, 45, 40] },
  { id: 'dropD', label: 'Drop D (D A D G B E)', strings: [64, 59, 55, 50, 45, 38] },
  { id: 'eb', label: 'Half-Step Down (Eb)', strings: [63, 58, 54, 49, 44, 39] },
  { id: 'openG', label: 'Open G (D G D G B D)', strings: [62, 59, 55, 50, 43, 38] },
  { id: 'dadgad', label: 'DADGAD', strings: [62, 57, 55, 50, 45, 38] },
  { id: 'seven', label: '7-String (B E A D G B E)', strings: [64, 59, 55, 50, 45, 40, 35] },
];

const SINGLE_INLAY_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_INLAY_FRETS = new Set([12, 24]);

const PITCH_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

function detectChordLabel(midis: number[]): string {
  if (midis.length === 0) return '—';
  const sorted = Array.from(new Set(midis)).sort((a, b) => a - b);
  if (sorted.length === 1) return midiToNoteName(sorted[0]);
  if (sorted.length === 2) {
    const interval = (sorted[1] - sorted[0]) % 12;
    const rootName = PITCH_NAMES[sorted[0] % 12];
    if (interval === 7) return `${rootName}5`;
    return `${midiToNoteName(sorted[0])} + ${midiToNoteName(sorted[1])}`;
  }

  const pcs = Array.from(new Set(sorted.map((m) => ((m % 12) + 12) % 12)));
  if (pcs.length === 1) return PITCH_NAMES[pcs[0]];

  const bassPc = ((sorted[0] % 12) + 12) % 12;
  const templates: Array<{ suffix: string; intervals: number[] }> = [
    { suffix: '', intervals: [0, 4, 7] },
    { suffix: 'm', intervals: [0, 3, 7] },
    { suffix: '5', intervals: [0, 7] },
    { suffix: 'maj7', intervals: [0, 4, 7, 11] },
    { suffix: '7', intervals: [0, 4, 7, 10] },
    { suffix: 'm7', intervals: [0, 3, 7, 10] },
    { suffix: 'sus2', intervals: [0, 2, 7] },
    { suffix: 'sus4', intervals: [0, 5, 7] },
    { suffix: 'dim', intervals: [0, 3, 6] },
    { suffix: 'aug', intervals: [0, 4, 8] },
  ];

  let bestScore = -1;
  let bestLabel = '';

  for (const root of pcs) {
    const rel = new Set(pcs.map((p) => (p - root + 12) % 12));
    for (const tpl of templates) {
      const matched = tpl.intervals.filter((iv) => rel.has(iv)).length;
      if (matched < Math.min(2, tpl.intervals.length)) continue;
      const missing = tpl.intervals.length - matched;
      const extra = pcs.length - matched;
      if (missing > 0) continue;
      const score = matched * 10 - extra * 3 + (root === bassPc ? 4 : 0);
      if (score > bestScore) {
        bestScore = score;
        const rootName = PITCH_NAMES[root];
        bestLabel =
          root === bassPc ? `${rootName}${tpl.suffix}` : `${rootName}${tpl.suffix}/${PITCH_NAMES[bassPc]}`;
      }
    }
  }

  if (bestLabel) return bestLabel;
  return sorted.slice(0, 4).map((m) => midiToNoteName(m)).join(' · ');
}

interface FretGeometry {
  nutX: number;
  openWidth: number;
  fretLinesX: number[]; // length = fretCount + 1 (index 0 = nutX, index f = wire right of fret f)
  neckTop: number;
  neckBottom: number;
  stringYs: number[];
}

function buildFretGeometry(
  width: number,
  height: number,
  stringCount: number,
  fretCount: number,
): FretGeometry {
  const padLeft = Math.max(44, Math.min(68, Math.round(width * 0.06)));
  const padRight = Math.max(18, Math.min(34, Math.round(width * 0.025)));
  const openWidth = Math.max(34, Math.min(54, Math.round(width * 0.048)));
  const nutX = padLeft + openWidth;
  const usableNeckWidth = Math.max(180, width - nutX - padRight);

  // Gently tapered fret widths (authentic look while keeping upper frets playable)
  const ratio = 0.968;
  const weights: number[] = [];
  let sumWeights = 0;
  for (let f = 1; f <= fretCount; f++) {
    const w = Math.pow(ratio, f - 1);
    weights.push(w);
    sumWeights += w;
  }

  const fretLinesX: number[] = [nutX];
  let acc = nutX;
  for (let f = 0; f < fretCount; f++) {
    acc += (weights[f] / sumWeights) * usableNeckWidth;
    fretLinesX.push(acc);
  }

  const headerSpace = Math.min(34, Math.max(18, Math.round(height * 0.12)));
  const footerSpace = Math.min(34, Math.max(18, Math.round(height * 0.12)));
  const maxNeckHeight = Math.max(96, height - headerSpace - footerSpace);
  const neckHeight = Math.min(maxNeckHeight, Math.max(96, stringCount * 42));
  const neckTop = Math.round((height - neckHeight) / 2);
  const neckBottom = neckTop + neckHeight;

  const stringPad = Math.max(10, Math.min(22, Math.round(neckHeight * 0.11)));
  const innerH = Math.max(40, neckHeight - stringPad * 2);
  const stringYs: number[] = [];
  for (let s = 0; s < stringCount; s++) {
    const t = stringCount === 1 ? 0.5 : s / (stringCount - 1);
    stringYs.push(neckTop + stringPad + t * innerH);
  }

  return { nutX, openWidth, fretLinesX, neckTop, neckBottom, stringYs };
}

export const GuitarView: React.FC<GuitarViewProps> = ({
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
  const savedMemory = useMemo(() => getProjectViewMemory(project.id).guitar, [project.id]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const muteMenuRef = useRef<HTMLDivElement | null>(null);
  const sectionsMenuRef = useRef<HTMLDivElement | null>(null);

  const [stageSize, setStageSize] = useState({ width: 960, height: 420 });
  const [tuningId, setTuningId] = useState<TuningId>(() => savedMemory?.tuningId ?? 'standard');
  const [capo, setCapo] = useState<number>(() => savedMemory?.capo ?? 0);
  const userEditedFretsRef = useRef<boolean>(savedMemory?.userEditedFrets ?? false);
  const [userEditedFrets, setUserEditedFrets] = useState<boolean>(
    () => savedMemory?.userEditedFrets ?? false,
  );
  const [fretCount, setFretCount] = useState<number>(() => {
    if (savedMemory?.userEditedFrets) return savedMemory.fretCount;
    return typeof window !== 'undefined' && window.innerHeight > window.innerWidth ? 12 : 19;
  });
  const [voicingMode, setVoicingMode] = useState<VoicingMode>(
    () => savedMemory?.voicingMode ?? 'smart',
  );
  const [positionMode, setPositionMode] = useState<HandPositionMode>(
    () => savedMemory?.positionMode ?? 'ergonomic',
  );
  const [manualAnchorFret, setManualAnchorFret] = useState<number | null>(
    () => savedMemory?.manualAnchorFret ?? null,
  );
  const [selectedLayerId, setSelectedLayerId] = useState<string>(
    () => savedMemory?.selectedLayerId || activeLayerId || project.layers[0]?.id || '',
  );
  const [showNoteLabels, setShowNoteLabels] = useState<boolean>(
    () => savedMemory?.showNoteLabels ?? true,
  );
  const [showUpcoming, setShowUpcoming] = useState<boolean>(
    () => savedMemory?.showUpcoming ?? false,
  );
  const [sectionsMenuOpen, setSectionsMenuOpen] = useState<boolean>(false);
  const [muteMenuOpen, setMuteMenuOpen] = useState<boolean>(false);
  const [manualActivePlucks, setManualActivePlucks] = useState<
    Array<{ stringIdx: number; fret: number; midi: number }>
  >([]);

  const pointerDownRef = useRef<boolean>(false);
  const lastPluckedCellRef = useRef<string | null>(null);
  const lastManualClearTimerRef = useRef<number | null>(null);
  const lockedStateRef = useRef<{
    configKey: string;
    prevOffset: number;
    lastSoundingOffset: number;
    anchorFret: number;
    prevStringIndices: number[];
    prevMidis: number[];
    locks: Map<string, LockedFretEntry>;
  }>({
    configKey: '',
    prevOffset: -Infinity,
    lastSoundingOffset: -Infinity,
    anchorFret: (savedMemory?.capo ?? 0) + 1,
    prevStringIndices: [],
    prevMidis: [],
    locks: new Map(),
  });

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

  useEffect(() => {
    return () => {
      if (lastManualClearTimerRef.current !== null) {
        window.clearTimeout(lastManualClearTimerRef.current);
      }
    };
  }, []);

  // Measure available fretboard stage container & sync portrait default fret count
  useEffect(() => {
    const syncOrientationFrets = () => {
      if (!userEditedFretsRef.current) {
        setFretCount(window.innerHeight > window.innerWidth ? 12 : 19);
      }
    };
    window.addEventListener('resize', syncOrientationFrets);

    const el = stageRef.current;
    if (!el) return () => window.removeEventListener('resize', syncOrientationFrets);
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
    return () => {
      window.removeEventListener('resize', syncOrientationFrets);
      ro.disconnect();
    };
  }, []);

  // Spacebar toggles Play / Stop in Guitar View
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

  const tuning = useMemo(
    () => TUNING_PRESETS.find((t) => t.id === tuningId) ?? TUNING_PRESETS[0],
    [tuningId],
  );

  const effectiveLayerId = project.layers.some((l) => l.id === selectedLayerId)
    ? selectedLayerId
    : project.layers.some((l) => l.id === activeLayerId)
      ? activeLayerId
      : (project.layers[0]?.id ?? '');

  const effectiveAuditionLayerId = effectiveLayerId;

  useEffect(() => {
    setProjectViewMemory(project.id, 'guitar', {
      tuningId,
      capo,
      fretCount,
      userEditedFrets,
      voicingMode,
      positionMode,
      manualAnchorFret,
      selectedLayerId: effectiveLayerId,
      showNoteLabels,
      showUpcoming,
    });
  }, [
    capo,
    effectiveLayerId,
    fretCount,
    manualAnchorFret,
    positionMode,
    project.id,
    showNoteLabels,
    showUpcoming,
    tuningId,
    userEditedFrets,
    voicingMode,
  ]);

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
      if (layer.id !== effectiveLayerId) continue;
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
    effectiveLayerId,
    segments,
  ]);

  const activeSongBeat = isPlaying ? playheadBeat : rulerBeat;
  const currentPlayableOffset = useMemo(
    () => songBeatToPlayableOffset(activeSongBeat, segments),
    [activeSongBeat, segments],
  );

  const playableSections = useMemo(() => {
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
      const isNow = activeSongBeat >= secStart - 0.0001 && activeSongBeat < secEnd - 0.0001;
      out.push({
        sectionId: sec.id,
        name: sec.name,
        color: normalizeHexColor(sec.color, '#38BDF8'),
        enabled: sec.enabled !== false,
        barFrom: sec.barFrom,
        barTo: sec.barTo,
        isActive: isNow,
      });
    }
    return out;
  }, [project.sections, project.beatsPerBar, activeSongBeat]);

  // Active & upcoming notes at current beat
  const { activeNotes, upcomingNotes } = useMemo(() => {
    type TimedMidiNote = {
      id: string;
      midi: number;
      color: string;
      layerId: string;
      playableStart: number;
    };
    const activeByMidi = new Map<number, TimedMidiNote>();
    const upcomingByMidi = new Map<number, TimedMidiNote>();
    const eps = 0.008;
    const lookAheadBeats = 0.85;

    for (const n of playableNotes) {
      if (
        currentPlayableOffset >= n.playableStart - eps &&
        currentPlayableOffset < n.playableEnd
      ) {
        const existing = activeByMidi.get(n.midi);
        if (!existing || n.playableStart < existing.playableStart) {
          activeByMidi.set(n.midi, {
            id: n.id,
            midi: n.midi,
            color: n.color,
            layerId: n.layerId,
            playableStart: n.playableStart,
          });
        }
      } else if (
        n.playableStart > currentPlayableOffset &&
        n.playableStart <= currentPlayableOffset + lookAheadBeats
      ) {
        const existing = upcomingByMidi.get(n.midi);
        if (!existing || n.playableStart < existing.playableStart) {
          upcomingByMidi.set(n.midi, {
            id: n.id,
            midi: n.midi,
            color: n.color,
            layerId: n.layerId,
            playableStart: n.playableStart,
          });
        }
      }
    }

    for (const m of activeByMidi.keys()) {
      upcomingByMidi.delete(m);
    }

    return {
      activeNotes: Array.from(activeByMidi.values()).sort((a, b) => a.midi - b.midi),
      upcomingNotes: Array.from(upcomingByMidi.values()).sort((a, b) => a.midi - b.midi),
    };
  }, [playableNotes, currentPlayableOffset]);

  const lockConfigKey = `${project.id}|${tuningId}|${capo}|${fretCount}|${voicingMode}|${positionMode}|${manualAnchorFret ?? 'auto'}|${effectiveLayerId}`;

  const activePlacement = useMemo(() => {
    const prev = lockedStateRef.current;
    const offsetDelta = currentPlayableOffset - prev.prevOffset;
    const isSameConfig = prev.configKey === lockConfigKey;
    const isContinuous =
      isSameConfig &&
      offsetDelta >= -0.02 &&
      (isPlaying || offsetDelta <= 0.75);

    const restGapExceeded =
      !isSameConfig ||
      offsetDelta < -0.02 ||
      offsetDelta > 2.5 ||
      (prev.lastSoundingOffset > -Infinity &&
        currentPlayableOffset - prev.lastSoundingOffset > 2.0);

    const context: GuitarErgonomicContext = {
      anchorFret:
        manualAnchorFret !== null
          ? Math.max(capo + 1, Math.min(fretCount, manualAnchorFret))
          : restGapExceeded
            ? capo + 1
            : prev.anchorFret,
      prevStringIndices: restGapExceeded ? [] : prev.prevStringIndices,
      prevMidis: restGapExceeded ? [] : prev.prevMidis,
    };

    return mapNotesToFretboardErgonomic(activeNotes, {
      strings: tuning.strings,
      capo,
      fretCount,
      voicingMode,
      positionMode,
      manualAnchorFret,
      context,
      lockedByNoteId: isContinuous ? prev.locks : undefined,
    });
  }, [
    activeNotes,
    capo,
    currentPlayableOffset,
    fretCount,
    isPlaying,
    lockConfigKey,
    manualAnchorFret,
    positionMode,
    tuning.strings,
    voicingMode,
  ]);

  useLayoutEffect(() => {
    const prev = lockedStateRef.current;
    const offsetDelta = currentPlayableOffset - prev.prevOffset;
    const isSameConfig = prev.configKey === lockConfigKey;
    const restGapExceeded =
      !isSameConfig ||
      offsetDelta < -0.02 ||
      offsetDelta > 2.5 ||
      (prev.lastSoundingOffset > -Infinity &&
        currentPlayableOffset - prev.lastSoundingOffset > 2.0);

    const nextLocks = new Map<string, LockedFretEntry>();
    for (const p of activePlacement.placed) {
      if (p.noteId) {
        nextLocks.set(p.noteId, {
          stringIdx: p.stringIdx,
          fret: p.fret,
          midi: p.midi,
        });
      }
    }

    const hasSounding = activePlacement.placed.length > 0;
    lockedStateRef.current = {
      configKey: lockConfigKey,
      prevOffset: currentPlayableOffset,
      lastSoundingOffset: hasSounding
        ? currentPlayableOffset
        : restGapExceeded
          ? -Infinity
          : prev.lastSoundingOffset,
      anchorFret: activePlacement.resolvedAnchorFret,
      prevStringIndices: hasSounding
        ? activePlacement.placed.map((p) => p.stringIdx)
        : restGapExceeded
          ? []
          : prev.prevStringIndices,
      prevMidis: hasSounding
        ? activePlacement.placed.map((p) => p.midi)
        : restGapExceeded
          ? []
          : prev.prevMidis,
      locks: nextLocks,
    };
  }, [activePlacement, lockConfigKey, currentPlayableOffset]);

  const upcomingPlacement = useMemo(
    () =>
      showUpcoming
        ? mapNotesToFretboardErgonomic(upcomingNotes, {
            strings: tuning.strings,
            capo,
            fretCount,
            voicingMode,
            positionMode,
            manualAnchorFret,
            context: {
              anchorFret: activePlacement.resolvedAnchorFret,
              prevStringIndices: activePlacement.placed.map((p) => p.stringIdx),
              prevMidis: activePlacement.placed.map((p) => p.midi),
            },
            contextOccupied: activePlacement.placed,
          })
        : {
            placed: [],
            outOfRangeMidis: [],
            resolvedAnchorFret: activePlacement.resolvedAnchorFret,
            minFretted: null,
            maxFretted: null,
            fretSpan: 0,
          },
    [
      activePlacement.placed,
      activePlacement.resolvedAnchorFret,
      capo,
      fretCount,
      manualAnchorFret,
      positionMode,
      showUpcoming,
      tuning.strings,
      upcomingNotes,
      voicingMode,
    ],
  );

  const chordName = useMemo(() => {
    const manualMidis = manualActivePlucks.map((p) => p.midi);
    const combined =
      manualMidis.length > 0 ? manualMidis : activeNotes.map((n) => n.midi);
    return detectChordLabel(combined);
  }, [activeNotes, manualActivePlucks]);

  const fretGeometry = useMemo(
    () => buildFretGeometry(stageSize.width, stageSize.height, tuning.strings.length, fretCount),
    [stageSize.width, stageSize.height, tuning.strings.length, fretCount],
  );

  // Draw Fretboard Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = stageSize.width;
    const height = stageSize.height;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Studio background
    ctx.fillStyle = '#090C12';
    ctx.fillRect(0, 0, width, height);

    const { nutX, openWidth, fretLinesX, neckTop, neckBottom, stringYs } = fretGeometry;
    const neckHeight = neckBottom - neckTop;
    const neckEndX = fretLinesX[fretLinesX.length - 1];

    // Open-string headstock apron
    const headGrad = ctx.createLinearGradient(nutX - openWidth, neckTop, nutX, neckTop);
    headGrad.addColorStop(0, '#0D1119');
    headGrad.addColorStop(1, '#141925');
    ctx.fillStyle = headGrad;
    ctx.fillRect(nutX - openWidth, neckTop, openWidth, neckHeight);

    // Rosewood fingerboard body
    const boardGrad = ctx.createLinearGradient(0, neckTop, 0, neckBottom);
    boardGrad.addColorStop(0, '#1E1715');
    boardGrad.addColorStop(0.5, '#251C19');
    boardGrad.addColorStop(1, '#171110');
    ctx.fillStyle = boardGrad;
    ctx.fillRect(nutX, neckTop, neckEndX - nutX, neckHeight);

    // Subtle neck binding
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(nutX, neckTop, neckEndX - nutX, neckHeight);

    // Dim frets below capo
    if (capo > 0) {
      const capoEndX = fretLinesX[Math.min(capo, fretCount)];
      ctx.fillStyle = 'rgba(7, 10, 15, 0.52)';
      ctx.fillRect(nutX - openWidth, neckTop, capoEndX - (nutX - openWidth), neckHeight);
    }

    // Active ergonomic hand-position zone highlight
    if (voicingMode === 'smart' && positionMode === 'ergonomic') {
      const boxStart = Math.max(
        capo + 1,
        Math.min(fretCount, activePlacement.resolvedAnchorFret),
      );
      const boxEnd = Math.min(
        fretCount,
        boxStart + getHandBoxWidth(boxStart - capo),
      );
      if (boxStart <= fretCount && boxEnd >= boxStart) {
        const zoneLeft = fretLinesX[boxStart - 1];
        const zoneRight = fretLinesX[boxEnd];
        ctx.fillStyle =
          manualAnchorFret !== null
            ? 'rgba(245, 158, 11, 0.065)'
            : 'rgba(56, 189, 248, 0.05)';
        ctx.fillRect(zoneLeft, neckTop, zoneRight - zoneLeft, neckHeight);
        ctx.fillStyle =
          manualAnchorFret !== null
            ? 'rgba(251, 191, 36, 0.48)'
            : 'rgba(56, 189, 248, 0.42)';
        ctx.fillRect(zoneLeft, neckTop, zoneRight - zoneLeft, 2);
        ctx.fillRect(zoneLeft, neckBottom - 2, zoneRight - zoneLeft, 2);
      }
    }

    // Pearl Inlay Dots
    const midY = (neckTop + neckBottom) / 2;
    for (let f = 1; f <= fretCount; f++) {
      const cx = (fretLinesX[f - 1] + fretLinesX[f]) / 2;
      const fretW = fretLinesX[f] - fretLinesX[f - 1];
      const dotR = Math.max(3.5, Math.min(6.5, fretW * 0.16));

      if (SINGLE_INLAY_FRETS.has(f)) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.24)';
        ctx.beginPath();
        ctx.arc(cx, midY, dotR, 0, Math.PI * 2);
        ctx.fill();
      } else if (DOUBLE_INLAY_FRETS.has(f)) {
        const yOff = neckHeight * 0.24;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.28)';
        ctx.beginPath();
        ctx.arc(cx, midY - yOff, dotR, 0, Math.PI * 2);
        ctx.arc(cx, midY + yOff, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Fret wires & fret numbers
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';

    const labelOffset = Math.min(13, Math.max(9, Math.round(neckTop * 0.45)));
    for (let f = 1; f <= fretCount; f++) {
      const x = fretLinesX[f];
      const cx = (fretLinesX[f - 1] + x) / 2;

      // Fret wire metallic gradient
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(x - 1, neckTop, 2, neckHeight);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(x - 1, neckTop, 0.8, neckHeight);

      const isMarker = SINGLE_INLAY_FRETS.has(f) || DOUBLE_INLAY_FRETS.has(f);
      ctx.fillStyle = isMarker ? '#FBBF24' : '#64748B';
      ctx.fillText(String(f), cx, neckTop - labelOffset);
      ctx.fillText(String(f), cx, neckBottom + labelOffset);
    }

    // Open label
    ctx.fillStyle = capo === 0 ? '#CBD5E1' : '#64748B';
    ctx.fillText('OPEN', nutX - openWidth / 2, neckTop - labelOffset);

    // Bone Nut
    ctx.fillStyle = '#E7DEC8';
    ctx.fillRect(nutX - 3.5, neckTop - 2, 7, neckHeight + 4);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(nutX - 3.5, neckTop - 2, 7, neckHeight + 4);

    // Metallic Capo Bar
    if (capo > 0 && capo <= fretCount) {
      const cx = (fretLinesX[capo - 1] + fretLinesX[capo]) / 2;
      const barX = Math.max(nutX + 6, fretLinesX[capo] - Math.min(14, (fretLinesX[capo] - cx) * 0.55));
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.roundRect(barX - 4, neckTop - 6, 8, neckHeight + 12, 3);
      ctx.fill();
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Identify active strings for subtle vibration glow
    const activeStringColors = new Map<number, string>();
    for (const p of activePlacement.placed) {
      activeStringColors.set(p.stringIdx, p.color);
    }
    for (const mp of manualActivePlucks) {
      activeStringColors.set(mp.stringIdx, '#FBBF24');
    }

    // Draw Strings & Tuning Labels (pitch-derived gauge & winding for custom/reversed tunings)
    const stringCount = tuning.strings.length;
    const minStringPitch = Math.min(...tuning.strings);
    const maxStringPitch = Math.max(...tuning.strings);
    const pitchRange = Math.max(1, maxStringPitch - minStringPitch);
    for (let s = 0; s < stringCount; s++) {
      const y = stringYs[s];
      const openMidi = tuning.strings[s] + capo;
      const openName = midiToNoteName(openMidi);

      // Left tuning label
      ctx.fillStyle = activeStringColors.has(s) ? '#FBBF24' : '#94A3B8';
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(openName, nutX - openWidth - 8, y);

      const normalizedBass = (maxStringPitch - tuning.strings[s]) / pitchRange;
      const thickness = 1.1 + normalizedBass * 2.1;
      const glowColor = activeStringColors.get(s);

      if (glowColor) {
        ctx.save();
        ctx.strokeStyle = `${glowColor}88`;
        ctx.lineWidth = thickness + 4;
        ctx.beginPath();
        ctx.moveTo(nutX - openWidth + 4, y);
        ctx.lineTo(neckEndX, y);
        ctx.stroke();
        ctx.restore();
      }

      // String shadow
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = thickness;
      ctx.beginPath();
      ctx.moveTo(nutX - openWidth + 4, y + 1.2);
      ctx.lineTo(neckEndX, y + 1.2);
      ctx.stroke();

      // Main string wire (plain treble vs wound bronze bass)
      ctx.strokeStyle = glowColor
        ? '#F8FAFC'
        : normalizedBass >= 0.5
          ? '#D6B88A'
          : '#CBD5E1';
      ctx.lineWidth = thickness;
      ctx.beginPath();
      ctx.moveTo(nutX - openWidth + 4, y);
      ctx.lineTo(neckEndX, y);
      ctx.stroke();
    }

    const getMarkerCenterX = (fret: number) => {
      if (fret === 0) return nutX - openWidth / 2;
      return (fretLinesX[fret - 1] + fretLinesX[fret]) / 2;
    };

    const getMarkerRadius = (fret: number) => {
      if (fret === 0) return Math.min(13, Math.max(9, openWidth * 0.28));
      const fretW = fretLinesX[fret] - fretLinesX[fret - 1];
      const stringGap =
        stringYs.length > 1 ? Math.abs(stringYs[1] - stringYs[0]) : 36;
      return Math.max(8, Math.min(15, fretW * 0.36, stringGap * 0.42));
    };

    // Draw Upcoming Ghost Rings
    for (const p of upcomingPlacement.placed) {
      const cx = getMarkerCenterX(p.fret);
      const cy = stringYs[p.stringIdx];
      const r = getMarkerRadius(p.fret);

      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = `${p.color}AA`;
      ctx.fillStyle = `${p.color}1F`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Draw Active Playback Fret Markers
    const activeKeys = new Set<string>();
    for (const p of activePlacement.placed) {
      activeKeys.add(`${p.stringIdx}:${p.fret}`);
      const cx = getMarkerCenterX(p.fret);
      const cy = stringYs[p.stringIdx];
      const r = getMarkerRadius(p.fret);

      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      if (showNoteLabels) {
        ctx.fillStyle = '#090C12';
        ctx.font = `700 ${r < 11 ? 8 : 10}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(midiToNoteName(p.midi), cx, cy + 0.5);
      }
    }

    // Draw Manually Plucked Markers
    for (const mp of manualActivePlucks) {
      if (activeKeys.has(`${mp.stringIdx}:${mp.fret}`)) continue;
      const cx = getMarkerCenterX(mp.fret);
      const cy = stringYs[mp.stringIdx];
      const r = getMarkerRadius(mp.fret);

      ctx.save();
      ctx.shadowColor = '#F59E0B';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#FFFBEB';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      if (showNoteLabels) {
        ctx.fillStyle = '#090C12';
        ctx.font = `700 ${r < 11 ? 8 : 10}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(midiToNoteName(mp.midi), cx, cy + 0.5);
      }
    }
  }, [
    stageSize,
    fretGeometry,
    tuning,
    capo,
    fretCount,
    voicingMode,
    positionMode,
    manualAnchorFret,
    activePlacement.placed,
    activePlacement.resolvedAnchorFret,
    upcomingPlacement.placed,
    manualActivePlucks,
    showNoteLabels,
  ]);

  const hitTestFretboard = useCallback(
    (clientX: number, clientY: number): { stringIdx: number; fret: number; midi: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      const { nutX, openWidth, fretLinesX, neckTop, neckBottom, stringYs } = fretGeometry;
      if (y < neckTop - 16 || y > neckBottom + 16) return null;
      if (x < nutX - openWidth || x > fretLinesX[fretLinesX.length - 1] + 6) return null;

      // Nearest string
      let stringIdx = 0;
      let bestDist = Infinity;
      for (let s = 0; s < stringYs.length; s++) {
        const d = Math.abs(y - stringYs[s]);
        if (d < bestDist) {
          bestDist = d;
          stringIdx = s;
        }
      }

      // Fret lookup
      let fret = capo;
      if (x < nutX) {
        fret = capo;
      } else {
        for (let f = 1; f <= fretCount; f++) {
          if (x <= fretLinesX[f]) {
            fret = f < capo ? capo : f;
            break;
          }
          if (f === fretCount) fret = fretCount;
        }
      }

      const midi = tuning.strings[stringIdx] + fret;
      return { stringIdx, fret, midi };
    },
    [fretGeometry, capo, fretCount, tuning.strings],
  );

  const triggerCellPluck = useCallback(
    (hit: { stringIdx: number; fret: number; midi: number }) => {
      const key = `${hit.stringIdx}:${hit.fret}`;
      if (lastPluckedCellRef.current === key) return;
      lastPluckedCellRef.current = key;

      if (lastManualClearTimerRef.current !== null) {
        window.clearTimeout(lastManualClearTimerRef.current);
        lastManualClearTimerRef.current = null;
      }

      setManualActivePlucks((prev) => {
        const withoutSameString = prev.filter((p) => p.stringIdx !== hit.stringIdx);
        return [...withoutSameString, hit];
      });
      onAuditionNote(hit.midi, effectiveAuditionLayerId);
    },
    [effectiveAuditionLayerId, onAuditionNote],
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerDownRef.current = true;
    lastPluckedCellRef.current = null;
    const hit = hitTestFretboard(e.clientX, e.clientY);
    if (hit) triggerCellPluck(hit);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointerDownRef.current) return;
    const hit = hitTestFretboard(e.clientX, e.clientY);
    if (hit) triggerCellPluck(hit);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointerDownRef.current = false;
    lastPluckedCellRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (lastManualClearTimerRef.current !== null) {
      window.clearTimeout(lastManualClearTimerRef.current);
    }
    lastManualClearTimerRef.current = window.setTimeout(() => {
      setManualActivePlucks([]);
    }, 280);
  };

  const currentBar = Math.floor(activeSongBeat / project.beatsPerBar) + 1;
  const currentBeatInBar = Math.floor(activeSongBeat % project.beatsPerBar) + 1;
  const selectedLayer = layerMap.get(effectiveLayerId);

  return (
    <main className="flex-1 min-h-0 flex flex-col bg-[#090C12] select-none overflow-hidden">
      {/* Compact Guitar Controls Bar */}
      <div className="shrink-0 bg-[#131722] border-b border-white/[0.08] px-2.5 sm:px-4 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2.5 h-8">
            <span className="text-[11px] font-medium text-slate-400">Pos</span>
            <span className="text-xs font-mono-tabular font-semibold text-amber-300">
              B{currentBar}.{currentBeatInBar}
            </span>
          </div>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
            <span className="text-[11px] text-slate-400">Tuning</span>
            <select
              value={tuningId}
              onChange={(e) => setTuningId(e.target.value as TuningId)}
              aria-label="Guitar tuning preset"
              className="bg-transparent text-xs text-slate-100 focus:outline-none cursor-pointer"
            >
              {TUNING_PRESETS.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#131722]">
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
            <span className="text-[11px] text-slate-400">Capo</span>
            <select
              value={capo}
              onChange={(e) => setCapo(Number(e.target.value))}
              aria-label="Capo fret"
              className="bg-transparent text-xs font-mono-tabular text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value={0} className="bg-[#131722]">None</option>
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((f) => (
                <option key={f} value={f} className="bg-[#131722]">
                  Fret {f}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
            <span className="text-[11px] text-slate-400">Frets</span>
            <select
              value={fretCount}
              onChange={(e) => {
                userEditedFretsRef.current = true;
                setUserEditedFrets(true);
                setFretCount(Number(e.target.value));
              }}
              aria-label="Number of frets"
              className="bg-transparent text-xs font-mono-tabular text-slate-100 focus:outline-none cursor-pointer"
            >
              {[12, 15, 19, 24].map((fc) => (
                <option key={fc} value={fc} className="bg-[#131722]">
                  {fc}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
            <span className="text-[11px] text-slate-400">Voicing</span>
            <select
              value={voicingMode}
              onChange={(e) => setVoicingMode(e.target.value as VoicingMode)}
              aria-label="Fretboard voicing mode"
              className="bg-transparent text-xs text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="smart" className="bg-[#131722]">Smart Voicing</option>
              <option value="all" className="bg-[#131722]">All Positions</option>
            </select>
          </label>

          {voicingMode === 'smart' && (
            <>
              <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
                <span className="text-[11px] text-slate-400">Position</span>
                <select
                  value={positionMode}
                  onChange={(e) => setPositionMode(e.target.value as HandPositionMode)}
                  aria-label="Hand position mode"
                  className="bg-transparent text-xs text-slate-100 focus:outline-none cursor-pointer"
                >
                  <option value="ergonomic" className="bg-[#131722]">Auto / Ergonomic</option>
                  <option value="full" className="bg-[#131722]">Full Neck / Open</option>
                </select>
              </label>

              {positionMode === 'ergonomic' && (
                <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
                  <span className="text-[11px] text-slate-400">Anchor</span>
                  <select
                    value={manualAnchorFret === null ? '' : String(manualAnchorFret)}
                    onChange={(e) =>
                      setManualAnchorFret(e.target.value === '' ? null : Number(e.target.value))
                    }
                    aria-label="Hand anchor fret"
                    className="bg-transparent text-xs font-mono-tabular text-slate-100 focus:outline-none cursor-pointer"
                  >
                    <option value="" className="bg-[#131722]">
                      Auto (F{activePlacement.resolvedAnchorFret})
                    </option>
                    {Array.from(
                      { length: Math.max(1, Math.min(15, fretCount) - capo) },
                      (_, idx) => capo + 1 + idx,
                    ).map((f) => (
                      <option key={f} value={String(f)} className="bg-[#131722]">
                        Fret {f}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}

          <label className="flex items-center gap-1.5 bg-[#0B0E14] border border-white/[0.08] rounded-lg px-2 h-8 text-xs text-slate-200">
            <span className="text-[11px] text-slate-400">Layer</span>
            <select
              value={effectiveLayerId}
              onChange={(e) => setSelectedLayerId(e.target.value)}
              aria-label="Select single guitar layer"
              className="bg-transparent text-xs text-slate-100 focus:outline-none cursor-pointer max-w-[140px]"
            >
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
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showNoteLabels
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
            }`}
          >
            Labels
          </button>

          <button
            type="button"
            onClick={() => setShowUpcoming((v) => !v)}
            aria-pressed={showUpcoming}
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showUpcoming
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
            }`}
          >
            Preview Next
          </button>

          <div ref={sectionsMenuRef} className="relative">
            {(() => {
              const activeSec = playableSections.find((s) => s.isActive);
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
                      {playableSections.length}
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
                      <div className="px-3 py-2 border-b border-white/[0.08] bg-[#0E121B] flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-200">
                          Jump to Section
                        </span>
                        <span className="text-[10px] font-mono-tabular text-slate-400">
                          {playableSections.length} visible
                        </span>
                      </div>

                      <div className="max-h-[min(260px,50dvh)] overflow-y-auto studio-scroll p-1.5 space-y-1">
                        {playableSections.length === 0 ? (
                          <div className="px-2.5 py-3 text-xs text-slate-400 text-center">
                            No visible sections
                          </div>
                        ) : (
                          playableSections.map((sec) => (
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

        {/* Layer Mute Dropdown + Playable Timeline Scrubber */}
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

      {/* Live Chord & Fretboard Status Strip */}
      <div className="shrink-0 bg-[#0E121B] border-b border-white/[0.07] px-2.5 sm:px-4 py-1.5 sm:py-2 flex flex-col items-start gap-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Chord / Sounding
            </span>
            <span className="px-2 py-0.5 rounded bg-[#131722] border border-white/[0.1] font-mono-tabular font-semibold text-amber-300">
              {chordName}
            </span>
          </div>

          {activePlacement.outOfRangeMidis.length > 0 && (
            <span className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-2 py-0.5">
              Out of neck range: {activePlacement.outOfRangeMidis.map((m) => midiToNoteName(m)).join(', ')}
            </span>
          )}
        </div>

        {voicingMode === 'smart' && (
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Hand Pos
            </span>
            <span className="px-2 py-0.5 rounded bg-[#131722] border border-white/[0.1] font-mono-tabular text-sky-300">
              {positionMode === 'full'
                ? 'Full Neck / Open'
                : `Anchor F${activePlacement.resolvedAnchorFret} (${activePlacement.resolvedAnchorFret}–${Math.min(
                    fretCount,
                    activePlacement.resolvedAnchorFret +
                      getHandBoxWidth(activePlacement.resolvedAnchorFret - capo),
                  )})${manualAnchorFret !== null ? ' · Pinned' : ''}${
                    activePlacement.fretSpan > 0 ? ` · Span ${activePlacement.fretSpan}` : ''
                  }`}
            </span>
          </div>
        )}
      </div>

      {/* Interactive Fretboard Stage */}
      <div ref={stageRef} className="flex-1 min-h-0 relative overflow-hidden">
        <canvas
          ref={canvasRef}
          style={{ width: stageSize.width, height: stageSize.height }}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className="block touch-none cursor-pointer"
        />

        {playableNotes.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-4">
            <div className="bg-[#131722]/90 border border-white/[0.1] rounded-xl px-4 py-2 text-xs text-slate-300 text-center">
              {totalPlayableBeats <= 0
                ? 'All sections are skipped — unskip a section to view notes on the fretboard.'
                : selectedLayer?.hidden
                  ? `Layer "${selectedLayer.name}" is hidden — unhide it or select another layer.`
                  : selectedLayer?.muted
                    ? `Layer "${selectedLayer.name}" is muted — unmute it in Mute Layers to view notes.`
                    : `No notes in "${selectedLayer?.name ?? 'this layer'}" yet. Add notes in Timeline or strum the strings.`}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Fretboard Hint Strip */}
      <div className="shrink-0 bg-[#0E121B] border-t border-white/[0.07] px-2.5 sm:px-4 py-1.5 flex items-center justify-center sm:justify-start text-[11px] text-slate-400">
        <span>
          Click or drag strings to strum ·{' '}
          <strong className="text-slate-200 font-medium">
            {selectedLayer?.name ?? 'Layer'}
          </strong>
        </span>
      </div>
    </main>
  );
};
