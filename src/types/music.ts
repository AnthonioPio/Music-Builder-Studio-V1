export type ViewMode = 'timeline' | 'sheet' | 'mixer';

export type TimelineTool = 'draw' | 'move' | 'erase' | 'select' | 'pan';

export type SelectSubMode = 'replace' | 'add' | 'subtract';

export type InstrumentCategory =
  | 'Keyboard'
  | 'Strings'
  | 'Wind & Brass'
  | 'Electronic Instruments';

export type InstrumentId =
  | 'piano'
  | 'electric_piano'
  | 'synthesizer'
  | 'organ'
  | 'acoustic_guitar'
  | 'electric_guitar'
  | 'bass_guitar'
  | 'violin'
  | 'cello'
  | 'harp'
  | 'flute'
  | 'saxophone'
  | 'trumpet'
  | 'trombone'
  | 'clarinet'
  | 'oboe'
  | 'synth_lead'
  | 'synth_pad'
  | 'synth_bass'
  | 'pluck_synth'
  | 'arpeggiator'
  | 'sampler'
  | 'drum_sampler';

export type EffectId =
  | 'none'
  | 'custom'
  | 'eq'
  | 'compressor'
  | 'reverb'
  | 'delay'
  | 'saturation'
  | 'distortion'
  | 'limiter'
  | 'gate'
  | 'chorus'
  | 'flanger'
  | 'phaser'
  | 'tremolo'
  | 'vibrato'
  | 'stereoImager'
  | 'deEsser'
  | 'filter'
  | 'pitchShifter'
  | 'transientShaper'
  | 'bitcrusher';

export interface EffectParamSchema {
  key: string;
  label: string;
  type: 'slider' | 'checkbox';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  defaultValue: number | boolean;
}

export interface EffectDefinition {
  id: EffectId;
  name: string;
  description: string;
  params: EffectParamSchema[];
}

export interface InstrumentDefinition {
  id: InstrumentId;
  name: string;
  category: InstrumentCategory;
  description: string;
}

export type EffectParamValues = Record<string, number | boolean>;

export type LayerEffectsMap = Record<EffectId, EffectParamValues>;

export interface NoteItem {
  id: string;
  midi: number;
  startBeat: number;
  duration: number;
  velocity: number;
  layerId: string;
}

export interface Layer {
  id: string;
  name: string;
  color: string;
  instrumentId: InstrumentId;
  effectId: EffectId;
  customEffectId?: string;
  effectEnabled: boolean;
  effectParams: LayerEffectsMap;
  volume: number;
  muted: boolean;
  hidden: boolean;
}

export interface Section {
  id: string;
  name: string;
  barFrom: number;
  barTo: number;
  color: string;
}

export interface BarFade {
  bar: number;
  fadeIn: boolean;
  fadeInBeats: number;
  fadeOut: boolean;
  fadeOutBeats: number;
}

export interface IsolationRange {
  enabled: boolean;
  pointABeat: number;
  pointBBeat: number;
}

export type MixerTool = 'select' | 'erase' | 'pan';

export type ToneGraphNodeType =
  | 'layerSource'
  | 'effect'
  | 'customEffect'
  | 'gain'
  | 'oscillator'
  | 'master';

export type OscillatorWave = 'sine' | 'triangle' | 'sawtooth' | 'square';

export interface ToneGraphNode {
  id: string;
  type: ToneGraphNodeType;
  label: string;
  x: number;
  y: number;
  enabled: boolean;
  // layerSource
  layerId?: string;
  // effect
  effectId?: EffectId;
  effectParams?: EffectParamValues;
  // customEffect
  customEffectId?: string;
  // gain
  gain?: number;
  pan?: number;
  // oscillator
  waveform?: OscillatorWave;
  frequency?: number;
}

export interface ToneGraphEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
}

export interface ToneGraph {
  nodes: ToneGraphNode[];
  edges: ToneGraphEdge[];
}

export interface CustomToneEffect {
  id: string;
  name: string;
  description?: string;
  nodes: ToneGraphNode[];
  edges: ToneGraphEdge[];
  inputNodeIds: string[];
  outputNodeIds: string[];
  createdAt: number;
}

export interface ProjectData {
  id: string;
  name: string;
  bars: number;
  bpm: number;
  beatsPerBar: number;
  notes: NoteItem[];
  layers: Layer[];
  sections: Section[];
  barFades: BarFade[];
  isolation: IsolationRange;
  masterVolume: number;
  toneGraph?: ToneGraph;
  customEffects?: CustomToneEffect[];
  updatedAt?: number;
}

export interface ExportableSongJson {
  id: string;
  name: string;
  bars: number;
  bpm: number;
  beatsPerBar: number;
  notes: NoteItem[];
  layers?: Layer[];
  sections?: Section[];
  barFades?: BarFade[];
  isolation?: IsolationRange;
  masterVolume?: number;
  toneGraph?: ToneGraph;
  customEffects?: CustomToneEffect[];
}
