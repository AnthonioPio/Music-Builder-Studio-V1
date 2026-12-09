import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from './audio/AudioEngine';
import { sampleEngine } from './audio/samples/sampleEngine';
import { ClearConfirmModal } from './components/ClearConfirmModal';
import { InstrumentView } from './components/InstrumentView';
import { JsonModal } from './components/JsonModal';
import { LayersSectionsView } from './components/LayersSectionsView';
import { MixerView } from './components/MixerView';
import { MusicSheetView } from './components/MusicSheetView';
import { ProjectManagerModal } from './components/ProjectManagerModal';
import { TimelineView } from './components/TimelineView';
import { TopToolbar } from './components/TopToolbar';
import { WavExportModal } from './components/WavExportModal';
import {
  LAYER_COLORS,
  SECTION_COLORS,
  createDefaultLayer,
  createInitialProject,
} from './constants/audioCatalog';
import type {
  ExportableSongJson,
  InstrumentSubView,
  IsolationRange,
  Layer,
  MixerSubView,
  NoteItem,
  ProjectData,
  Section,
  ToneGraph,
  ViewMode,
} from './types/music';
import {
  getActiveProjectId,
  loadSavedProjects,
  makeId,
  normalizeProject,
  saveAllProjects,
} from './utils/projectStorage';
import { appendLayerToToneGraph, syncToneGraphWithLayers } from './utils/toneGraph';
import { getProjectViewMemory, setProjectViewMemory } from './utils/viewMemory';

