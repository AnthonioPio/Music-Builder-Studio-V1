import {
  createDefaultLayer,
  createDefaultLayerEffects,
  createInitialProject,
  LAYER_COLORS,
  SECTION_COLORS,
} from '../constants/audioCatalog';
import { CHRONO_TRIGGER_SAMPLE } from '../constants/sampleProjects';
import type { ExportableSongJson, Layer, NoteItem, ProjectData, SpeedPoint } from '../types/music';
import { syncToneGraphWithLayers } from './toneGraph';

const STORAGE_KEY = 'cadence_studio_projects_v1';
const ACTIVE_ID_KEY = 'cadence_studio_active_project_v1';
const SAMPLE_SEED_KEY = 'cadence_studio_sample_ct_seeded_v1';
const DEFAULT_BLANK_MIGRATION_KEY = 'cadence_studio_blank_default_v1';
const SAMPLE_CT_V5_MIGRATION_KEY = 'cadence_studio_sample_ct_v5';

export function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function loadSavedProjects(): ProjectData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const blank = createInitialProject();
      saveAllProjects([blank], blank.id);
      localStorage.setItem(DEFAULT_BLANK_MIGRATION_KEY, '1');
      localStorage.setItem(SAMPLE_CT_V5_MIGRATION_KEY, '1');
      return [blank];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      let loaded = parsed.map(normalizeProject);
      let didUpdate = false;
      let nextActiveId: string | undefined;

      if (localStorage.getItem(DEFAULT_BLANK_MIGRATION_KEY) !== '1') {
        const wasSampleSeeded = localStorage.getItem(SAMPLE_SEED_KEY) === '1';
        const activeStored = localStorage.getItem(ACTIVE_ID_KEY);
        if (wasSampleSeeded || activeStored === CHRONO_TRIGGER_SAMPLE.id) {
          loaded = loaded.filter((p) => p.id !== CHRONO_TRIGGER_SAMPLE.id);
          let blankTarget = loaded.find((p) => p.notes.length === 0);
          if (!blankTarget) {
            blankTarget = {
              ...createInitialProject(),
              id: loaded.some((p) => p.id === 'proj_1cz8v9l') ? makeId('proj') : 'proj_1cz8v9l',
              notes: [],
              updatedAt: Date.now(),
            };
            loaded = [blankTarget, ...loaded];
          }
          nextActiveId = blankTarget.id;
          didUpdate = true;
        }
        localStorage.setItem(DEFAULT_BLANK_MIGRATION_KEY, '1');
      }

      if (localStorage.getItem(SAMPLE_CT_V5_MIGRATION_KEY) !== '1') {
        const existingSampleIdx = loaded.findIndex((p) => p.id === CHRONO_TRIGGER_SAMPLE.id);
        if (existingSampleIdx >= 0) {
          loaded = loaded.map((p, idx) =>
            idx === existingSampleIdx ? normalizeProject(CHRONO_TRIGGER_SAMPLE) : p,
          );
          didUpdate = true;
        }
        localStorage.setItem(SAMPLE_CT_V5_MIGRATION_KEY, '1');
      }

      const sampleIdx = loaded.findIndex(
        (p) =>
          p.id === CHRONO_TRIGGER_SAMPLE.id &&
          (p.name === 'Chrono Trigger OST' ||
            p.name === 'Chrono Trigger OST - Areange By: Anthonio Pio' ||
            p.name === 'Chrono Trigger OST - Arrange by: Anthonio D. Pio'),
      );
      if (sampleIdx >= 0) {
        loaded = loaded.map((p, idx) =>
          idx === sampleIdx ? { ...p, name: CHRONO_TRIGGER_SAMPLE.name } : p,
        );
        didUpdate = true;
      }

      if (didUpdate) {
        saveAllProjects(loaded, nextActiveId);
      }
      return loaded;
    }
  } catch {
    // fallback
  }
  const blank = createInitialProject();
  saveAllProjects([blank], blank.id);
  try {
    localStorage.setItem(DEFAULT_BLANK_MIGRATION_KEY, '1');
    localStorage.setItem(SAMPLE_CT_V5_MIGRATION_KEY, '1');
  } catch {
    // ignore storage errors
  }
  return [blank];
}

