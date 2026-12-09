export type InstrumentSubView = 'piano' | 'guitar';

export type MixerSubView = 'volume' | 'tone' | 'speed';

export type ViewMode = 'timeline' | 'layers' | 'sheet' | 'mixer' | 'instruments';

export type TimelineTool = 'draw' | 'chord' | 'move' | 'erase' | 'select' | 'pan';

export type SelectSubMode = 'replace' | 'add' | 'subtract';

export type InstrumentCategory = string;

export type InstrumentId = string;

export type EffectId = string;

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

export type LayerEffectsMap = Record<string, EffectParamValues>;

export interface LayerVolumePoint {
  id: string;
  beat: number;
  volume: number;
}

export interface SectionVolumePoint {
  id: string;
  progress: number;
  volume: number;
}

export interface SpeedPoint {
  id: string;
  beat: number;
  bpm: number;
}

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
  pan?: number;
  volumeEnvelope?: LayerVolumePoint[];
  muted: boolean;
  hidden: boolean;
  locked?: boolean;
  volumeLocked?: boolean;
}

export interface Section {
  id: string;
  name: string;
  barFrom: number;
  barTo: number;
  color: string;
  enabled?: boolean;
  skip?: boolean;
  hidden?: boolean;
  volume?: number;
  volumeEnvelope?: SectionVolumePoint[];
  locked?: boolean;
  volumeLocked?: boolean;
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
  pitchFrequency?: number;
  speedEnvelope?: SpeedPoint[];
  notes: NoteItem[];
  layers: Layer[];
  sections: Section[];
  isolation: IsolationRange;
  masterVolume: number;
  masterVolumeLocked?: boolean;
  masterMuted?: boolean;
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
  pitchFrequency?: number;
  speedEnvelope?: SpeedPoint[];
  notes: NoteItem[];
  layers?: Layer[];
  sections?: Section[];
  isolation?: IsolationRange;
  masterVolume?: number;
  masterVolumeLocked?: boolean;
  masterMuted?: boolean;
  toneGraph?: ToneGraph;
  customEffects?: CustomToneEffect[];
}
