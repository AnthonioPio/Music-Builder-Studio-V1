import type { InstrumentId } from '../../types/music';

export type SamplePackSource = 'StudioReal' | 'FluidR3_GM' | 'MusyngKite';
export type SoundEngineMode = SamplePackSource | 'synth';

export interface SoundfontInstrumentProfile {
  soundfontName: string;
  sustainLoop: boolean;
  releaseSec: number;
  gainScale: number;
  velocityBrightness: boolean;
}

export interface StudioSamplePackConfig {
  packKey: string;
  baseUrl: string;
  notes: string[];
}

export const STUDIO_SAMPLE_PACKS: Partial<Record<InstrumentId, StudioSamplePackConfig>> = {
  piano: {
    packKey: 'salamander_piano',
    baseUrl: 'https://tonejs.github.io/audio/salamander/',
    notes: [
      'A0', 'C1', 'Ds1', 'Fs1', 'A1', 'C2', 'Ds2', 'Fs2', 'A2', 'C3', 'Ds3', 'Fs3',
      'A3', 'C4', 'Ds4', 'Fs4', 'A4', 'C5', 'Ds5', 'Fs5', 'A5', 'C6', 'Ds6', 'Fs6',
      'A6', 'C7', 'Ds7', 'Fs7', 'A7', 'C8',
    ],
  },
  saxophone: {
    packKey: 'studio_saxophone',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/saxophone/',
    notes: ['Cs3', 'E3', 'G3', 'As3', 'Cs4', 'E4', 'G4', 'As4', 'C5', 'Ds5', 'F5', 'A5'],
  },
  clarinet: {
    packKey: 'studio_clarinet',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/clarinet/',
    notes: ['D3', 'F3', 'As3', 'D4', 'F4', 'As4', 'D5', 'F5', 'As5', 'D6', 'Fs6'],
  },
  flute: {
    packKey: 'studio_flute',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/flute/',
    notes: ['C4', 'E4', 'A4', 'C5', 'E5', 'A5', 'C6', 'E6', 'A6', 'C7'],
  },
  violin: {
    packKey: 'studio_violin',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/violin/',
    notes: ['A3', 'C4', 'E4', 'G4', 'A4', 'C5', 'E5', 'G5', 'A5', 'C6', 'E6', 'G6', 'A6', 'C7'],
  },
  cello: {
    packKey: 'studio_cello',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/cello/',
    notes: ['C2', 'E2', 'Gs2', 'C3', 'E3', 'Gs3', 'C4', 'E4', 'Gs4'],
  },
  harp: {
    packKey: 'studio_harp',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/harp/',
    notes: ['E1', 'B1', 'F2', 'C3', 'G3', 'D4', 'A4', 'C5', 'E5', 'B5', 'F6', 'D7'],
  },
  acoustic_guitar: {
    packKey: 'studio_guitar_acoustic',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/guitar-acoustic/',
    notes: ['E2', 'Gs2', 'C3', 'E3', 'Gs3', 'C4', 'E4', 'Gs4', 'C5'],
  },
  electric_guitar: {
    packKey: 'studio_guitar_electric',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/guitar-electric/',
    notes: ['E2', 'A2', 'C3', 'Fs3', 'A3', 'C4', 'Fs4', 'A4', 'C5', 'Fs5', 'A5', 'C6'],
  },
  bass_guitar: {
    packKey: 'studio_bass_electric',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/bass-electric/',
    notes: [
      'Cs1', 'E1', 'G1', 'As1', 'Cs2', 'E2', 'G2', 'As2',
      'Cs3', 'E3', 'G3', 'As3', 'Cs4', 'E4', 'G4', 'As4',
    ],
  },
  organ: {
    packKey: 'studio_organ',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/organ/',
    notes: ['C1', 'Fs1', 'C2', 'Fs2', 'C3', 'Fs3', 'C4', 'Fs4', 'C5', 'Fs5', 'C6'],
  },
  trumpet: {
    packKey: 'studio_trumpet',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/trumpet/',
    notes: ['F3', 'A3', 'C4', 'Ds4', 'G4', 'As4', 'D5', 'F5', 'A5', 'C6'],
  },
  trombone: {
    packKey: 'studio_trombone',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/trombone/',
    notes: ['As1', 'Ds2', 'Gs2', 'C3', 'F3', 'As3', 'D4'],
  },
  sampler: {
    packKey: 'studio_xylophone',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/xylophone/',
    notes: ['G4', 'C5', 'G5', 'C6', 'G6', 'C7', 'G7', 'C8'],
  },
};

