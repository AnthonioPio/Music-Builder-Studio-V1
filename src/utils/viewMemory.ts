import type {
  InstrumentSubView,
  MixerSubView,
  MixerTool,
  SelectSubMode,
  TimelineTool,
} from '../types/music';
import type { HandPositionMode } from './guitarErgonomics';
import type { AccidentalChoice, ClefMode, NoteDurationValue } from './musicNotation';

export interface TimelineViewMemory {
  beatWidth: number;
  scrollX: number;
  scrollY: number;
  snapStep: number;
  followPlayhead: boolean;
  activeTool: TimelineTool;
  selectSubMode: SelectSubMode;
  columnSelectMode: boolean;
  inspectorOpen: boolean;
  selectedColRange: { startBeat: number; endBeat: number } | null;
  volumeCollapsed: boolean;
  volumeTab: 'layers' | 'section' | 'speed';
  volumeTool: 'select' | 'add' | 'pan' | 'zoom';
  chordKeyRoot?: number;
  chordScaleId?: string;
  selectedChordId?: string | null;
  chordInversion?: number;
}

export interface LayersSectionsViewMemory {
  scrollTop: number;
  mobilePanel: 'layers' | 'sections';
  assignBarInput: number;
  assignSectionId: string;
}

export interface MusicSheetViewMemory {
  scrollTop: number;
  defaultClefMode: ClefMode;
  layerClefOverrides: Record<string, ClefMode | 'inherit'>;
  keyFifths: number;
  selectedSheetLayerId: string;
  paperTheme: 'paper' | 'dark';
  tool: 'select' | 'insert' | 'erase';
  insertDuration: NoteDurationValue;
  accidentalChoice: AccidentalChoice;
  barsPerRowOverride: number | 'auto';
  followCurrentNote: boolean;
}

export interface ToneMixerViewMemory {
  pan: { x: number; y: number };
  zoom: number;
  snapToGrid: boolean;
  activeTool: MixerTool;
  selectSubMode: SelectSubMode;
  paletteOpen: boolean;
  inspectorOpen: boolean;
}

export interface VolumeMixerViewMemory {
  scrollTop: number;
  subView: 'overview' | 'layerGraph' | 'sectionGraph';
  selectedLayerId: string;
  selectedSectionId: string;
}

export interface PianoViewMemory {
  fallWindowSec: number;
  rangePreset: 'auto' | '3oct' | '4oct' | '5oct' | '6oct' | '7oct';
  layerFilterId: string;
  showNoteLabels: boolean;
  showSections: boolean;
}

export interface GuitarViewMemory {
  tuningId: 'standard' | 'dropD' | 'eb' | 'openG' | 'dadgad' | 'seven';
  capo: number;
  fretCount: number;
  userEditedFrets: boolean;
  voicingMode: 'smart' | 'all';
  positionMode: HandPositionMode;
  manualAnchorFret: number | null;
  selectedLayerId: string;
  showNoteLabels: boolean;
  showUpcoming: boolean;
}

export interface ProjectViewsMemory {
  timeline?: TimelineViewMemory;
  layers?: LayersSectionsViewMemory;
  sheet?: MusicSheetViewMemory;
  mixer?: ToneMixerViewMemory;
  volume?: VolumeMixerViewMemory;
  piano?: PianoViewMemory;
  guitar?: GuitarViewMemory;
  instrumentSubView?: InstrumentSubView;
  mixerSubView?: MixerSubView;
}

const memoryByProject = new Map<string, ProjectViewsMemory>();

export function getProjectViewMemory(projectId: string): ProjectViewsMemory {
  let entry = memoryByProject.get(projectId);
  if (!entry) {
    entry = {};
    memoryByProject.set(projectId, entry);
  }
  return entry;
}

export function setProjectViewMemory<K extends keyof ProjectViewsMemory>(
  projectId: string,
  viewKey: K,
  value: NonNullable<ProjectViewsMemory[K]>,
): void {
  const entry = getProjectViewMemory(projectId);
  entry[viewKey] = value;
}
