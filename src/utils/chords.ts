import { MAX_MIDI, MIN_MIDI } from '../constants/audioCatalog';

export interface KeyRootOption {
  pitchClass: number;
  label: string;
  shortName: string;
  preferFlats: boolean;
}

export interface ScaleDefinition {
  id: string;
  name: string;
  group: 'Diatonic' | 'Minor & Modes' | 'Pentatonic & Blues';
  intervals: number[];
}

export type ChordCategory =
  | 'Triads'
  | '7th Chords'
  | 'Suspended & Add'
  | '6th, 9th & Power';

export interface ChordOption {
  id: string;
  name: string;
  roman: string;
  degreeIndex: number;
  rootPitchClass: number;
  rootName: string;
  qualitySymbol: string;
  qualityLabel: string;
  category: ChordCategory;
  intervals: number[];
  noteNames: string[];
}

export const CHORD_KEY_ROOTS: KeyRootOption[] = [
  { pitchClass: 0, label: 'C', shortName: 'C', preferFlats: false },
  { pitchClass: 1, label: 'C# / Db', shortName: 'Db', preferFlats: true },
  { pitchClass: 2, label: 'D', shortName: 'D', preferFlats: false },
  { pitchClass: 3, label: 'D# / Eb', shortName: 'Eb', preferFlats: true },
  { pitchClass: 4, label: 'E', shortName: 'E', preferFlats: false },
  { pitchClass: 5, label: 'F', shortName: 'F', preferFlats: true },
  { pitchClass: 6, label: 'F# / Gb', shortName: 'F#', preferFlats: false },
  { pitchClass: 7, label: 'G', shortName: 'G', preferFlats: false },
  { pitchClass: 8, label: 'G# / Ab', shortName: 'Ab', preferFlats: true },
  { pitchClass: 9, label: 'A', shortName: 'A', preferFlats: false },
  { pitchClass: 10, label: 'A# / Bb', shortName: 'Bb', preferFlats: true },
  { pitchClass: 11, label: 'B', shortName: 'B', preferFlats: false },
];

export const SCALE_DEFINITIONS: ScaleDefinition[] = [
  {
    id: 'major',
    name: 'Major (Ionian)',
    group: 'Diatonic',
    intervals: [0, 2, 4, 5, 7, 9, 11],
  },
  {
    id: 'natural-minor',
    name: 'Natural Minor (Aeolian)',
    group: 'Diatonic',
    intervals: [0, 2, 3, 5, 7, 8, 10],
  },
  {
    id: 'harmonic-minor',
    name: 'Harmonic Minor',
    group: 'Minor & Modes',
    intervals: [0, 2, 3, 5, 7, 8, 11],
  },
  {
    id: 'melodic-minor',
    name: 'Melodic Minor',
    group: 'Minor & Modes',
    intervals: [0, 2, 3, 5, 7, 9, 11],
  },
  {
    id: 'dorian',
    name: 'Dorian',
    group: 'Minor & Modes',
    intervals: [0, 2, 3, 5, 7, 9, 10],
  },
  {
    id: 'phrygian',
    name: 'Phrygian',
    group: 'Minor & Modes',
    intervals: [0, 1, 3, 5, 7, 8, 10],
  },
  {
    id: 'lydian',
    name: 'Lydian',
    group: 'Minor & Modes',
    intervals: [0, 2, 4, 6, 7, 9, 11],
  },
  {
    id: 'mixolydian',
    name: 'Mixolydian',
    group: 'Minor & Modes',
    intervals: [0, 2, 4, 5, 7, 9, 10],
  },
  {
    id: 'locrian',
    name: 'Locrian',
    group: 'Minor & Modes',
    intervals: [0, 1, 3, 5, 6, 8, 10],
  },
  {
    id: 'major-pentatonic',
    name: 'Major Pentatonic',
    group: 'Pentatonic & Blues',
    intervals: [0, 2, 4, 7, 9],
  },
  {
    id: 'minor-pentatonic',
    name: 'Minor Pentatonic',
    group: 'Pentatonic & Blues',
    intervals: [0, 3, 5, 7, 10],
  },
  {
    id: 'blues',
    name: 'Blues',
    group: 'Pentatonic & Blues',
    intervals: [0, 3, 5, 6, 7, 10],
  },
];

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const UPPER_ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const LOWER_ROMANS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

interface ChordTemplate {
  key: string;
  symbol: string;
  label: string;
  category: ChordCategory;
  intervals: number[];
  isMinorRoman?: boolean;
  romanSuffix?: string;
}