export function saveAllProjects(projects: ProjectData[], activeId?: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    if (activeId) {
      localStorage.setItem(ACTIVE_ID_KEY, activeId);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getActiveProjectId(projects: ProjectData[]): string {
  try {
    const stored = localStorage.getItem(ACTIVE_ID_KEY);
    if (stored && projects.some((p) => p.id === stored)) {
      return stored;
    }
  } catch {
    // ignore
  }
  return projects[0]?.id ?? createInitialProject().id;
}

export function normalizeProject(input: Partial<ExportableSongJson>): ProjectData {
  const base = createInitialProject();
  const id = typeof input.id === 'string' && input.id.trim() ? input.id : makeId('proj');
  const name = typeof input.name === 'string' && input.name.trim() ? input.name : 'Untitled Song';
  const bars = typeof input.bars === 'number' && input.bars > 0 ? input.bars : base.bars;
  const bpm = typeof input.bpm === 'number' && input.bpm >= 20 && input.bpm <= 400 ? input.bpm : base.bpm;
  const beatsPerBar =
    typeof input.beatsPerBar === 'number' && input.beatsPerBar >= 1 && input.beatsPerBar <= 16
      ? Math.round(input.beatsPerBar)
      : base.beatsPerBar;
  const pitchFrequency =
    typeof input.pitchFrequency === 'number' &&
    Number.isFinite(input.pitchFrequency) &&
    input.pitchFrequency >= 300 &&
    input.pitchFrequency <= 600
      ? Math.round(input.pitchFrequency * 100) / 100
      : (base.pitchFrequency ?? 440);

  const rawNotes: NoteItem[] = Array.isArray(input.notes)
    ? input.notes
        .filter((n) => n && typeof n.midi === 'number' && typeof n.startBeat === 'number')
        .map((n) => ({
          id: typeof n.id === 'string' && n.id ? n.id : makeId('n'),
          midi: Math.max(24, Math.min(107, Math.round(n.midi))),
          startBeat: Math.max(0, Number(n.startBeat)),
          duration: Math.max(0.0078125, Number(n.duration) || 1),
          velocity: Math.max(0.05, Math.min(1, Number(n.velocity) || 0.85)),
          layerId: typeof n.layerId === 'string' && n.layerId ? n.layerId : 'layer_main',
        }))
    : [];

  let layers: Layer[] = [];
  if (Array.isArray(input.layers) && input.layers.length > 0) {
    layers = input.layers.map((l, idx) => ({
      ...createDefaultLayer({
        id: l.id || makeId('layer'),
        name: l.name || `Layer ${idx + 1}`,
        color: l.color || LAYER_COLORS[idx % LAYER_COLORS.length],
        instrumentId: l.instrumentId || 'piano',
        effectId: l.effectId || 'none',
        customEffectId: typeof l.customEffectId === 'string' ? l.customEffectId : undefined,
        effectEnabled: typeof l.effectEnabled === 'boolean' ? l.effectEnabled : true,
        effectParams: l.effectParams ? { ...createDefaultLayerEffects(), ...l.effectParams } : createDefaultLayerEffects(),
        volume: typeof l.volume === 'number' ? l.volume : 0.85,
        muted: Boolean(l.muted),
        hidden: Boolean(l.hidden),
        locked: Boolean(l.locked),
        volumeLocked: Boolean(l.volumeLocked),
      }),
      ...(Array.isArray(l.volumeEnvelope)
        ? {
            volumeEnvelope: l.volumeEnvelope
              .filter((p) => p && typeof p.beat === 'number' && typeof p.volume === 'number')
              .map((p) => ({
                id: typeof p.id === 'string' && p.id ? p.id : makeId('lvp'),
                beat: Math.max(0, Number(p.beat)),
                volume: Math.max(0, Math.min(1.5, Number(p.volume))),
              }))
              .sort((a, b) => a.beat - b.beat),
          }
        : {}),
    }));
  } else {
    // Auto-create layers referenced in notes (like "layer_main")
    const layerIds = new Set<string>(['layer_main']);
    for (const n of rawNotes) {
      layerIds.add(n.layerId);
    }
    let idx = 0;
    for (const lid of layerIds) {
      layers.push(
        createDefaultLayer({
          id: lid,
          name: lid === 'layer_main' ? 'Main Grand' : lid,
          color: LAYER_COLORS[idx % LAYER_COLORS.length],
        }),
      );
      idx++;
    }
  }

  const sections = Array.isArray(input.sections)
    ? input.sections.map((s, idx) => ({
        id: s.id || makeId('sec'),
        name: s.name || `Section ${idx + 1}`,
        barFrom: Math.max(1, Number(s.barFrom) || 1),
        barTo: Math.max(1, Number(s.barTo) || 1),
        color: s.color || SECTION_COLORS[idx % SECTION_COLORS.length],
        enabled: s.enabled !== false,
        skip: Boolean(s.skip),
        volume:
          typeof s.volume === 'number' && !Number.isNaN(s.volume)
            ? Math.max(0, Math.min(1.5, s.volume))
            : 1,
        ...(Array.isArray(s.volumeEnvelope)
          ? {
              volumeEnvelope: s.volumeEnvelope
                .filter((p) => p && typeof p.progress === 'number' && typeof p.volume === 'number')
                .map((p) => ({
                  id: typeof p.id === 'string' && p.id ? p.id : makeId('svp'),
                  progress: Math.max(0, Math.min(1, Number(p.progress))),
                  volume: Math.max(0, Math.min(1.5, Number(p.volume))),
                }))
                .sort((a, b) => a.progress - b.progress),
            }
          : {}),
        hidden: Boolean(s.hidden),
        locked: Boolean(s.locked),
        volumeLocked: Boolean(s.volumeLocked),
      }))
    : [];

  const isolation = input.isolation ?? {
    enabled: false,
    pointABeat: 0,
    pointBBeat: Math.min(bars * beatsPerBar, beatsPerBar * 2),
  };

  const customEffects = Array.isArray(input.customEffects) ? input.customEffects : [];

  const speedEnvelope: SpeedPoint[] = Array.isArray(input.speedEnvelope)
    ? input.speedEnvelope
        .filter((p) => p && typeof p.beat === 'number' && typeof p.bpm === 'number')
        .map((p) => ({
          id: typeof p.id === 'string' && p.id ? p.id : makeId('sp'),
          beat: Math.max(0, Number(p.beat)),
          bpm: Math.max(20, Math.min(320, Math.round(Number(p.bpm) * 10) / 10)),
        }))
        .sort((a, b) => a.beat - b.beat)
    : [];

  return {
    id,
    name,
    bars,
    bpm,
    beatsPerBar,
    pitchFrequency,
    ...(speedEnvelope.length > 0 ? { speedEnvelope } : {}),
    notes: rawNotes,
    layers,
    sections,
    isolation,
    masterVolume: typeof input.masterVolume === 'number' ? input.masterVolume : 0.9,
    masterVolumeLocked: Boolean(input.masterVolumeLocked),
    masterMuted: Boolean(input.masterMuted),
    toneGraph: syncToneGraphWithLayers(input.toneGraph, layers),
    customEffects,
    updatedAt: Date.now(),
  };
}

export function serializeProjectToCleanJson(project: ProjectData, includeStudioMeta = false): string {
  const base: ExportableSongJson = {
    id: project.id,
    name: project.name,
    bars: project.bars,
    bpm: project.bpm,
    beatsPerBar: project.beatsPerBar,
    ...(typeof project.pitchFrequency === 'number' && project.pitchFrequency !== 440
      ? { pitchFrequency: project.pitchFrequency }
      : includeStudioMeta
        ? { pitchFrequency: project.pitchFrequency ?? 440 }
        : {}),
    ...(project.speedEnvelope && project.speedEnvelope.length > 0
      ? {
          speedEnvelope: project.speedEnvelope.map((p) => ({
            id: p.id,
            beat: Number(p.beat.toFixed(7)),
            bpm: Number(p.bpm.toFixed(2)),
          })),
        }
      : {}),
    notes: project.notes.map((n) => ({
      id: n.id,
      midi: n.midi,
      startBeat: Number(n.startBeat.toFixed(7)),
      duration: Number(n.duration.toFixed(7)),
      velocity: Number(n.velocity.toFixed(3)),
      layerId: n.layerId,
    })),
  };

  if (includeStudioMeta) {
    base.layers = project.layers;
    base.sections = project.sections;
    base.isolation = project.isolation;
    base.masterVolume = project.masterVolume;
    if (project.masterVolumeLocked) {
      base.masterVolumeLocked = true;
    }
    if (project.masterMuted) {
      base.masterMuted = true;
    }
    if (project.toneGraph) {
      base.toneGraph = project.toneGraph;
    }
    if (project.customEffects && project.customEffects.length > 0) {
      base.customEffects = project.customEffects;
    }
  }

  return JSON.stringify(base, null, 2);
}
