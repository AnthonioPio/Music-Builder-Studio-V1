import type { InstrumentDefinition } from '../../types/music';

export interface InstrumentNoteContext {
  ctx: BaseAudioContext;
  destination: AudioNode;
  midi: number;
  freq: number;
  referencePitchHz?: number;
  startTime: number;
  durationSec: number;
  velocity: number;
}

export interface InstrumentModule extends InstrumentDefinition {
  order?: number;
  scheduleNote: (context: InstrumentNoteContext) => void;
}
