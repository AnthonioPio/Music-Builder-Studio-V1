import {
  createDefaultLayer,
  createDefaultLayerEffects,
  createInitialProject,
  LAYER_COLORS,
  SECTION_COLORS,
} from '../constants/audioCatalog';
import { CHRONO_TRIGGER_SAMPLE } from '../constants/sampleProjects';
import type { ExportableSongJson, Layer, NoteItem, ProjectData } from '../types/music';
import { syncToneGraphWithLayers } from './toneGraph';

const STORAGE_KEY = 'cadence_studio_projects_v1';
const ACTIVE_ID_KEY = 'cadence_studio_active_project_v1';
const SAMPLE_SEED_KEY = 'cadence_studio_sample_ct_seeded_v1';

export function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function loadSavedProjects(): ProjectData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const sample = normalizeProject(CHRONO_TRIGGER_SAMPLE);
      const blank = createInitialProject();
      saveAllProjects([sample, blank], sample.id);
      localStorage.setItem(SAMPLE_SEED_KEY, '1');
      return [sample, blank];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      let loaded = parsed.map(normalizeProject);
      let didUpdate = false;
      if (localStorage.getItem(SAMPLE_SEED_KEY) !== '1') {
        const sample = normalizeProject(CHRONO_TRIGGER_SAMPLE);
        const existingIdx = loaded.findIndex((p) => p.id === sample.id);
        if (existingIdx >= 0) {
          loaded = loaded.map((p, idx) => (idx === existingIdx ? sample : p));
        } else {
          loaded = [sample, ...loaded];
        }
        saveAllProjects(loaded, sample.id);
        localStorage.setItem(SAMPLE_SEED_KEY, '1');
        didUpdate = true;
      } else {
        const sampleIdx = loaded.findIndex(
          (p) => p.id === CHRONO_TRIGGER_SAMPLE.id && p.name === 'Chrono Trigger OST',
        );
        if (sampleIdx >= 0) {
          loaded = loaded.map((p, idx) =>
            idx === sampleIdx ? { ...p, name: CHRONO_TRIGGER_SAMPLE.name } : p,
          );
          didUpdate = true;
        }
      }
      if (didUpdate) {
        saveAllProjects(loaded);
      }
      return loaded;
    }
  } catch {
    // fallback
  }
  const sample = normalizeProject(CHRONO_TRIGGER_SAMPLE);
  const blank = createInitialProject();
  saveAllProjects([sample, blank], sample.id);
  try {
    localStorage.setItem(SAMPLE_SEED_KEY, '1');
  } catch {
    // ignore storage errors
  }
  return [sample, blank];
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

  const rawNotes: NoteItem[] = Array.isArray(input.notes)
    ? input.notes
        .filter((n) => n && typeof n.midi === 'number' && typeof n.startBeat === 'number')
        .map((n) => ({
          id: typeof n.id === 'string' && n.id ? n.id : makeId('n'),
          midi: Math.max(24, Math.min(107, Math.round(n.midi))),
          startBeat: Math.max(0, Number(n.startBeat)),
          duration: Math.max(0.03125, Number(n.duration) || 1),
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
      }),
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
        locked: Boolean(s.locked),
      }))
    : [];

  const barFades = Array.isArray(input.barFades) ? input.barFades : [];

  const isolation = input.isolation ?? {
    enabled: false,
    pointABeat: 0,
    pointBBeat: Math.min(bars * beatsPerBar, beatsPerBar * 2),
  };

  const customEffects = Array.isArray(input.customEffects) ? input.customEffects : [];

  return {
    id,
    name,
    bars,
    bpm,
    beatsPerBar,
    notes: rawNotes,
    layers,
    sections,
    barFades,
    isolation,
    masterVolume: typeof input.masterVolume === 'number' ? input.masterVolume : 0.9,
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
    notes: project.notes.map((n) => ({
      id: n.id,
      midi: n.midi,
      startBeat: Number(n.startBeat.toFixed(5)),
      duration: Number(n.duration.toFixed(5)),
      velocity: Number(n.velocity.toFixed(3)),
      layerId: n.layerId,
    })),
  };

  if (includeStudioMeta) {
    base.layers = project.layers;
    base.sections = project.sections;
    base.barFades = project.barFades;
    base.isolation = project.isolation;
    base.masterVolume = project.masterVolume;
    if (project.toneGraph) {
      base.toneGraph = project.toneGraph;
    }
    if (project.customEffects && project.customEffects.length > 0) {
      base.customEffects = project.customEffects;
    }
  }

  return JSON.stringify(base, null, 2);
}