export const SOUNDFONT_PROFILE_MAP: Record<InstrumentId, SoundfontInstrumentProfile | undefined> = {
  piano: {
    soundfontName: 'acoustic_grand_piano',
    sustainLoop: false,
    releaseSec: 0.42,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  electric_piano: {
    soundfontName: 'electric_piano_1',
    sustainLoop: false,
    releaseSec: 0.34,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  organ: {
    soundfontName: 'drawbar_organ',
    sustainLoop: true,
    releaseSec: 0.14,
    gainScale: 0.56,
    velocityBrightness: false,
  },
  synthesizer: {
    soundfontName: 'pad_3_polysynth',
    sustainLoop: true,
    releaseSec: 0.24,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  acoustic_guitar: {
    soundfontName: 'acoustic_guitar_steel',
    sustainLoop: false,
    releaseSec: 0.35,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  electric_guitar: {
    soundfontName: 'electric_guitar_clean',
    sustainLoop: false,
    releaseSec: 0.32,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  bass_guitar: {
    soundfontName: 'electric_bass_finger',
    sustainLoop: false,
    releaseSec: 0.2,
    gainScale: 0.78,
    velocityBrightness: true,
  },
  violin: {
    soundfontName: 'violin',
    sustainLoop: true,
    releaseSec: 0.2,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  cello: {
    soundfontName: 'cello',
    sustainLoop: true,
    releaseSec: 0.22,
    gainScale: 0.66,
    velocityBrightness: true,
  },
  harp: {
    soundfontName: 'orchestral_harp',
    sustainLoop: false,
    releaseSec: 0.52,
    gainScale: 0.74,
    velocityBrightness: true,
  },
  flute: {
    soundfontName: 'flute',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  clarinet: {
    soundfontName: 'clarinet',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  oboe: {
    soundfontName: 'oboe',
    sustainLoop: true,
    releaseSec: 0.15,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  saxophone: {
    soundfontName: 'alto_sax',
    sustainLoop: true,
    releaseSec: 0.17,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  trumpet: {
    soundfontName: 'trumpet',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  trombone: {
    soundfontName: 'trombone',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.64,
    velocityBrightness: true,
  },
  synth_lead: {
    soundfontName: 'lead_2_sawtooth',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.56,
    velocityBrightness: true,
  },
  synth_pad: {
    soundfontName: 'pad_2_warm',
    sustainLoop: true,
    releaseSec: 0.55,
    gainScale: 0.56,
    velocityBrightness: true,
  },
  synth_bass: {
    soundfontName: 'synth_bass_1',
    sustainLoop: true,
    releaseSec: 0.14,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  pluck_synth: {
    soundfontName: 'pizzicato_strings',
    sustainLoop: false,
    releaseSec: 0.28,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  sampler: {
    soundfontName: 'vibraphone',
    sustainLoop: false,
    releaseSec: 0.45,
    gainScale: 0.7,
    velocityBrightness: true,
  },
};

export function getSoundfontProfile(instrumentId: InstrumentId): SoundfontInstrumentProfile | null {
  return SOUNDFONT_PROFILE_MAP[instrumentId] ?? null;
}

export function getStudioPackConfig(instrumentId: InstrumentId): StudioSamplePackConfig | null {
  return STUDIO_SAMPLE_PACKS[instrumentId] ?? null;
}

export function getAllSampledInstrumentIds(): InstrumentId[] {
  return Object.keys(SOUNDFONT_PROFILE_MAP);
}

const NOTE_BASE_MAP: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export function noteNameToMidi(name: string): number | null {
  const normalized = name.trim().replace(/^([A-Ga-g])s(-?\d+)$/, '$1#$2');
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(normalized);
  if (!match) return null;
  const base = NOTE_BASE_MAP[match[1].toUpperCase()];
  if (base === undefined) return null;
  const acc = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const octave = parseInt(match[3], 10);
  if (Number.isNaN(octave)) return null;
  const midi = (octave + 1) * 12 + base + acc;
  if (midi < 0 || midi > 127) return null;
  return midi;
}
