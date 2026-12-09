import type { InstrumentCategory, InstrumentDefinition, InstrumentId } from '../../types/music';
import { sampleEngine } from '../samples/sampleEngine';
import { midiToFreq } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

import { EXTENDED_INSTRUMENTS } from './extendedInstruments';

const DEFAULT_CATEGORIES: InstrumentCategory[] = [
  'Keyboard',
  'Strings',
  'Woodwinds',
  'Brass',
  'Percussion',
  'Vocals & Ensemble',
  'Electronic Instruments',
];

const rawModules = import.meta.glob<{ default?: InstrumentModule }>(
  ['./*.ts', '!./index.ts', '!./types.ts', '!./extendedInstruments.ts'],
  { eager: true },
);

const instrumentModules: InstrumentModule[] = [
  ...Object.values(rawModules)
    .map((mod) => mod.default)
    .filter((mod): mod is InstrumentModule => Boolean(mod && mod.id && mod.scheduleNote)),
  ...EXTENDED_INSTRUMENTS,
].sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));

const instrumentMap = new Map<string, InstrumentModule>(
  instrumentModules.map((inst) => [inst.id, inst]),
);

export const INSTRUMENTS: InstrumentDefinition[] = instrumentModules.map(
  ({ id, name, category, description }) => ({
    id,
    name,
    category,
    description,
  }),
);

export const INSTRUMENT_CATEGORIES: InstrumentCategory[] = Array.from(
  new Set([
    ...DEFAULT_CATEGORIES.filter((c) => INSTRUMENTS.some((i) => i.category === c)),
    ...INSTRUMENTS.map((i) => i.category),
  ]),
);

export function getInstrumentDefinition(id: string): InstrumentDefinition {
  return instrumentMap.get(id) ?? INSTRUMENTS[0];
}

export function scheduleInstrumentNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  instrumentId: InstrumentId,
  midi: number,
  startTime: number,
  durationSec: number,
  velocity: number,
  referencePitchHz = 440,
): void {
  const mod = instrumentMap.get(instrumentId) ?? instrumentModules[0];
  if (!mod) return;
  const freq = midiToFreq(midi, referencePitchHz);
  const vel = Math.max(0.05, Math.min(1, velocity));
  const safeDur = Math.max(0.04, durationSec);

  if (
    sampleEngine.scheduleSampledNote({
      ctx,
      destination,
      instrumentId: mod.id,
      midi,
      referencePitchHz,
      startTime,
      durationSec: safeDur,
      velocity: vel,
    })
  ) {
    return;
  }

  mod.scheduleNote({
    ctx,
    destination,
    midi,
    freq,
    referencePitchHz,
    startTime,
    durationSec: safeDur,
    velocity: vel,
  });
}
