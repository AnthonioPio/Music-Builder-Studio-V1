import type {
  EffectDefinition,
  EffectId,
  EffectParamValues,
  InstrumentCategory,
  InstrumentDefinition,
  Layer,
  LayerEffectsMap,
  ProjectData,
} from '../types/music';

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

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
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

export const INSTRUMENT_CATEGORIES: InstrumentCategory[] = [
  'Keyboard',
  'Strings',
  'Wind & Brass',
  'Electronic Instruments',
];

export const INSTRUMENTS: InstrumentDefinition[] = [
  // Keyboard
  { id: 'piano', name: 'Piano', category: 'Keyboard', description: 'Acoustic concert grand piano with warm hammer partials.' },
  { id: 'electric_piano', name: 'Electric Piano', category: 'Keyboard', description: 'Classic tine FM electric piano with bell overtone.' },
  { id: 'synthesizer', name: 'Synthesizer', category: 'Keyboard', description: 'Analog polyphonic dual-oscillator keyboard synth.' },
  { id: 'organ', name: 'Organ', category: 'Keyboard', description: 'Tonewheel drawbar organ with harmonic stops.' },

  // Strings
  { id: 'acoustic_guitar', name: 'Acoustic Guitar', category: 'Strings', description: 'Steel-string acoustic pluck with wooden body resonance.' },
  { id: 'electric_guitar', name: 'Electric Guitar', category: 'Strings', description: 'Clean magnetic pickup electric guitar tone.' },
  { id: 'bass_guitar', name: 'Bass Guitar', category: 'Strings', description: 'Fingerstyle electric bass with deep low-end punch.' },
  { id: 'violin', name: 'Violin', category: 'Strings', description: 'Bowed solo violin with expressive vibrato.' },
  { id: 'cello', name: 'Cello', category: 'Strings', description: 'Warm orchestral cello with rich lower formants.' },
  { id: 'harp', name: 'Harp', category: 'Strings', description: 'Concert pedal harp with delicate shimmering decay.' },

  // Wind & Brass
  { id: 'flute', name: 'Flute', category: 'Wind & Brass', description: 'Concert silver flute with airy chiff transient.' },
  { id: 'saxophone', name: 'Saxophone', category: 'Wind & Brass', description: 'Warm brassy alto saxophone with reed timbre.' },
  { id: 'trumpet', name: 'Trumpet', category: 'Wind & Brass', description: 'Bright orchestral trumpet with crisp brass attack.' },
  { id: 'trombone', name: 'Trombone', category: 'Wind & Brass', description: 'Rich tenor trombone with smooth brass resonance.' },
  { id: 'clarinet', name: 'Clarinet', category: 'Wind & Brass', description: 'Woodwind clarinet emphasizing hollow odd harmonics.' },
  { id: 'oboe', name: 'Oboe', category: 'Wind & Brass', description: 'Expressive double-reed oboe with focused nasal core.' },

  // Electronic Instruments
  { id: 'synth_lead', name: 'Synth Lead', category: 'Electronic Instruments', description: 'Focused unison mono/poly lead synthesizer.' },
  { id: 'synth_pad', name: 'Synth Pad', category: 'Electronic Instruments', description: 'Lush evolving atmospheric pad with slow swell.' },
  { id: 'synth_bass', name: 'Synth Bass', category: 'Electronic Instruments', description: 'Punchy resonant analog sub-bass synthesizer.' },
  { id: 'pluck_synth', name: 'Pluck Synth', category: 'Electronic Instruments', description: 'Snappy transient lowpass-plucked electronic voice.' },
  { id: 'arpeggiator', name: 'Arpeggiator', category: 'Electronic Instruments', description: 'Stepped harmonic arpeggiator pattern generator.' },
  { id: 'sampler', name: 'Sampler', category: 'Electronic Instruments', description: 'Multi-harmonic pitched mallet and acoustic sampler.' },
  { id: 'drum_sampler', name: 'Drum Sampler', category: 'Electronic Instruments', description: 'Percussion kit mapped chromatically across keys.' },
];

