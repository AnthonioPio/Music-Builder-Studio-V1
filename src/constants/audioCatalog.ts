import {
  EFFECTS,
  getEffectDefinition,
} from '../audio/effects';
import {
  INSTRUMENTS,
  INSTRUMENT_CATEGORIES,
  getInstrumentDefinition,
} from '../audio/instruments';
import { midiToFreq } from '../audio/shared/audioUtils';
import type {
  EffectParamValues,
  Layer,
  LayerEffectsMap,
  ProjectData,
} from '../types/music';

export {
  EFFECTS,
  INSTRUMENTS,
  INSTRUMENT_CATEGORIES,
  getEffectDefinition,
  getInstrumentDefinition,
  midiToFreq,
};

export const MIN_MIDI = 24; // C1
export const MAX_MIDI = 107; // B7 (84 semitones = 7 full octaves)
export const TOTAL_ROWS = MAX_MIDI - MIN_MIDI + 1;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const note = NOTE_NAMES[clamped % 12];
  return `${note}${octave}`;
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export const LAYER_COLORS = [
  '#F59E0B', // Amber
  '#38BDF8', // Sky
  '#10B981', // Emerald
  '#F472B6', // Pink
  '#A78BFA', // Violet
  '#FB7185', // Rose
  '#2DD4BF', // Teal
  '#FACC15', // Yellow
];

export const SECTION_COLORS = [
  '#38BDF8',
  '#10B981',
  '#F59E0B',
  '#A78BFA',
  '#FB7185',
  '#2DD4BF',
];

export function createDefaultLayerEffects(): LayerEffectsMap {
  const map: LayerEffectsMap = { custom: {} };
  for (const eff of EFFECTS) {
    const paramVals: EffectParamValues = {};
    for (const p of eff.params) {
      paramVals[p.key] = p.defaultValue;
    }
    map[eff.id] = paramVals;
  }
  return map;
}

export function createDefaultLayer(overrides?: Partial<Layer>): Layer {
  return {
    id: overrides?.id ?? 'layer_main',
    name: overrides?.name ?? 'Main Grand',
    color: overrides?.color ?? LAYER_COLORS[0],
    instrumentId: overrides?.instrumentId ?? (INSTRUMENTS[0]?.id ?? 'piano'),
    effectId: overrides?.effectId ?? 'none',
    customEffectId: overrides?.customEffectId,
    effectEnabled: overrides?.effectEnabled ?? true,
    effectParams: overrides?.effectParams ?? createDefaultLayerEffects(),
    volume: overrides?.volume ?? 0.85,
    muted: overrides?.muted ?? false,
    hidden: overrides?.hidden ?? false,
  };
}

export function createInitialProject(): ProjectData {
  return {
    id: 'proj_1cz8v9l',
    name: 'Untitled Song',
    bars: 16,
    bpm: 120,
    beatsPerBar: 4,
    notes: [
      { id: 'n_vt2fd86', midi: 60, startBeat: 0, duration: 1, velocity: 0.85, layerId: 'layer_main' },
      { id: 'n_v8c9bq9', midi: 64, startBeat: 1, duration: 1, velocity: 0.85, layerId: 'layer_main' },
      { id: 'n_v3k8m12', midi: 67, startBeat: 2, duration: 1, velocity: 0.85, layerId: 'layer_main' },
      { id: 'n_v7x1p44', midi: 72, startBeat: 3, duration: 1, velocity: 0.9, layerId: 'layer_main' },
    ],
    layers: [createDefaultLayer()],
    sections: [
      {
        id: 'sec_intro',
        name: 'Intro',
        barFrom: 1,
        barTo: 4,
        color: SECTION_COLORS[0],
        enabled: true,
        volume: 1,
      },
    ],
    barFades: [],
    isolation: {
      enabled: false,
      pointABeat: 0,
      pointBBeat: 4,
    },
    masterVolume: 0.9,
    customEffects: [],
    updatedAt: Date.now(),
  };
}