const CHORD_TEMPLATES: ChordTemplate[] = [
  // Triads
  { key: 'maj', symbol: '', label: 'Major', category: 'Triads', intervals: [0, 4, 7] },
  {
    key: 'min',
    symbol: 'm',
    label: 'Minor',
    category: 'Triads',
    intervals: [0, 3, 7],
    isMinorRoman: true,
  },
  {
    key: 'dim',
    symbol: 'dim',
    label: 'Diminished',
    category: 'Triads',
    intervals: [0, 3, 6],
    isMinorRoman: true,
    romanSuffix: '°',
  },
  {
    key: 'aug',
    symbol: 'aug',
    label: 'Augmented',
    category: 'Triads',
    intervals: [0, 4, 8],
    romanSuffix: '+',
  },

  // 7th Chords
  {
    key: 'maj7',
    symbol: 'maj7',
    label: 'Major 7th',
    category: '7th Chords',
    intervals: [0, 4, 7, 11],
    romanSuffix: 'maj7',
  },
  {
    key: 'dom7',
    symbol: '7',
    label: 'Dominant 7th',
    category: '7th Chords',
    intervals: [0, 4, 7, 10],
    romanSuffix: '7',
  },
  {
    key: 'min7',
    symbol: 'm7',
    label: 'Minor 7th',
    category: '7th Chords',
    intervals: [0, 3, 7, 10],
    isMinorRoman: true,
    romanSuffix: '7',
  },
  {
    key: 'mMaj7',
    symbol: 'm(maj7)',
    label: 'Minor Major 7th',
    category: '7th Chords',
    intervals: [0, 3, 7, 11],
    isMinorRoman: true,
    romanSuffix: 'maj7',
  },
  {
    key: 'm7b5',
    symbol: 'm7b5',
    label: 'Half-Diminished 7th',
    category: '7th Chords',
    intervals: [0, 3, 6, 10],
    isMinorRoman: true,
    romanSuffix: 'ø7',
  },
  {
    key: 'dim7',
    symbol: 'dim7',
    label: 'Diminished 7th',
    category: '7th Chords',
    intervals: [0, 3, 6, 9],
    isMinorRoman: true,
    romanSuffix: '°7',
  },
  {
    key: 'maj7sharp5',
    symbol: 'maj7#5',
    label: 'Augmented Major 7th',
    category: '7th Chords',
    intervals: [0, 4, 8, 11],
    romanSuffix: '+maj7',
  },

  // Suspended & Add
  {
    key: 'sus2',
    symbol: 'sus2',
    label: 'Suspended 2nd',
    category: 'Suspended & Add',
    intervals: [0, 2, 7],
    romanSuffix: 'sus2',
  },
  {
    key: 'sus4',
    symbol: 'sus4',
    label: 'Suspended 4th',
    category: 'Suspended & Add',
    intervals: [0, 5, 7],
    romanSuffix: 'sus4',
  },
  {
    key: '7sus4',
    symbol: '7sus4',
    label: 'Dominant 7th Sus4',
    category: 'Suspended & Add',
    intervals: [0, 5, 7, 10],
    romanSuffix: '7sus4',
  },
  {
    key: 'add9',
    symbol: 'add9',
    label: 'Major Add9',
    category: 'Suspended & Add',
    intervals: [0, 4, 7, 14],
    romanSuffix: 'add9',
  },
  {
    key: 'madd9',
    symbol: 'm(add9)',
    label: 'Minor Add9',
    category: 'Suspended & Add',
    intervals: [0, 3, 7, 14],
    isMinorRoman: true,
    romanSuffix: 'add9',
  },

  // 6th, 9th & Power
  {
    key: '5',
    symbol: '5',
    label: 'Power Chord (5th)',
    category: '6th, 9th & Power',
    intervals: [0, 7],
    romanSuffix: '5',
  },
  {
    key: 'maj6',
    symbol: '6',
    label: 'Major 6th',
    category: '6th, 9th & Power',
    intervals: [0, 4, 7, 9],
    romanSuffix: '6',
  },
  {
    key: 'min6',
    symbol: 'm6',
    label: 'Minor 6th',
    category: '6th, 9th & Power',
    intervals: [0, 3, 7, 9],
    isMinorRoman: true,
    romanSuffix: '6',
  },
  {
    key: 'maj9',
    symbol: 'maj9',
    label: 'Major 9th',
    category: '6th, 9th & Power',
    intervals: [0, 4, 7, 11, 14],
    romanSuffix: 'maj9',
  },
  {
    key: 'dom9',
    symbol: '9',
    label: 'Dominant 9th',
    category: '6th, 9th & Power',
    intervals: [0, 4, 7, 10, 14],
    romanSuffix: '9',
  },
  {
    key: 'min9',
    symbol: 'm9',
    label: 'Minor 9th',
    category: '6th, 9th & Power',
    intervals: [0, 3, 7, 10, 14],
    isMinorRoman: true,
    romanSuffix: '9',
  },
];

