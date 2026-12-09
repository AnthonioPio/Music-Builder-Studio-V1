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
  double_bass: {
    packKey: 'studio_contrabass',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/contrabass/',
    notes: ['G1', 'As1', 'Fs1', 'C2', 'D2', 'E2', 'Fs2', 'Gs2', 'A2', 'Cs3', 'E3', 'Gs3', 'B3'],
  },
  bassoon: {
    packKey: 'studio_bassoon',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/bassoon/',
    notes: ['G2', 'A2', 'C3', 'G3', 'A3', 'C4', 'E4', 'G4', 'A4', 'C5'],
  },
  french_horn: {
    packKey: 'studio_french_horn',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/french-horn/',
    notes: ['A1', 'C2', 'Ds2', 'G2', 'A3', 'D3', 'F3', 'C4', 'D5', 'F5'],
  },
  tuba: {
    packKey: 'studio_tuba',
    baseUrl: 'https://nbrosowsky.github.io/tonejs-instruments/samples/tuba/',
    notes: ['F1', 'As1', 'Ds2', 'F2', 'As2', 'D3', 'F3', 'As3', 'D4'],
  },
  xylophone: {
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
  // Strings additions
  viola: {
    soundfontName: 'viola',
    sustainLoop: true,
    releaseSec: 0.21,
    gainScale: 0.64,
    velocityBrightness: true,
  },
  double_bass: {
    soundfontName: 'contrabass',
    sustainLoop: true,
    releaseSec: 0.24,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  banjo: {
    soundfontName: 'banjo',
    sustainLoop: false,
    releaseSec: 0.3,
    gainScale: 0.7,
    velocityBrightness: true,
  },
  sitar: {
    soundfontName: 'sitar',
    sustainLoop: false,
    releaseSec: 0.42,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  koto: {
    soundfontName: 'koto',
    sustainLoop: false,
    releaseSec: 0.36,
    gainScale: 0.7,
    velocityBrightness: true,
  },
  // Woodwinds & Brass additions
  piccolo: {
    soundfontName: 'piccolo',
    sustainLoop: true,
    releaseSec: 0.14,
    gainScale: 0.56,
    velocityBrightness: true,
  },
  recorder: {
    soundfontName: 'recorder',
    sustainLoop: true,
    releaseSec: 0.15,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  pan_flute: {
    soundfontName: 'pan_flute',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  ocarina: {
    soundfontName: 'ocarina',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  shakuhachi: {
    soundfontName: 'shakuhachi',
    sustainLoop: true,
    releaseSec: 0.22,
    gainScale: 0.64,
    velocityBrightness: true,
  },
  soprano_saxophone: {
    soundfontName: 'soprano_sax',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  tenor_saxophone: {
    soundfontName: 'tenor_sax',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.64,
    velocityBrightness: true,
  },
  baritone_saxophone: {
    soundfontName: 'baritone_sax',
    sustainLoop: true,
    releaseSec: 0.2,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  english_horn: {
    soundfontName: 'english_horn',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  bassoon: {
    soundfontName: 'bassoon',
    sustainLoop: true,
    releaseSec: 0.19,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  bagpipes: {
    soundfontName: 'bagpipe',
    sustainLoop: true,
    releaseSec: 0.14,
    gainScale: 0.54,
    velocityBrightness: false,
  },
  french_horn: {
    soundfontName: 'french_horn',
    sustainLoop: true,
    releaseSec: 0.22,
    gainScale: 0.64,
    velocityBrightness: true,
  },
  tuba: {
    soundfontName: 'tuba',
    sustainLoop: true,
    releaseSec: 0.22,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  // Percussion additions
  timpani: {
    soundfontName: 'timpani',
    sustainLoop: false,
    releaseSec: 0.6,
    gainScale: 0.78,
    velocityBrightness: true,
  },
  xylophone: {
    soundfontName: 'xylophone',
    sustainLoop: false,
    releaseSec: 0.34,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  marimba: {
    soundfontName: 'marimba',
    sustainLoop: false,
    releaseSec: 0.4,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  vibraphone: {
    soundfontName: 'vibraphone',
    sustainLoop: false,
    releaseSec: 0.52,
    gainScale: 0.7,
    velocityBrightness: true,
  },
  glockenspiel: {
    soundfontName: 'glockenspiel',
    sustainLoop: false,
    releaseSec: 0.5,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  tubular_bells: {
    soundfontName: 'tubular_bells',
    sustainLoop: false,
    releaseSec: 0.85,
    gainScale: 0.7,
    velocityBrightness: true,
  },
  steelpan: {
    soundfontName: 'steel_drums',
    sustainLoop: false,
    releaseSec: 0.38,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  kalimba: {
    soundfontName: 'kalimba',
    sustainLoop: false,
    releaseSec: 0.36,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  // Keyboard additions
  digital_piano: {
    soundfontName: 'electric_piano_2',
    sustainLoop: false,
    releaseSec: 0.38,
    gainScale: 0.7,
    velocityBrightness: true,
  },
  harpsichord: {
    soundfontName: 'harpsichord',
    sustainLoop: false,
    releaseSec: 0.25,
    gainScale: 0.64,
    velocityBrightness: true,
  },
  pipe_organ: {
    soundfontName: 'church_organ',
    sustainLoop: true,
    releaseSec: 0.24,
    gainScale: 0.62,
    velocityBrightness: false,
  },
  accordion: {
    soundfontName: 'accordion',
    sustainLoop: true,
    releaseSec: 0.14,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  celesta: {
    soundfontName: 'celesta',
    sustainLoop: false,
    releaseSec: 0.45,
    gainScale: 0.66,
    velocityBrightness: true,
  },
  upright_piano: {
    soundfontName: 'bright_acoustic_piano',
    sustainLoop: false,
    releaseSec: 0.36,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  honkytonk_piano: {
    soundfontName: 'honkytonk_piano',
    sustainLoop: false,
    releaseSec: 0.35,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  electric_grand_piano: {
    soundfontName: 'electric_grand_piano',
    sustainLoop: false,
    releaseSec: 0.36,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  clavinet: {
    soundfontName: 'clavinet',
    sustainLoop: false,
    releaseSec: 0.22,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  electric_organ: {
    soundfontName: 'percussive_organ',
    sustainLoop: true,
    releaseSec: 0.14,
    gainScale: 0.58,
    velocityBrightness: false,
  },
  rock_organ: {
    soundfontName: 'rock_organ',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.58,
    velocityBrightness: false,
  },
  harmonium: {
    soundfontName: 'reed_organ',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.6,
    velocityBrightness: false,
  },
  bandoneon: {
    soundfontName: 'tango_accordion',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  // Extended Strings
  nylon_guitar: {
    soundfontName: 'acoustic_guitar_nylon',
    sustainLoop: false,
    releaseSec: 0.36,
    gainScale: 0.74,
    velocityBrightness: true,
  },
  jazz_guitar: {
    soundfontName: 'electric_guitar_jazz',
    sustainLoop: false,
    releaseSec: 0.32,
    gainScale: 0.7,
    velocityBrightness: true,
  },
  muted_guitar: {
    soundfontName: 'electric_guitar_muted',
    sustainLoop: false,
    releaseSec: 0.18,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  overdriven_guitar: {
    soundfontName: 'overdriven_guitar',
    sustainLoop: true,
    releaseSec: 0.24,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  distortion_guitar: {
    soundfontName: 'distortion_guitar',
    sustainLoop: true,
    releaseSec: 0.26,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  guitar_harmonics: {
    soundfontName: 'guitar_harmonics',
    sustainLoop: false,
    releaseSec: 0.42,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  acoustic_bass: {
    soundfontName: 'acoustic_bass',
    sustainLoop: false,
    releaseSec: 0.26,
    gainScale: 0.76,
    velocityBrightness: true,
  },
  pick_bass: {
    soundfontName: 'electric_bass_pick',
    sustainLoop: false,
    releaseSec: 0.22,
    gainScale: 0.76,
    velocityBrightness: true,
  },
  fretless_bass: {
    soundfontName: 'fretless_bass',
    sustainLoop: true,
    releaseSec: 0.24,
    gainScale: 0.74,
    velocityBrightness: true,
  },
  slap_bass: {
    soundfontName: 'slap_bass_1',
    sustainLoop: false,
    releaseSec: 0.2,
    gainScale: 0.74,
    velocityBrightness: true,
  },
  string_ensemble: {
    soundfontName: 'string_ensemble_1',
    sustainLoop: true,
    releaseSec: 0.32,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  slow_strings: {
    soundfontName: 'string_ensemble_2',
    sustainLoop: true,
    releaseSec: 0.42,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  tremolo_strings: {
    soundfontName: 'tremolo_strings',
    sustainLoop: true,
    releaseSec: 0.25,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  pizzicato_strings: {
    soundfontName: 'pizzicato_strings',
    sustainLoop: false,
    releaseSec: 0.26,
    gainScale: 0.74,
    velocityBrightness: true,
  },
  fiddle: {
    soundfontName: 'fiddle',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.64,
    velocityBrightness: true,
  },
  dulcimer: {
    soundfontName: 'dulcimer',
    sustainLoop: false,
    releaseSec: 0.4,
    gainScale: 0.7,
    velocityBrightness: true,
  },
  shamisen: {
    soundfontName: 'shamisen',
    sustainLoop: false,
    releaseSec: 0.3,
    gainScale: 0.7,
    velocityBrightness: true,
  },
  // Extended Woodwinds & Brass
  harmonica: {
    soundfontName: 'harmonica',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  blown_bottle: {
    soundfontName: 'blown_bottle',
    sustainLoop: true,
    releaseSec: 0.22,
    gainScale: 0.64,
    velocityBrightness: true,
  },
  whistle: {
    soundfontName: 'whistle',
    sustainLoop: true,
    releaseSec: 0.15,
    gainScale: 0.54,
    velocityBrightness: true,
  },
  shanai: {
    soundfontName: 'shanai',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  muted_trumpet: {
    soundfontName: 'muted_trumpet',
    sustainLoop: true,
    releaseSec: 0.15,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  brass_section: {
    soundfontName: 'brass_section',
    sustainLoop: true,
    releaseSec: 0.2,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  // Extended Percussion
  music_box: {
    soundfontName: 'music_box',
    sustainLoop: false,
    releaseSec: 0.45,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  tinkle_bell: {
    soundfontName: 'tinkle_bell',
    sustainLoop: false,
    releaseSec: 0.42,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  agogo: {
    soundfontName: 'agogo',
    sustainLoop: false,
    releaseSec: 0.3,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  woodblock: {
    soundfontName: 'woodblock',
    sustainLoop: false,
    releaseSec: 0.2,
    gainScale: 0.72,
    velocityBrightness: true,
  },
  taiko_drum: {
    soundfontName: 'taiko_drum',
    sustainLoop: false,
    releaseSec: 0.55,
    gainScale: 0.78,
    velocityBrightness: true,
  },
  melodic_tom: {
    soundfontName: 'melodic_tom',
    sustainLoop: false,
    releaseSec: 0.4,
    gainScale: 0.74,
    velocityBrightness: true,
  },
  reverse_cymbal: {
    soundfontName: 'reverse_cymbal',
    sustainLoop: false,
    releaseSec: 0.55,
    gainScale: 0.65,
    velocityBrightness: true,
  },
  // Vocals & Ensemble
  choir_aahs: {
    soundfontName: 'choir_aahs',
    sustainLoop: true,
    releaseSec: 0.35,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  voice_oohs: {
    soundfontName: 'voice_oohs',
    sustainLoop: true,
    releaseSec: 0.32,
    gainScale: 0.62,
    velocityBrightness: true,
  },
  synth_voice: {
    soundfontName: 'synth_voice',
    sustainLoop: true,
    releaseSec: 0.3,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  orchestra_hit: {
    soundfontName: 'orchestra_hit',
    sustainLoop: false,
    releaseSec: 0.38,
    gainScale: 0.66,
    velocityBrightness: true,
  },
  // Extended Electronic Instruments
  square_lead: {
    soundfontName: 'lead_1_square',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.54,
    velocityBrightness: true,
  },
  calliope_lead: {
    soundfontName: 'lead_3_calliope',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.56,
    velocityBrightness: true,
  },
  chiffer_lead: {
    soundfontName: 'lead_4_chiff',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  charang_lead: {
    soundfontName: 'lead_5_charang',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  fifth_lead: {
    soundfontName: 'lead_7_fifths',
    sustainLoop: true,
    releaseSec: 0.2,
    gainScale: 0.56,
    velocityBrightness: true,
  },
  bass_lead: {
    soundfontName: 'lead_8_bass_lead',
    sustainLoop: true,
    releaseSec: 0.18,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  new_age_pad: {
    soundfontName: 'pad_1_new_age',
    sustainLoop: true,
    releaseSec: 0.5,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  choir_pad: {
    soundfontName: 'pad_4_choir',
    sustainLoop: true,
    releaseSec: 0.52,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  bowed_pad: {
    soundfontName: 'pad_5_bowed',
    sustainLoop: true,
    releaseSec: 0.55,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  metallic_pad: {
    soundfontName: 'pad_6_metallic',
    sustainLoop: true,
    releaseSec: 0.48,
    gainScale: 0.56,
    velocityBrightness: true,
  },
  halo_pad: {
    soundfontName: 'pad_7_halo',
    sustainLoop: true,
    releaseSec: 0.55,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  sweep_pad: {
    soundfontName: 'pad_8_sweep',
    sustainLoop: true,
    releaseSec: 0.52,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  synth_bass_2: {
    soundfontName: 'synth_bass_2',
    sustainLoop: true,
    releaseSec: 0.16,
    gainScale: 0.68,
    velocityBrightness: true,
  },
  synth_brass: {
    soundfontName: 'synth_brass_1',
    sustainLoop: true,
    releaseSec: 0.22,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  synth_strings: {
    soundfontName: 'synth_strings_1',
    sustainLoop: true,
    releaseSec: 0.34,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  synth_drum: {
    soundfontName: 'synth_drum',
    sustainLoop: false,
    releaseSec: 0.35,
    gainScale: 0.74,
    velocityBrightness: true,
  },
  fx_rain: {
    soundfontName: 'fx_1_rain',
    sustainLoop: false,
    releaseSec: 0.5,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  fx_atmosphere: {
    soundfontName: 'fx_4_atmosphere',
    sustainLoop: true,
    releaseSec: 0.48,
    gainScale: 0.58,
    velocityBrightness: true,
  },
  fx_brightness: {
    soundfontName: 'fx_5_brightness',
    sustainLoop: false,
    releaseSec: 0.45,
    gainScale: 0.6,
    velocityBrightness: true,
  },
  fx_scifi: {
    soundfontName: 'fx_8_scifi',
    sustainLoop: false,
    releaseSec: 0.42,
    gainScale: 0.58,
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