export default function App() {
  const [projects, setProjects] = useState<ProjectData[]>(() => loadSavedProjects());
  const [activeProjectId, setActiveProjectId] = useState<string>(() =>
    getActiveProjectId(loadSavedProjects()),
  );

  const project = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? createInitialProject(),
    [projects, activeProjectId],
  );

  const [viewMode, setViewMode] = useState<ViewMode>('timeline');
  const [instrumentSubViewByProject, setInstrumentSubViewByProject] = useState<
    Record<string, InstrumentSubView>
  >({});
  const [mixerSubViewByProject, setMixerSubViewByProject] = useState<
    Record<string, MixerSubView>
  >({});
  const [activeLayerId, setActiveLayerId] = useState<string>(() => project.layers[0]?.id ?? 'layer_main');
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(() => new Set());

  // Transport state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [rulerBeat, setRulerBeat] = useState(0);
  const [playheadBeat, setPlayheadBeat] = useState(0);
  const [returnScrollNonce, setReturnScrollNonce] = useState(0);
  const prePlayRulerBeatRef = useRef(0);
  const [timelineFollowByProject, setTimelineFollowByProject] = useState<Record<string, boolean>>({});
  const [sheetFollowByProject, setSheetFollowByProject] = useState<Record<string, boolean>>({});

  // Modals state
  const [jsonOpen, setJsonOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  // Audio export state (WAV / MP3)
  const [exportFormat, setExportFormat] = useState<'wav' | 'mp3'>('wav');
  const [wavModalOpen, setWavModalOpen] = useState(false);
  const [wavStatus, setWavStatus] = useState<'idle' | 'rendering' | 'done' | 'error'>('idle');
  const [wavProgress, setWavProgress] = useState(0);
  const [wavUrl, setWavUrl] = useState<string | null>(null);
  const [wavError, setWavError] = useState<string | null>(null);

  // Per-project Undo/Redo history stacks (survives view switches)
  const MAX_HISTORY = 60;
  const projectRef = useRef(project);
  projectRef.current = project;

  const [timelineHistoryMap, setTimelineHistoryMap] = useState<
    Record<
      string,
      {
        past: NoteItem[][];
        future: NoteItem[][];
        lastCoalesceKey?: string;
        lastCoalesceAt?: number;
      }
    >
  >({});

  const [mixerHistoryMap, setMixerHistoryMap] = useState<
    Record<
      string,
      {
        past: ToneGraph[];
        future: ToneGraph[];
        lastCoalesceKey?: string;
        lastCoalesceAt?: number;
      }
    >
  >({});

  // Ensure activeLayerId always exists in current project
  useEffect(() => {
    if (!project.layers.some((l) => l.id === activeLayerId)) {
      const firstId = project.layers[0]?.id ?? 'layer_main';
      setActiveLayerId(firstId);
    }
  }, [project.layers, activeLayerId]);

  // Persist projects and live-sync audio engine
  useEffect(() => {
    saveAllProjects(projects, activeProjectId);
    audioEngine.updateLiveProject(project, loopEnabled);
  }, [projects, activeProjectId, project, loopEnabled]);

  // Preload & cache active project SoundFont samples on device
  const layerInstrumentsKey = useMemo(
    () => project.layers.map((l) => l.instrumentId).join(','),
    [project.layers],
  );

  useEffect(() => {
    void audioEngine.preloadProjectSamples(projectRef.current);
    const unsub = sampleEngine.subscribeMode(() => {
      void audioEngine.preloadProjectSamples(projectRef.current);
    });
    return unsub;
  }, [project.id, layerInstrumentsKey]);

  const updateProject = useCallback(
    (updater: (prev: ProjectData) => ProjectData) => {
      setProjects((prevList) =>
        prevList.map((p) =>
          p.id === project.id ? { ...updater(p), updatedAt: Date.now() } : p,
        ),
      );
    },
    [project.id],
  );

  // Transport Handlers
  const startPlaybackFromBeat = useCallback(
    (startBeat: number, preservePrePlayReturn: boolean) => {
      if (!preservePrePlayReturn) {
        prePlayRulerBeatRef.current = startBeat;
      }
      setIsPaused(false);
      setPlayheadBeat(startBeat);
      setIsPlaying(true);

      void audioEngine.startPlayback(
        project,
        startBeat,
        loopEnabled,
        (beat) => {
          setPlayheadBeat(beat);
        },
        (endedReturnBeat) => {
          setIsPlaying(false);
          setIsPaused(false);
          const returnTarget = project.isolation.enabled
            ? endedReturnBeat
            : prePlayRulerBeatRef.current;
          setRulerBeat(returnTarget);
          setPlayheadBeat(returnTarget);
        },
      );
    },
    [loopEnabled, project],
  );

  const handleTogglePlayStop = useCallback(() => {
    if (wavStatus === 'rendering') return;

    if (isPlaying) {
      audioEngine.stopPlayback();
      setIsPlaying(false);
      setIsPaused(false);
      const returnBeat = project.isolation.enabled
        ? Math.min(project.isolation.pointABeat, project.isolation.pointBBeat)
        : prePlayRulerBeatRef.current;
      setRulerBeat(returnBeat);
      setPlayheadBeat(returnBeat);
      return;
    }

    if (isPaused) {
      const isoStart = Math.min(project.isolation.pointABeat, project.isolation.pointBBeat);
      const isoEnd = Math.max(project.isolation.pointABeat, project.isolation.pointBBeat);
      const canResumeHere =
        !project.isolation.enabled ||
        (rulerBeat >= isoStart - 0.001 && rulerBeat < isoEnd - 0.001);
      startPlaybackFromBeat(canResumeHere ? rulerBeat : isoStart, true);
      return;
    }

    const startBeat = project.isolation.enabled
      ? Math.min(project.isolation.pointABeat, project.isolation.pointBBeat)
      : rulerBeat;
    startPlaybackFromBeat(startBeat, false);
  }, [isPaused, isPlaying, project.isolation, rulerBeat, startPlaybackFromBeat, wavStatus]);

  const handleTogglePause = useCallback(() => {
    if (wavStatus === 'rendering') return;

    if (isPlaying) {
      audioEngine.stopPlayback();
      setIsPlaying(false);
      setIsPaused(true);
      setRulerBeat(playheadBeat);
      return;
    }

    if (isPaused) {
      const isoStart = Math.min(project.isolation.pointABeat, project.isolation.pointBBeat);
      const isoEnd = Math.max(project.isolation.pointABeat, project.isolation.pointBBeat);
      const canResumeHere =
        !project.isolation.enabled ||
        (rulerBeat >= isoStart - 0.001 && rulerBeat < isoEnd - 0.001);
      startPlaybackFromBeat(canResumeHere ? rulerBeat : isoStart, true);
    }
  }, [isPaused, isPlaying, playheadBeat, project.isolation, rulerBeat, startPlaybackFromBeat, wavStatus]);

  const handleReturn = useCallback(() => {
    const targetBeat = project.isolation.enabled
      ? Math.min(project.isolation.pointABeat, project.isolation.pointBBeat)
      : 0;
    prePlayRulerBeatRef.current = targetBeat;
    setIsPaused(false);
    setRulerBeat(targetBeat);
    setPlayheadBeat(targetBeat);
    setReturnScrollNonce((n) => n + 1);
    if (isPlaying) {
      audioEngine.jumpPlaybackToBeat(targetBeat);
    }
  }, [isPlaying, project.isolation]);

  const handleToggleLoop = useCallback(() => {
    setLoopEnabled((prev) => {
      const next = !prev;
      audioEngine.updateLiveProject(project, next);
      return next;
    });
  }, [project]);

  const handleSetRulerBeat = useCallback(
    (beat: number) => {
      const clamped = Math.max(0, Math.min(project.bars * project.beatsPerBar, beat));
      setRulerBeat(clamped);
      if (!isPlaying) {
        setIsPaused(false);
        setPlayheadBeat(clamped);
        prePlayRulerBeatRef.current = clamped;
      } else {
        prePlayRulerBeatRef.current = clamped;
        audioEngine.jumpPlaybackToBeat(clamped);
      }
    },
    [isPlaying, project.bars, project.beatsPerBar],
  );

  const handleAuditionNote = useCallback(
    (midi: number, layerId?: string) => {
      const layer =
        project.layers.find((l) => l.id === (layerId ?? activeLayerId)) ?? project.layers[0];
      if (!layer) return;
      const effectiveMaster = project.masterMuted ? 0 : project.masterVolume;
      void audioEngine.auditionNote(midi, layer, effectiveMaster, 0.45, project);
    },
    [activeLayerId, project],
  );

  // Notes, Layers, Sections, Fades updaters + Undo/Redo
  const handleRecordTimelineHistory = useCallback(
    (snapshotNotes: NoteItem[], coalesceKey?: string) => {
      const pid = projectRef.current.id;
      const now = Date.now();
      setTimelineHistoryMap((prevMap) => {
        const entry = prevMap[pid] ?? { past: [], future: [] };
        if (
          coalesceKey &&
          entry.lastCoalesceKey === coalesceKey &&
          entry.lastCoalesceAt !== undefined &&
          now - entry.lastCoalesceAt < 450 &&
          entry.past.length > 0
        ) {
          return {
            ...prevMap,
            [pid]: {
              ...entry,
              future: [],
              lastCoalesceAt: now,
            },
          };
        }
        return {
          ...prevMap,
          [pid]: {
            past: [...entry.past.slice(-(MAX_HISTORY - 1)), snapshotNotes],
            future: [],
            lastCoalesceKey: coalesceKey,
            lastCoalesceAt: now,
          },
        };
      });
    },
    [],
  );

  const handleChangeNotes = useCallback(
    (
      updater: (prev: NoteItem[]) => NoteItem[],
      options?: { recordHistory?: boolean; coalesceKey?: string },
    ) => {
      const recordHistory = options?.recordHistory ?? true;
      if (recordHistory) {
        const currentNotes = projectRef.current.notes;
        const nextNotes = updater(currentNotes);
        if (nextNotes === currentNotes) return;
        handleRecordTimelineHistory(currentNotes, options?.coalesceKey);
        updateProject((p) => ({ ...p, notes: nextNotes }));
        return;
      }
      updateProject((p) => ({ ...p, notes: updater(p.notes) }));
    },
    [handleRecordTimelineHistory, updateProject],
  );

  const handleUndoTimeline = useCallback(() => {
    const curr = projectRef.current;
    const entry = timelineHistoryMap[curr.id];
    if (!entry || entry.past.length === 0) return;
    const prevSnapshot = entry.past[entry.past.length - 1];
    setTimelineHistoryMap((prevMap) => {
      const currEntry = prevMap[curr.id];
      if (!currEntry || currEntry.past.length === 0) return prevMap;
      return {
        ...prevMap,
        [curr.id]: {
          past: currEntry.past.slice(0, -1),
          future: [curr.notes, ...currEntry.future].slice(0, MAX_HISTORY),
        },
      };
    });
    updateProject((p) => ({ ...p, notes: prevSnapshot }));
  }, [timelineHistoryMap, updateProject]);

  const handleRedoTimeline = useCallback(() => {
    const curr = projectRef.current;
    const entry = timelineHistoryMap[curr.id];
    if (!entry || entry.future.length === 0) return;
    const nextSnapshot = entry.future[0];
    setTimelineHistoryMap((prevMap) => {
      const currEntry = prevMap[curr.id];
      if (!currEntry || currEntry.future.length === 0) return prevMap;
      return {
        ...prevMap,
        [curr.id]: {
          past: [...currEntry.past.slice(-(MAX_HISTORY - 1)), curr.notes],
          future: currEntry.future.slice(1),
        },
      };
    });
    updateProject((p) => ({ ...p, notes: nextSnapshot }));
  }, [timelineHistoryMap, updateProject]);

  const handleRecordMixerHistory = useCallback(
    (snapshotGraph: ToneGraph, coalesceKey?: string) => {
      const pid = projectRef.current.id;
      const now = Date.now();
      setMixerHistoryMap((prevMap) => {
        const entry = prevMap[pid] ?? { past: [], future: [] };
        if (
          coalesceKey &&
          entry.lastCoalesceKey === coalesceKey &&
          entry.lastCoalesceAt !== undefined &&
          now - entry.lastCoalesceAt < 450 &&
          entry.past.length > 0
        ) {
          return {
            ...prevMap,
            [pid]: {
              ...entry,
              future: [],
              lastCoalesceAt: now,
            },
          };
        }
        return {
          ...prevMap,
          [pid]: {
            past: [...entry.past.slice(-(MAX_HISTORY - 1)), snapshotGraph],
            future: [],
            lastCoalesceKey: coalesceKey,
            lastCoalesceAt: now,
          },
        };
      });
    },
    [],
  );

  const handleChangeToneGraph = useCallback(
    (
      updater: (prev: ToneGraph) => ToneGraph,
      options?: { recordHistory?: boolean; coalesceKey?: string },
    ) => {
      const recordHistory = options?.recordHistory ?? true;
      if (recordHistory) {
        const currProj = projectRef.current;
        const currentGraph = syncToneGraphWithLayers(currProj.toneGraph, currProj.layers);
        const nextGraph = updater(currentGraph);
        if (nextGraph === currentGraph) return;
        handleRecordMixerHistory(currentGraph, options?.coalesceKey);
        updateProject((p) => ({ ...p, toneGraph: nextGraph }));
        return;
      }
      updateProject((p) => {
        const current = syncToneGraphWithLayers(p.toneGraph, p.layers);
        return { ...p, toneGraph: updater(current) };
      });
    },
    [handleRecordMixerHistory, updateProject],
  );

  const handleUndoMixer = useCallback(() => {
    const curr = projectRef.current;
    const entry = mixerHistoryMap[curr.id];
    if (!entry || entry.past.length === 0) return;
    const prevGraph = entry.past[entry.past.length - 1];
    const currentGraph = syncToneGraphWithLayers(curr.toneGraph, curr.layers);
    setMixerHistoryMap((prevMap) => {
      const currEntry = prevMap[curr.id];
      if (!currEntry || currEntry.past.length === 0) return prevMap;
      return {
        ...prevMap,
        [curr.id]: {
          past: currEntry.past.slice(0, -1),
          future: [currentGraph, ...currEntry.future].slice(0, MAX_HISTORY),
        },
      };
    });
    updateProject((p) => ({
      ...p,
      toneGraph: syncToneGraphWithLayers(prevGraph, p.layers),
    }));
  }, [mixerHistoryMap, updateProject]);

  const handleRedoMixer = useCallback(() => {
    const curr = projectRef.current;
    const entry = mixerHistoryMap[curr.id];
    if (!entry || entry.future.length === 0) return;
    const nextGraph = entry.future[0];
    const currentGraph = syncToneGraphWithLayers(curr.toneGraph, curr.layers);
    setMixerHistoryMap((prevMap) => {
      const currEntry = prevMap[curr.id];
      if (!currEntry || currEntry.future.length === 0) return prevMap;
      return {
        ...prevMap,
        [curr.id]: {
          past: [...currEntry.past.slice(-(MAX_HISTORY - 1)), currentGraph],
          future: currEntry.future.slice(1),
        },
      };
    });
    updateProject((p) => ({
      ...p,
      toneGraph: syncToneGraphWithLayers(nextGraph, p.layers),
    }));
  }, [mixerHistoryMap, updateProject]);

  const handleAddLayer = useCallback(() => {
    const idx = project.layers.length;
    const newLayer = createDefaultLayer({
      id: makeId('layer'),
      name: `Layer ${idx + 1}`,
      color: LAYER_COLORS[idx % LAYER_COLORS.length],
    });
    updateProject((p) => {
      const nextLayers = [...p.layers, newLayer];
      return {
        ...p,
        layers: nextLayers,
        toneGraph: appendLayerToToneGraph(p.toneGraph, newLayer, idx, nextLayers),
      };
    });
    setActiveLayerId(newLayer.id);
  }, [project.layers.length, updateProject]);

  const handleUpdateLayer = useCallback(
    (id: string, patch: Partial<Layer>) => {
      updateProject((p) => {
        const nextLayers = p.layers.map((l) => (l.id === id ? { ...l, ...patch } : l));
        return {
          ...p,
          layers: nextLayers,
          toneGraph: p.toneGraph
            ? syncToneGraphWithLayers(p.toneGraph, nextLayers)
            : p.toneGraph,
        };
      });
    },
    [updateProject],
  );

  const handleCopyLayer = useCallback(
    (id: string) => {
      const src = project.layers.find((l) => l.id === id);
      if (!src) return;
      const newLayerId = makeId('layer');
      const idx = project.layers.length;
      const clonedLayer: Layer = {
        ...src,
        id: newLayerId,
        name: `${src.name} Copy`,
        color: LAYER_COLORS[idx % LAYER_COLORS.length],
        locked: false,
        effectParams: JSON.parse(JSON.stringify(src.effectParams)),
        volumeEnvelope: src.volumeEnvelope
          ? src.volumeEnvelope.map((pt) => ({ ...pt, id: makeId('vp') }))
          : undefined,
      };
      const clonedNotes: NoteItem[] = project.notes
        .filter((n) => n.layerId === id)
        .map((n) => ({
          ...n,
          id: makeId('n'),
          layerId: newLayerId,
        }));

      updateProject((p) => {
        const nextLayers = [...p.layers, clonedLayer];
        return {
          ...p,
          layers: nextLayers,
          notes: [...p.notes, ...clonedNotes],
          toneGraph: appendLayerToToneGraph(p.toneGraph, clonedLayer, idx, nextLayers),
        };
      });
      setActiveLayerId(newLayerId);
    },
    [project.layers, project.notes, updateProject],
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      if (project.layers.length <= 1) return;
      const target = project.layers.find((l) => l.id === id);
      if (target?.locked) return;
      const remaining = project.layers.filter((l) => l.id !== id);
      const fallbackId = remaining[0].id;
      updateProject((p) => ({
        ...p,
        layers: remaining,
        notes: p.notes.filter((n) => n.layerId !== id),
        toneGraph: syncToneGraphWithLayers(p.toneGraph, remaining),
      }));
      if (activeLayerId === id) {
        setActiveLayerId(fallbackId);
      }
    },
    [activeLayerId, project.layers, updateProject],
  );

  const handleMoveLayer = useCallback(
    (id: string, direction: 'up' | 'down') => {
      updateProject((p) => {
        const idx = p.layers.findIndex((l) => l.id === id);
        if (idx === -1) return p;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= p.layers.length) return p;
        const nextLayers = [...p.layers];
        const [moved] = nextLayers.splice(idx, 1);
        nextLayers.splice(targetIdx, 0, moved);
        return {
          ...p,
          layers: nextLayers,
          toneGraph: p.toneGraph
            ? syncToneGraphWithLayers(p.toneGraph, nextLayers)
            : p.toneGraph,
        };
      });
    },
    [updateProject],
  );

  const handleAddSection = useCallback(
    (barFrom?: number, barTo?: number) => {
      const currentBar = Math.max(1, Math.floor(rulerBeat / project.beatsPerBar) + 1);
      const from = barFrom ?? currentBar;
      const to = barTo ?? Math.min(Math.max(1, Math.ceil(project.bars)), from + 3);
      const idx = project.sections.length;
      const newSec: Section = {
        id: makeId('sec'),
        name: `Section ${idx + 1}`,
        barFrom: from,
        barTo: to,
        color: SECTION_COLORS[idx % SECTION_COLORS.length],
        enabled: true,
        skip: false,
        hidden: false,
        volume: 1,
        locked: false,
      };
      updateProject((p) => ({ ...p, sections: [...p.sections, newSec] }));
    },
    [project.bars, project.beatsPerBar, project.sections.length, rulerBeat, updateProject],
  );

  const handleUpdateSection = useCallback(
    (id: string, patch: Partial<Section>) => {
      updateProject((p) => ({
        ...p,
        sections: p.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
    },
    [updateProject],
  );

  const handleMoveSection = useCallback(
    (id: string, direction: 'up' | 'down') => {
      updateProject((p) => {
        const idx = p.sections.findIndex((s) => s.id === id);
        if (idx === -1) return p;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= p.sections.length) return p;
        const nextSections = [...p.sections];
        const [moved] = nextSections.splice(idx, 1);
        nextSections.splice(targetIdx, 0, moved);
        return { ...p, sections: nextSections };
      });
    },
    [updateProject],
  );

  const handleCopySection = useCallback(
    (id: string, targetBar: number) => {
      const sec = project.sections.find((s) => s.id === id);
      if (!sec) return;
      const startBeat = (sec.barFrom - 1) * project.beatsPerBar;
      const endBeat = sec.barTo * project.beatsPerBar;
      const targetStartBeat = (targetBar - 1) * project.beatsPerBar;
      const shift = targetStartBeat - startBeat;

      const sourceNotes = project.notes.filter(
        (n) => n.startBeat >= startBeat - 0.0001 && n.startBeat < endBeat,
      );
      const copiedNotes: NoteItem[] = sourceNotes.map((n) => ({
        ...n,
        id: makeId('n'),
        startBeat: Math.max(0, n.startBeat + shift),
      }));

      const spanBars = sec.barTo - sec.barFrom;
      const copiedSec: Section = {
        id: makeId('sec'),
        name: `${sec.name} Copy`,
        barFrom: targetBar,
        barTo: targetBar + spanBars,
        color: SECTION_COLORS[project.sections.length % SECTION_COLORS.length],
        enabled: sec.enabled ?? true,
        skip: Boolean(sec.skip),
        hidden: Boolean(sec.hidden),
        volume: sec.volume ?? 1,
        volumeEnvelope: sec.volumeEnvelope
          ? sec.volumeEnvelope.map((pt) => ({ ...pt, id: makeId('svp') }))
          : undefined,
        locked: false,
      };

      const requiredBars = Math.max(project.bars, copiedSec.barTo);
      updateProject((p) => ({
        ...p,
        bars: requiredBars,
        notes: [...p.notes, ...copiedNotes],
        sections: [...p.sections, copiedSec],
      }));
    },
    [project.bars, project.beatsPerBar, project.notes, project.sections, updateProject],
  );

  const handleDeleteSection = useCallback(
    (id: string) => {
      const target = project.sections.find((s) => s.id === id);
      if (target?.locked) return;
      updateProject((p) => ({
        ...p,
        sections: p.sections.filter((s) => s.id !== id),
      }));
    },
    [project.sections, updateProject],
  );

  const handleUpdateIsolation = useCallback(
    (patch: Partial<IsolationRange>) => {
      updateProject((p) => ({
        ...p,
        isolation: { ...p.isolation, ...patch },
      }));
    },
    [updateProject],
  );

  const handleTimeScaleProject = useCallback(
    (
      rawFactor: number,
      options: {
        newBpm?: number;
        scaleStructure: boolean;
        snapStep?: number | null;
      },
    ) => {
      const factor = Math.max(0.05, Math.min(16, rawFactor));
      if (!Number.isFinite(factor)) return;

      if (isPlaying) {
        audioEngine.stopPlayback();
        setIsPlaying(false);
        setIsPaused(false);
      }

      const curr = projectRef.current;
      handleRecordTimelineHistory(curr.notes);

      const minNoteBeat = 0.0078125;
      const snap = options.snapStep && options.snapStep > 0 ? options.snapStep : null;
      const roundToStep = (val: number, minVal: number) => {
        const scaled = snap ? Math.round(val / snap) * snap : val;
        return Number(Math.max(minVal, scaled).toFixed(7));
      };

      const scaleProjectData = (p: ProjectData): ProjectData => {
        const scaledNotes: NoteItem[] = p.notes.map((n) => ({
          ...n,
          startBeat: roundToStep(n.startBeat * factor, 0),
          duration: roundToStep(n.duration * factor, minNoteBeat),
        }));

        const maxNoteEndBeat = scaledNotes.reduce(
          (max, n) => Math.max(max, n.startBeat + n.duration),
          0,
        );
        const notesRequiredBars = Math.max(1, Math.ceil(maxNoteEndBeat / p.beatsPerBar));

        let nextSections = p.sections;
        let nextIsolation = p.isolation;
        let nextBars = Math.max(p.bars, notesRequiredBars);

        if (options.scaleStructure) {
          nextSections = p.sections.map((sec) => {
            const barFrom = Math.max(1, Math.round((sec.barFrom - 1) * factor) + 1);
            const barTo = Math.max(barFrom, Math.round(sec.barTo * factor));
            return { ...sec, barFrom, barTo };
          });

          const pointA = roundToStep(p.isolation.pointABeat * factor, 0);
          const pointB = roundToStep(p.isolation.pointBBeat * factor, minNoteBeat);
          nextIsolation = {
            ...p.isolation,
            pointABeat: pointA,
            pointBBeat: Math.max(pointA + minNoteBeat, pointB),
          };

          const maxSectionBar = nextSections.reduce((m, s) => Math.max(m, s.barTo), 0);
          nextBars = Math.max(1, Math.round(p.bars * factor), notesRequiredBars, maxSectionBar);
        }

        const nextBpm =
          typeof options.newBpm === 'number' && Number.isFinite(options.newBpm)
            ? Math.max(20, Math.min(400, Math.round(options.newBpm)))
            : p.bpm;

        const scaledLayers = p.layers.map((layer) =>
          layer.volumeEnvelope && layer.volumeEnvelope.length > 0
            ? {
                ...layer,
                volumeEnvelope: layer.volumeEnvelope.map((pt) => ({
                  ...pt,
                  beat: roundToStep(pt.beat * factor, 0),
                })),
              }
            : layer,
        );

        const scaledSpeedEnvelope =
          options.scaleStructure && p.speedEnvelope && p.speedEnvelope.length > 0
            ? p.speedEnvelope.map((pt) => ({
                ...pt,
                beat: roundToStep(pt.beat * factor, 0),
              }))
            : p.speedEnvelope;

        return {
          ...p,
          bars: nextBars,
          bpm: nextBpm,
          layers: scaledLayers,
          notes: scaledNotes,
          sections: nextSections,
          isolation: nextIsolation,
          speedEnvelope: scaledSpeedEnvelope,
        };
      };

      const previewNext = scaleProjectData(curr);
      updateProject(scaleProjectData);

      const maxBeat = previewNext.bars * curr.beatsPerBar;
      const targetRuler = options.scaleStructure
        ? roundToStep(rulerBeat * factor, 0)
        : rulerBeat;
      const clampedRuler = Math.max(0, Math.min(maxBeat, targetRuler));
      setRulerBeat(clampedRuler);
      setPlayheadBeat(clampedRuler);
      prePlayRulerBeatRef.current = clampedRuler;
    },
    [handleRecordTimelineHistory, isPlaying, rulerBeat, updateProject],
  );

  // Custom effect helpers
  const handleDeleteCustomEffect = useCallback(
    (customEffectId: string) => {
      updateProject((p) => ({
        ...p,
        customEffects: (p.customEffects ?? []).filter((c) => c.id !== customEffectId),
        layers: p.layers.map((l) =>
          l.effectId === 'custom' && l.customEffectId === customEffectId
            ? { ...l, effectId: 'none', customEffectId: undefined }
            : l,
        ),
        toneGraph: p.toneGraph
          ? {
              nodes: p.toneGraph.nodes.filter(
                (n) => !(n.type === 'customEffect' && n.customEffectId === customEffectId),
              ),
              edges: p.toneGraph.edges.filter((e) => {
                const removedIds = new Set(
                  p.toneGraph!.nodes
                    .filter((n) => n.type === 'customEffect' && n.customEffectId === customEffectId)
                    .map((n) => n.id),
                );
                return !removedIds.has(e.fromNodeId) && !removedIds.has(e.toNodeId);
              }),
            }
          : p.toneGraph,
      }));
    },
    [updateProject],
  );

  const handleApplyCustomEffectToLayer = useCallback(
    (customEffectId: string, layerId: string, enabled = true) => {
      updateProject((p) => ({
        ...p,
        layers: p.layers.map((l) =>
          l.id === layerId
            ? {
                ...l,
                effectId: 'custom',
                customEffectId,
                effectEnabled: enabled,
              }
            : l,
        ),
      }));
    },
    [updateProject],
  );

  // JSON Import
  const handleImportJsonText = useCallback(
    (rawText: string): string | null => {
      try {
        const parsed = JSON.parse(rawText);
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.notes)) {
          return 'JSON must be an object containing a "notes" array.';
        }
        const normalized = normalizeProject(parsed);
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === normalized.id);
          if (exists) {
            return prev.map((p) => (p.id === normalized.id ? normalized : p));
          }
          return [normalized, ...prev];
        });
        audioEngine.stopPlayback();
        setIsPlaying(false);
        setIsPaused(false);
        setActiveProjectId(normalized.id);
        setActiveLayerId(normalized.layers[0]?.id ?? 'layer_main');
        setSelectedNoteIds(new Set());
        setRulerBeat(0);
        setPlayheadBeat(0);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Invalid JSON syntax.';
      }
    },
    [],
  );

  // Audio Export (WAV or MP3; pauses everything else!)
  const handleExportAudio = useCallback(
    async (format: 'wav' | 'mp3') => {
      audioEngine.stopPlayback();
      setIsPlaying(false);
      setIsPaused(false);
      setJsonOpen(false);
      setProjectsOpen(false);

      if (wavUrl) {
        URL.revokeObjectURL(wavUrl);
        setWavUrl(null);
      }

      setExportFormat(format);
      setWavError(null);
      setWavProgress(5);
      setWavStatus('rendering');
      setWavModalOpen(true);

      try {
        const blob =
          format === 'mp3'
            ? await audioEngine.renderMp3(project, (pct) => setWavProgress(pct))
            : await audioEngine.renderWav(project, (pct) => setWavProgress(pct));
        const url = URL.createObjectURL(blob);
        setWavUrl(url);
        setWavStatus('done');
      } catch (err) {
        setWavError(
          err instanceof Error
            ? err.message
            : `${format.toUpperCase()} export failed.`,
        );
        setWavStatus('error');
      }
    },
    [project, wavUrl],
  );

  const handleCloseWavModal = useCallback(() => {
    if (wavStatus === 'rendering') return;
    setWavModalOpen(false);
    setWavStatus('idle');
    if (wavUrl) {
      URL.revokeObjectURL(wavUrl);
      setWavUrl(null);
    }
  }, [wavStatus, wavUrl]);

  // Project Manager operations
  const handleCreateProject = useCallback((name: string) => {
    audioEngine.stopPlayback();
    setIsPlaying(false);
    setIsPaused(false);
    const fresh: ProjectData = {
      ...createInitialProject(),
      id: makeId('proj'),
      name,
      notes: [],
      updatedAt: Date.now(),
    };
    setProjects((prev) => [fresh, ...prev]);
    setActiveProjectId(fresh.id);
    setActiveLayerId(fresh.layers[0].id);
    setSelectedNoteIds(new Set());
    setRulerBeat(0);
    setPlayheadBeat(0);
  }, []);

  const handleSelectProject = useCallback((id: string) => {
    audioEngine.stopPlayback();
    setIsPlaying(false);
    setIsPaused(false);
    setActiveProjectId(id);
    setSelectedNoteIds(new Set());
    setRulerBeat(0);
    setPlayheadBeat(0);
  }, []);

  const handleLoadSampleProject = useCallback((sample: ExportableSongJson) => {
    const normalized = normalizeProject(sample);
    audioEngine.stopPlayback();
    setIsPlaying(false);
    setIsPaused(false);
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === normalized.id);
      if (exists) {
        return prev.map((p) => (p.id === normalized.id ? normalized : p));
      }
      return [normalized, ...prev];
    });
    setActiveProjectId(normalized.id);
    setActiveLayerId(normalized.layers[0]?.id ?? 'layer_main');
    setSelectedNoteIds(new Set());
    setRulerBeat(0);
    setPlayheadBeat(0);
  }, []);

  const handleRenameProject = useCallback((id: string, name: string) => {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
  }, []);

  const handleDuplicateProject = useCallback(
    (id: string) => {
      const src = projects.find((p) => p.id === id);
      if (!src) return;
      const cloned: ProjectData = {
        ...JSON.parse(JSON.stringify(src)),
        id: makeId('proj'),
        name: `${src.name} Copy`,
        updatedAt: Date.now(),
      };
      setProjects((prev) => [cloned, ...prev]);
      setActiveProjectId(cloned.id);
    },
    [projects],
  );

  const handleDeleteProject = useCallback(
    (id: string) => {
      if (projects.length <= 1) return;
      const remaining = projects.filter((p) => p.id !== id);
      setProjects(remaining);
      if (activeProjectId === id) {
        setActiveProjectId(remaining[0].id);
      }
    },
    [activeProjectId, projects],
  );

  const safeExportFileName = `${(project.name || 'song').toLowerCase().replace(/[^a-z0-9_-]+/g, '_')}.${exportFormat}`;

  const activeTimelineHistory = timelineHistoryMap[project.id];
  const activeMixerHistory = mixerHistoryMap[project.id];
  const canUndoTimeline = (activeTimelineHistory?.past.length ?? 0) > 0;
  const canRedoTimeline = (activeTimelineHistory?.future.length ?? 0) > 0;
  const canUndoMixer = (activeMixerHistory?.past.length ?? 0) > 0;
  const canRedoMixer = (activeMixerHistory?.future.length ?? 0) > 0;

  const timelineFollowPlayhead =
    timelineFollowByProject[project.id] ??
    getProjectViewMemory(project.id).timeline?.followPlayhead ??
    true;
  const sheetFollowCurrentNote =
    sheetFollowByProject[project.id] ??
    getProjectViewMemory(project.id).sheet?.followCurrentNote ??
    true;

  const handleToggleTimelineFollow = useCallback(() => {
    setTimelineFollowByProject((prev) => {
      const curr =
        prev[project.id] ?? getProjectViewMemory(project.id).timeline?.followPlayhead ?? true;
      return { ...prev, [project.id]: !curr };
    });
  }, [project.id]);

  const handleToggleSheetFollow = useCallback(() => {
    setSheetFollowByProject((prev) => {
      const curr =
        prev[project.id] ?? getProjectViewMemory(project.id).sheet?.followCurrentNote ?? true;
      return { ...prev, [project.id]: !curr };
    });
  }, [project.id]);

  const activeInstrumentSubView: InstrumentSubView =
    instrumentSubViewByProject[project.id] ??
    getProjectViewMemory(project.id).instrumentSubView ??
    'piano';
  const activeMixerSubView: MixerSubView =
    mixerSubViewByProject[project.id] ??
    getProjectViewMemory(project.id).mixerSubView ??
    'volume';

  const handleChangeInstrumentSubView = useCallback(
    (next: InstrumentSubView) => {
      setProjectViewMemory(project.id, 'instrumentSubView', next);
      setInstrumentSubViewByProject((prev) => ({ ...prev, [project.id]: next }));
    },
    [project.id],
  );

  const handleChangeMixerSubView = useCallback(
    (next: MixerSubView) => {
      setProjectViewMemory(project.id, 'mixerSubView', next);
      setMixerSubViewByProject((prev) => ({ ...prev, [project.id]: next }));
    },
    [project.id],
  );

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#0B0E14] text-slate-100">
      <TopToolbar
        projectName={project.name}
        viewMode={viewMode}
        onChangeView={setViewMode}
        isPlaying={isPlaying}
        isPaused={isPaused}
        onTogglePlayStop={handleTogglePlayStop}
        onTogglePause={handleTogglePause}
        onReturn={handleReturn}
        loopEnabled={loopEnabled}
        onToggleLoop={handleToggleLoop}
        showFollowControl={viewMode === 'timeline' || viewMode === 'sheet'}
        followEnabled={viewMode === 'sheet' ? sheetFollowCurrentNote : timelineFollowPlayhead}
        onToggleFollow={
          viewMode === 'sheet' ? handleToggleSheetFollow : handleToggleTimelineFollow
        }
        bars={project.bars}
        onChangeBars={(bars) => updateProject((p) => ({ ...p, bars }))}
        bpm={project.bpm}
        onChangeBpm={(bpm) => updateProject((p) => ({ ...p, bpm }))}
        beatsPerBar={project.beatsPerBar}
        onChangeBeatsPerBar={(beatsPerBar) => updateProject((p) => ({ ...p, beatsPerBar }))}
        pitchFrequency={project.pitchFrequency ?? 440}
        onChangePitchFrequency={(pitchFrequency) => updateProject((p) => ({ ...p, pitchFrequency }))}
        onOpenProjects={() => setProjectsOpen(true)}
        onClearAll={() => setClearConfirmOpen(true)}
        isExporting={wavStatus === 'rendering'}
      />

      {viewMode === 'timeline' && (
        <TimelineView
          key={project.id}
          projectId={project.id}
          bars={project.bars}
          bpm={project.bpm}
          beatsPerBar={project.beatsPerBar}
          notes={project.notes}
          onChangeNotes={handleChangeNotes}
          onRecordHistory={handleRecordTimelineHistory}
          onUndo={handleUndoTimeline}
          onRedo={handleRedoTimeline}
          canUndo={canUndoTimeline}
          canRedo={canRedoTimeline}
          layers={project.layers}
          activeLayerId={activeLayerId}
          onSelectActiveLayer={setActiveLayerId}
          onUpdateLayer={handleUpdateLayer}
          sections={project.sections}
          onUpdateSection={handleUpdateSection}
          isolation={project.isolation}
          onUpdateIsolation={handleUpdateIsolation}
          speedEnvelope={project.speedEnvelope}
          onChangeBpm={(bpm) => updateProject((p) => ({ ...p, bpm }))}
          onChangeSpeedEnvelope={(speedEnvelope) => updateProject((p) => ({ ...p, speedEnvelope }))}
          selectedIds={selectedNoteIds}
          onChangeSelectedIds={setSelectedNoteIds}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onSetRulerBeat={handleSetRulerBeat}
          onAuditionNote={handleAuditionNote}
          onTogglePlayStop={handleTogglePlayStop}
          onTimeScaleProject={handleTimeScaleProject}
          followPlayhead={timelineFollowPlayhead}
          onToggleFollowPlayhead={handleToggleTimelineFollow}
          returnScrollNonce={returnScrollNonce}
        />
      )}

      {viewMode === 'layers' && (
        <LayersSectionsView
          key={project.id}
          projectId={project.id}
          bars={project.bars}
          beatsPerBar={project.beatsPerBar}
          notes={project.notes}
          layers={project.layers}
          activeLayerId={activeLayerId}
          onSelectActiveLayer={setActiveLayerId}
          onAddLayer={handleAddLayer}
          onUpdateLayer={handleUpdateLayer}
          onMoveLayer={handleMoveLayer}
          onCopyLayer={handleCopyLayer}
          onDeleteLayer={handleDeleteLayer}
          sections={project.sections}
          onAddSection={handleAddSection}
          onUpdateSection={handleUpdateSection}
          onMoveSection={handleMoveSection}
          onCopySection={handleCopySection}
          onDeleteSection={handleDeleteSection}
          onJumpToBar={(bar) => {
            const targetBeat = Math.max(0, (bar - 1) * project.beatsPerBar);
            handleSetRulerBeat(targetBeat);
          }}
          selectedNoteIds={selectedNoteIds}
          onSelectNoteIds={setSelectedNoteIds}
          onOpenTimeline={() => setViewMode('timeline')}
        />
      )}

      {viewMode === 'sheet' && (
        <MusicSheetView
          key={project.id}
          project={project}
          activeLayerId={activeLayerId}
          onChangeNotes={handleChangeNotes}
          onUpdateLayer={handleUpdateLayer}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onSetRulerBeat={handleSetRulerBeat}
          onAuditionNote={handleAuditionNote}
          followCurrentNote={sheetFollowCurrentNote}
          onToggleFollowCurrentNote={handleToggleSheetFollow}
        />
      )}

      {viewMode === 'mixer' && (
        <MixerView
          key={project.id}
          subView={activeMixerSubView}
          onChangeSubView={handleChangeMixerSubView}
          project={project}
          activeLayerId={activeLayerId}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onChangeMasterVolume={(masterVolume) =>
            updateProject((p) => ({ ...p, masterVolume }))
          }
          onToggleMasterVolumeLock={() =>
            updateProject((p) => ({ ...p, masterVolumeLocked: !p.masterVolumeLocked }))
          }
          onToggleMasterMute={() =>
            updateProject((p) => ({ ...p, masterMuted: !p.masterMuted }))
          }
          onUpdateLayer={handleUpdateLayer}
          onUpdateSection={handleUpdateSection}
          onAddSection={handleAddSection}
          onChangeToneGraph={handleChangeToneGraph}
          onRecordMixerHistory={handleRecordMixerHistory}
          onUndoMixer={handleUndoMixer}
          onRedoMixer={handleRedoMixer}
          canUndoMixer={canUndoMixer}
          canRedoMixer={canRedoMixer}
          onAuditionLayer={(lid) => handleAuditionNote(60, lid)}
          onDeleteCustomEffect={handleDeleteCustomEffect}
          onApplyCustomEffectToLayer={(cfxId, lid) =>
            handleApplyCustomEffectToLayer(cfxId, lid, true)
          }
          onTogglePlayStop={handleTogglePlayStop}
          onChangeBpm={(bpm) => updateProject((p) => ({ ...p, bpm }))}
          onChangeSpeedEnvelope={(speedEnvelope) => updateProject((p) => ({ ...p, speedEnvelope }))}
        />
      )}

      {viewMode === 'instruments' && (
        <InstrumentView
          key={project.id}
          subView={activeInstrumentSubView}
          onChangeSubView={handleChangeInstrumentSubView}
          project={project}
          activeLayerId={activeLayerId}
          rulerBeat={rulerBeat}
          playheadBeat={playheadBeat}
          isPlaying={isPlaying}
          onSetRulerBeat={handleSetRulerBeat}
          onAuditionNote={handleAuditionNote}
          onTogglePlayStop={handleTogglePlayStop}
          onUpdateLayer={handleUpdateLayer}
        />
      )}

      {/* Modals */}
      <JsonModal
        isOpen={jsonOpen}
        onClose={() => setJsonOpen(false)}
        project={project}
        onImportJsonText={handleImportJsonText}
      />

      <ProjectManagerModal
        isOpen={projectsOpen}
        onClose={() => setProjectsOpen(false)}
        projects={projects}
        activeProjectId={project.id}
        onSelectProject={handleSelectProject}
        onCreateProject={handleCreateProject}
        onLoadSampleProject={handleLoadSampleProject}
        onRenameProject={handleRenameProject}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        onOpenJson={() => {
          setProjectsOpen(false);
          setJsonOpen(true);
        }}
        onExportWav={() => void handleExportAudio('wav')}
        onExportMp3={() => void handleExportAudio('mp3')}
        isExporting={wavStatus === 'rendering'}
      />

      <WavExportModal
        isOpen={wavModalOpen}
        format={exportFormat}
        progress={wavProgress}
        status={wavStatus}
        errorMessage={wavError}
        downloadUrl={wavUrl}
        fileName={safeExportFileName}
        activeLayerNames={project.layers.filter((l) => !l.muted && !l.hidden).map((l) => l.name)}
        onClose={handleCloseWavModal}
      />

      <ClearConfirmModal
        isOpen={clearConfirmOpen}
        onCancel={() => setClearConfirmOpen(false)}
        onConfirmClearNotes={() => {
          audioEngine.stopPlayback();
          setIsPlaying(false);
          setIsPaused(false);
          setSelectedNoteIds(new Set());
          updateProject((p) => ({ ...p, notes: [] }));
          setClearConfirmOpen(false);
        }}
      />
    </div>
  );
}