export const CHORD_CATEGORY_ORDER: ChordCategory[] = [
  'Triads',
  '7th Chords',
  'Suspended & Add',
  '6th, 9th & Power',
];

export function formatPitchClassName(pitchClass: number, preferFlats: boolean): string {
  const pc = ((pitchClass % 12) + 12) % 12;
  return preferFlats ? FLAT_NAMES[pc] : SHARP_NAMES[pc];
}

export function getScaleDefinition(scaleId: string): ScaleDefinition {
  return SCALE_DEFINITIONS.find((s) => s.id === scaleId) ?? SCALE_DEFINITIONS[0];
}

export function getKeyRootOption(keyRoot: number): KeyRootOption {
  const pc = ((keyRoot % 12) + 12) % 12;
  return CHORD_KEY_ROOTS.find((k) => k.pitchClass === pc) ?? CHORD_KEY_ROOTS[0];
}

export function getChordsForKeyAndScale(
  keyRoot: number,
  scaleId: string,
): ChordOption[] {
  const rootOpt = getKeyRootOption(keyRoot);
  const scale = getScaleDefinition(scaleId);
  const scaleSet = new Set(scale.intervals.map((iv) => (rootOpt.pitchClass + iv) % 12));
  const results: ChordOption[] = [];

  scale.intervals.forEach((degreeInterval, degreeIndex) => {
    const chordRootPc = (rootOpt.pitchClass + degreeInterval) % 12;
    const rootName = formatPitchClassName(chordRootPc, rootOpt.preferFlats);
    const romanBaseUpper = UPPER_ROMANS[degreeIndex % UPPER_ROMANS.length];
    const romanBaseLower = LOWER_ROMANS[degreeIndex % LOWER_ROMANS.length];

    for (const tpl of CHORD_TEMPLATES) {
      const fitsScale = tpl.intervals.every((iv) => scaleSet.has((chordRootPc + iv) % 12));
      if (!fitsScale) continue;

      const roman = `${tpl.isMinorRoman ? romanBaseLower : romanBaseUpper}${tpl.romanSuffix ?? ''}`;
      const noteNames = tpl.intervals.map((iv) =>
        formatPitchClassName(chordRootPc + iv, rootOpt.preferFlats),
      );
      results.push({
        id: `deg${degreeIndex}-${tpl.key}`,
        name: `${rootName}${tpl.symbol}`,
        roman,
        degreeIndex,
        rootPitchClass: chordRootPc,
        rootName,
        qualitySymbol: tpl.symbol,
        qualityLabel: tpl.label,
        category: tpl.category,
        intervals: tpl.intervals,
        noteNames,
      });
    }
  });

  return results;
}

export function getScaleNoteNames(keyRoot: number, scaleId: string): string[] {
  const rootOpt = getKeyRootOption(keyRoot);
  const scale = getScaleDefinition(scaleId);
  return scale.intervals.map((iv) =>
    formatPitchClassName(rootOpt.pitchClass + iv, rootOpt.preferFlats),
  );
}

/**
 * Resolves concrete MIDI notes for a chord centered near the hovered anchor MIDI,
 * applying optional chord inversion (0 = root position, 1 = 1st inv, etc.)
 * and keeping notes inside [MIN_MIDI, MAX_MIDI].
 */
export function resolveChordMidis(
  chord: Pick<ChordOption, 'rootPitchClass' | 'intervals'>,
  anchorMidi: number,
  inversion = 0,
): number[] {
  const anchorPc = ((anchorMidi % 12) + 12) % 12;
  let diff = ((chord.rootPitchClass - anchorPc) % 12 + 12) % 12;
  if (diff > 6) diff -= 12;

  const baseRootMidi = anchorMidi + diff;
  const raw = chord.intervals.map((iv) => baseRootMidi + iv);

  const maxInv = Math.max(0, raw.length - 1);
  const clampedInv = Math.max(0, Math.min(maxInv, inversion));
  const voiced = [...raw];
  for (let i = 0; i < clampedInv; i++) {
    voiced[i] += 12;
  }
  voiced.sort((a, b) => a - b);

  // Shift down/up by octaves if out of piano roll range while preserving voicing
  while (voiced.length > 0 && voiced[voiced.length - 1] > MAX_MIDI && voiced[0] - 12 >= MIN_MIDI) {
    for (let i = 0; i < voiced.length; i++) voiced[i] -= 12;
  }
  while (voiced.length > 0 && voiced[0] < MIN_MIDI && voiced[voiced.length - 1] + 12 <= MAX_MIDI) {
    for (let i = 0; i < voiced.length; i++) voiced[i] += 12;
  }

  return Array.from(
    new Set(voiced.filter((m) => m >= MIN_MIDI && m <= MAX_MIDI)),
  ).sort((a, b) => a - b);
}