export const EFFECTS: EffectDefinition[] = [
  {
    id: 'none',
    name: 'No Effect',
    description: 'Pure uncolored signal path (grand piano natural response).',
    params: [
      { key: 'bypass', label: 'Pure Direct Signal', type: 'checkbox', defaultValue: true },
      { key: 'outputGain', label: 'Output Gain', type: 'slider', min: 0.2, max: 1.5, step: 0.05, unit: 'x', defaultValue: 1 },
    ],
  },
  {
    id: 'eq',
    name: 'EQ',
    description: 'Three-band parametric equalizer for low, mid, and air shaping.',
    params: [
      { key: 'lowGain', label: 'Low Gain', type: 'slider', min: -18, max: 18, step: 0.5, unit: 'dB', defaultValue: 2 },
      { key: 'midFreq', label: 'Mid Freq', type: 'slider', min: 250, max: 4000, step: 10, unit: 'Hz', defaultValue: 1000 },
      { key: 'midGain', label: 'Mid Gain', type: 'slider', min: -18, max: 18, step: 0.5, unit: 'dB', defaultValue: 0 },
      { key: 'highGain', label: 'High Gain', type: 'slider', min: -18, max: 18, step: 0.5, unit: 'dB', defaultValue: 2.5 },
      { key: 'warmth', label: 'Warm Curve', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'compressor',
    name: 'Compressor',
    description: 'Dynamic range control with threshold, ratio, and envelope.',
    params: [
      { key: 'threshold', label: 'Threshold', type: 'slider', min: -60, max: 0, step: 1, unit: 'dB', defaultValue: -20 },
      { key: 'ratio', label: 'Ratio', type: 'slider', min: 1, max: 20, step: 0.5, unit: ':1', defaultValue: 4 },
      { key: 'attack', label: 'Attack', type: 'slider', min: 0.001, max: 0.2, step: 0.001, unit: 's', defaultValue: 0.01 },
      { key: 'release', label: 'Release', type: 'slider', min: 0.02, max: 1, step: 0.01, unit: 's', defaultValue: 0.25 },
      { key: 'makeup', label: 'Auto Makeup', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'reverb',
    name: 'Reverb',
    description: 'Concert hall acoustic space impulse convolution.',
    params: [
      { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.35 },
      { key: 'decay', label: 'Decay Time', type: 'slider', min: 0.3, max: 6, step: 0.1, unit: 's', defaultValue: 2.2 },
      { key: 'damp', label: 'High Damp', type: 'slider', min: 800, max: 12000, step: 100, unit: 'Hz', defaultValue: 5500 },
      { key: 'preDelay', label: 'Pre-Delay', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'delay',
    name: 'Delay',
    description: 'Echo delay line with feedback and tone damping.',
    params: [
      { key: 'time', label: 'Delay Time', type: 'slider', min: 0.05, max: 1.2, step: 0.01, unit: 's', defaultValue: 0.32 },
      { key: 'feedback', label: 'Feedback', type: 'slider', min: 0, max: 0.85, step: 0.01, unit: 'x', defaultValue: 0.38 },
      { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.3 },
      { key: 'pingPong', label: 'Damped Tone', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'saturation',
    name: 'Saturation',
    description: 'Warm analog tape harmonic saturation.',
    params: [
      { key: 'drive', label: 'Tape Drive', type: 'slider', min: 0, max: 100, step: 1, unit: '%', defaultValue: 35 },
      { key: 'tone', label: 'Warm Tone', type: 'slider', min: 1500, max: 14000, step: 100, unit: 'Hz', defaultValue: 7500 },
      { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.7 },
      { key: 'softClip', label: 'Soft Clip', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'distortion',
    name: 'Distortion',
    description: 'Aggressive overdrive wave-shaping with tone control.',
    params: [
      { key: 'drive', label: 'Overdrive', type: 'slider', min: 1, max: 100, step: 1, unit: '%', defaultValue: 55 },
      { key: 'tone', label: 'Filter Cutoff', type: 'slider', min: 800, max: 10000, step: 100, unit: 'Hz', defaultValue: 4200 },
      { key: 'level', label: 'Output Level', type: 'slider', min: 0.1, max: 1, step: 0.05, unit: 'x', defaultValue: 0.65 },
      { key: 'hardClip', label: 'Asymmetric Clip', type: 'checkbox', defaultValue: false },
    ],
  },
  {
    id: 'limiter',
    name: 'Limiter',
    description: 'Brickwall peak limiter preventing digital clipping.',
    params: [
      { key: 'ceiling', label: 'Ceiling', type: 'slider', min: -18, max: -0.1, step: 0.1, unit: 'dB', defaultValue: -1 },
      { key: 'release', label: 'Release', type: 'slider', min: 0.01, max: 0.5, step: 0.01, unit: 's', defaultValue: 0.08 },
      { key: 'lookahead', label: 'Fast Attack', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'gate',
    name: 'Gate',
    description: 'Dynamic noise gate attenuating signals below threshold.',
    params: [
      { key: 'threshold', label: 'Threshold', type: 'slider', min: -70, max: -5, step: 1, unit: 'dB', defaultValue: -42 },
      { key: 'tightness', label: 'Tightness', type: 'slider', min: 0, max: 1, step: 0.05, unit: 'x', defaultValue: 0.6 },
      { key: 'softKnee', label: 'Smooth Release', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'chorus',
    name: 'Chorus',
    description: 'Detuned multi-voice stereo modulation for lush width.',
    params: [
      { key: 'rate', label: 'LFO Rate', type: 'slider', min: 0.1, max: 8, step: 0.1, unit: 'Hz', defaultValue: 1.4 },
      { key: 'depth', label: 'Depth', type: 'slider', min: 0, max: 0.02, step: 0.0005, unit: 's', defaultValue: 0.006 },
      { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.45 },
      { key: 'stereo', label: 'Stereo Spread', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'flanger',
    name: 'Flanger',
    description: 'Sweeping comb-filter jet resonance modulation.',
    params: [
      { key: 'rate', label: 'Sweep Rate', type: 'slider', min: 0.05, max: 5, step: 0.05, unit: 'Hz', defaultValue: 0.45 },
      { key: 'depth', label: 'Sweep Depth', type: 'slider', min: 0.0005, max: 0.01, step: 0.0005, unit: 's', defaultValue: 0.003 },
      { key: 'feedback', label: 'Resonance', type: 'slider', min: 0, max: 0.85, step: 0.01, unit: 'x', defaultValue: 0.55 },
      { key: 'invert', label: 'Invert Phase', type: 'checkbox', defaultValue: false },
    ],
  },
  {
    id: 'phaser',
    name: 'Phaser',
    description: 'Cascaded all-pass notch sweep animation.',
    params: [
      { key: 'rate', label: 'LFO Rate', type: 'slider', min: 0.1, max: 6, step: 0.1, unit: 'Hz', defaultValue: 0.8 },
      { key: 'baseFreq', label: 'Center Freq', type: 'slider', min: 200, max: 3500, step: 25, unit: 'Hz', defaultValue: 900 },
      { key: 'q', label: 'Notch Q', type: 'slider', min: 0.5, max: 10, step: 0.2, unit: 'Q', defaultValue: 3.5 },
      { key: 'stages4', label: '4-Stage Sweep', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'tremolo',
    name: 'Tremolo',
    description: 'Rhythmic cyclic amplitude modulation.',
    params: [
      { key: 'rate', label: 'Rate', type: 'slider', min: 0.5, max: 16, step: 0.25, unit: 'Hz', defaultValue: 5.5 },
      { key: 'depth', label: 'Depth', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.65 },
      { key: 'smooth', label: 'Sine Shape', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'vibrato',
    name: 'Vibrato',
    description: 'Expressive pitch modulation via modulated delay.',
    params: [
      { key: 'rate', label: 'Rate', type: 'slider', min: 1, max: 12, step: 0.2, unit: 'Hz', defaultValue: 5.2 },
      { key: 'depth', label: 'Pitch Depth', type: 'slider', min: 0.0002, max: 0.006, step: 0.0002, unit: 's', defaultValue: 0.0018 },
      { key: 'gentle', label: 'Smooth Onset', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'stereoImager',
    name: 'Stereo Imager',
    description: 'Mid/Side stereo width and pan balance processor.',
    params: [
      { key: 'width', label: 'Stereo Width', type: 'slider', min: 0, max: 2, step: 0.05, unit: 'x', defaultValue: 1.35 },
      { key: 'pan', label: 'Pan Balance', type: 'slider', min: -1, max: 1, step: 0.05, unit: '', defaultValue: 0 },
      { key: 'monoBass', label: 'Focus Center', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'deEsser',
    name: 'De-esser',
    description: 'Targeted sibilance & harshness attenuation (4–9 kHz).',
    params: [
      { key: 'freq', label: 'Target Freq', type: 'slider', min: 3000, max: 10000, step: 100, unit: 'Hz', defaultValue: 6200 },
      { key: 'reduction', label: 'Reduction', type: 'slider', min: 0, max: 18, step: 0.5, unit: 'dB', defaultValue: 6 },
      { key: 'wideband', label: 'Smooth Shelf', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'filter',
    name: 'Filter',
    description: 'Resonant multi-mode frequency filter.',
    params: [
      { key: 'cutoff', label: 'Cutoff Freq', type: 'slider', min: 80, max: 16000, step: 20, unit: 'Hz', defaultValue: 2600 },
      { key: 'resonance', label: 'Resonance Q', type: 'slider', min: 0.2, max: 16, step: 0.2, unit: 'Q', defaultValue: 2.2 },
      { key: 'highpass', label: 'Highpass Mode', type: 'checkbox', defaultValue: false },
    ],
  },
  {
    id: 'pitchShifter',
    name: 'Pitch Shifter',
    description: 'Harmonic interval pitch-shift & octave blend.',
    params: [
      { key: 'semitones', label: 'Semitones', type: 'slider', min: -12, max: 12, step: 1, unit: 'st', defaultValue: 7 },
      { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.45 },
      { key: 'preserveDry', label: 'Blend Dry', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'transientShaper',
    name: 'Transient Shaper',
    description: 'Sculpts note attack snap and sustain body.',
    params: [
      { key: 'attack', label: 'Attack Snap', type: 'slider', min: -12, max: 12, step: 0.5, unit: 'dB', defaultValue: 4 },
      { key: 'sustain', label: 'Body Presence', type: 'slider', min: -12, max: 12, step: 0.5, unit: 'dB', defaultValue: 0 },
      { key: 'punchy', label: 'Fast Transient', type: 'checkbox', defaultValue: true },
    ],
  },
  {
    id: 'bitcrusher',
    name: 'Bitcrusher',
    description: 'Lo-fi digital bit-depth & resolution reduction.',
    params: [
      { key: 'bits', label: 'Bit Depth', type: 'slider', min: 2, max: 16, step: 1, unit: 'bit', defaultValue: 6 },
      { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.65 },
      { key: 'antiAlias', label: 'Warm Lowpass', type: 'checkbox', defaultValue: true },
    ],
  },
];

export function createDefaultLayerEffects(): LayerEffectsMap {
  const map = { custom: {} } as LayerEffectsMap;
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
    instrumentId: overrides?.instrumentId ?? 'piano',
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
      { id: 'sec_intro', name: 'Intro', barFrom: 1, barTo: 4, color: SECTION_COLORS[0] },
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

export function getEffectDefinition(id: EffectId): EffectDefinition {
  if (id === 'custom') {
    return {
      id: 'custom',
      name: 'Custom Tone Effect',
      description: 'User-mixed tone processor saved from Tone Mixer.',
      params: [],
    };
  }
  return EFFECTS.find((e) => e.id === id) ?? EFFECTS[0];
}

export function getInstrumentDefinition(id: string): InstrumentDefinition {
  return INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0];
}
