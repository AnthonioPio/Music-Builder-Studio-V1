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
  NoteItem,
  ProjectData,
  Section,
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
const FLAT_NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const note = NOTE_NAMES[clamped % 12];
  return `${note}${octave}`;
}

export function midiToEnharmonicNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const pc = clamped % 12;
  const sharp = NOTE_NAMES[pc];
  const flat = FLAT_NOTE_NAMES[pc];
  if (sharp === flat) return `${sharp}${octave}`;
  return `${sharp}${octave}/${flat}${octave}`;
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function normalizeHexColor(hex: string, fallback = '#F59E0B'): string {
  const trimmed = (hex || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

export function darkenHexColor(hex: string, amount = 0.38): string {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const factor = Math.max(0, Math.min(1, 1 - amount));
  const dr = Math.round(r * factor);
  const dg = Math.round(g * factor);
  const db = Math.round(b * factor);
  return `#${dr.toString(16).padStart(2, '0')}${dg.toString(16).padStart(2, '0')}${db.toString(16).padStart(2, '0')}`;
}

export function isBeatInDisabledSection(
  beat: number,
  sections: Section[],
  beatsPerBar: number,
): boolean {
  for (const sec of sections) {
    if (sec.enabled !== false) continue;
    const startBeat = (sec.barFrom - 1) * beatsPerBar;
    const endBeat = sec.barTo * beatsPerBar;
    if (beat >= startBeat - 0.0001 && beat < endBeat - 0.0001) {
      return true;
    }
  }
  return false;
}

export function isBeatInLockedSection(
  beat: number,
  sections: Section[],
  beatsPerBar: number,
): boolean {
  for (const sec of sections) {
    if (!sec.locked) continue;
    const startBeat = (sec.barFrom - 1) * beatsPerBar;
    const endBeat = sec.barTo * beatsPerBar;
    if (beat >= startBeat - 0.0001 && beat < endBeat - 0.0001) {
      return true;
    }
  }
  return false;
}

export function isBeatInSkippedSection(
  beat: number,
  sections: Section[],
  beatsPerBar: number,
): boolean {
  for (const sec of sections) {
    if (!sec.skip) continue;
    const startBeat = (sec.barFrom - 1) * beatsPerBar;
    const endBeat = sec.barTo * beatsPerBar;
    if (beat >= startBeat - 0.0001 && beat < endBeat - 0.0001) {
      return true;
    }
  }
  return false;
}

export function isBeatInHiddenSection(
  beat: number,
  sections: Section[],
  beatsPerBar: number,
): boolean {
  for (const sec of sections) {
    if (!sec.hidden) continue;
    const startBeat = (sec.barFrom - 1) * beatsPerBar;
    const endBeat = sec.barTo * beatsPerBar;
    if (beat >= startBeat - 0.0001 && beat < endBeat - 0.0001) {
      return true;
    }
  }
  return false;
}

export function isNoteHidden(
  note: NoteItem,
  layerMap: Map<string, Layer>,
  sections: Section[],
  beatsPerBar: number,
): boolean {
  const layer = layerMap.get(note.layerId);
  if (!layer || layer.hidden) return true;
  return isBeatInHiddenSection(note.startBeat, sections, beatsPerBar);
}

export interface BeatSegment {
  startBeat: number;
  endBeat: number;
  playableStart: number;
}

export function getPlayableBeatSegments(
  rangeStart: number,
  rangeEnd: number,
  sections: Section[],
  beatsPerBar: number,
): BeatSegment[] {
  if (rangeEnd <= rangeStart) return [];

  const skipped: Array<{ start: number; end: number }> = [];
  for (const sec of sections) {
    if (!sec.skip) continue;
    const sStart = Math.max(rangeStart, (sec.barFrom - 1) * beatsPerBar);
    const sEnd = Math.min(rangeEnd, sec.barTo * beatsPerBar);
    if (sEnd > sStart + 0.0001) {
      skipped.push({ start: sStart, end: sEnd });
    }
  }

  if (skipped.length === 0) {
    return [{ startBeat: rangeStart, endBeat: rangeEnd, playableStart: 0 }];
  }

  skipped.sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const interval of skipped) {
    const last = merged[merged.length - 1];
    if (!last || interval.start > last.end + 0.0001) {
      merged.push({ ...interval });
    } else {
      last.end = Math.max(last.end, interval.end);
    }
  }

  const segments: BeatSegment[] = [];
  let cursor = rangeStart;
  let playableCursor = 0;

  for (const skipInt of merged) {
    if (skipInt.start > cursor + 0.0001) {
      segments.push({
        startBeat: cursor,
        endBeat: skipInt.start,
        playableStart: playableCursor,
      });
      playableCursor += skipInt.start - cursor;
    }
    cursor = Math.max(cursor, skipInt.end);
  }

  if (rangeEnd > cursor + 0.0001) {
    segments.push({
      startBeat: cursor,
      endBeat: rangeEnd,
      playableStart: playableCursor,
    });
  }

  return segments;
}

export function getTotalPlayableBeats(segments: BeatSegment[]): number {
  let total = 0;
  for (const seg of segments) {
    total += seg.endBeat - seg.startBeat;
  }
  return total;
}

export function songBeatToPlayableOffset(songBeat: number, segments: BeatSegment[]): number {
  if (segments.length === 0) return 0;
  for (const seg of segments) {
    if (songBeat < seg.startBeat) {
      return seg.playableStart;
    }
    if (songBeat < seg.endBeat) {
      return seg.playableStart + (songBeat - seg.startBeat);
    }
  }
  return getTotalPlayableBeats(segments);
}

export function playableOffsetToSongBeat(offset: number, segments: BeatSegment[]): number {
  if (segments.length === 0) return 0;
  if (offset <= 0) return segments[0].startBeat;
  for (const seg of segments) {
    const segLen = seg.endBeat - seg.startBeat;
    if (offset < seg.playableStart + segLen) {
      return seg.startBeat + (offset - seg.playableStart);
    }
  }
  return segments[segments.length - 1].endBeat;
}

export function findSegmentForSongBeat(
  songBeat: number,
  segments: BeatSegment[],
): BeatSegment | null {
  for (const seg of segments) {
    if (songBeat >= seg.startBeat - 0.0001 && songBeat < seg.endBeat - 0.0001) {
      return seg;
    }
  }
  return null;
}

export function isNoteSelectable(
  note: NoteItem,
  layerMap: Map<string, Layer>,
  sections: Section[],
  beatsPerBar: number,
): boolean {
  const layer = layerMap.get(note.layerId);
  if (!layer || layer.hidden || layer.muted) return false;
  if (isBeatInHiddenSection(note.startBeat, sections, beatsPerBar)) return false;
  if (isBeatInDisabledSection(note.startBeat, sections, beatsPerBar)) return false;
  return true;
}

export function isNoteLocked(
  note: NoteItem,
  layerMap: Map<string, Layer>,
  sections: Section[],
  beatsPerBar: number,
): boolean {
  const layer = layerMap.get(note.layerId);
  if (layer?.locked) return true;
  return isBeatInLockedSection(note.startBeat, sections, beatsPerBar);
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
    locked: overrides?.locked ?? false,
  };
}

export function createInitialProject(): ProjectData {
  return {
    id: 'proj_1cz8v9l',
    name: 'Untitled Song',
    bars: 16,
    bpm: 120,
    beatsPerBar: 4,
    pitchFrequency: 440,
    notes: [],
    layers: [createDefaultLayer()],
    sections: [
      {
        id: 'sec_intro',
        name: 'Intro',
        barFrom: 1,
        barTo: 4,
        color: SECTION_COLORS[0],
        enabled: true,
        skip: false,
        hidden: false,
        volume: 1,
        locked: false,
      },
    ],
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
