export type ClefMode = 'grand' | 'treble' | 'bass';

export type AccidentalChoice = 'auto' | 'sharp' | 'flat' | 'natural';

export type NoteDurationValue = 4 | 2 | 1 | 0.5 | 0.25 | 0.125;

export interface KeySignatureDef {
  id: string;
  label: string;
  fifths: number; // positive = sharps, negative = flats
}

export const KEY_SIGNATURES: KeySignatureDef[] = [
  { id: 'C', label: 'C Maj / A Min (0)', fifths: 0 },
  { id: 'G', label: 'G Maj / E Min (1♯)', fifths: 1 },
  { id: 'D', label: 'D Maj / B Min (2♯)', fifths: 2 },
  { id: 'A', label: 'A Maj / F♯ Min (3♯)', fifths: 3 },
  { id: 'E', label: 'E Maj / C♯ Min (4♯)', fifths: 4 },
  { id: 'B', label: 'B Maj / G♯ Min (5♯)', fifths: 5 },
  { id: 'F', label: 'F Maj / D Min (1♭)', fifths: -1 },
  { id: 'Bb', label: 'B♭ Maj / G Min (2♭)', fifths: -2 },
  { id: 'Eb', label: 'E♭ Maj / C Min (3♭)', fifths: -3 },
  { id: 'Ab', label: 'A♭ Maj / F Min (4♭)', fifths: -4 },
  { id: 'Db', label: 'D♭ Maj / B♭ Min (5♭)', fifths: -5 },
];

// Diatonic pitch class offsets (C=0, D=2, E=4, F=5, G=7, A=9, B=11)
const LETTER_TO_SEMITONE = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER_LETTERS = [3, 0, 4, 1, 5, 2, 6]; // F, C, G, D, A, E, B
const FLAT_ORDER_LETTERS = [6, 2, 5, 1, 4, 0, 3]; // B, E, A, D, G, C, F

export interface StaffPitchPlacement {
  /** Diatonic step index where C0 = 0, D0 = 1, ..., C4 = 28, E4 = 30, G2 = 18 */
  diatonicStep: number;
  accidental: 'sharp' | 'flat' | 'natural' | null;
  clef: 'treble' | 'bass';
}

/**
 * Returns the key signature alterations per letter index (0=C .. 6=B): +1 sharp, -1 flat, 0 natural
 */
export function getKeySignatureAlterations(fifths: number): number[] {
  const alts = [0, 0, 0, 0, 0, 0, 0];
  if (fifths > 0) {
    for (let i = 0; i < Math.min(7, fifths); i++) {
      alts[SHARP_ORDER_LETTERS[i]] = 1;
    }
  } else if (fifths < 0) {
    for (let i = 0; i < Math.min(7, -fifths); i++) {
      alts[FLAT_ORDER_LETTERS[i]] = -1;
    }
  }
  return alts;
}

/**
 * Converts a MIDI pitch (0-127) into a diatonic staff step + accidental relative to the active key signature.
 */
export function midiToStaffPlacement(
  midi: number,
  clefMode: ClefMode,
  fifths: number,
): StaffPitchPlacement {
  const clamped = Math.max(24, Math.min(107, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const pc = ((clamped % 12) + 12) % 12;
  const preferFlats = fifths < 0;

  // Map pitch class to (letterIdx 0..6, chromaticAlteration -1/0/+1)
  const sharpMap: Array<[number, number]> = [
    [0, 0], // C
    [0, 1], // C#
    [1, 0], // D
    [1, 1], // D#
    [2, 0], // E
    [3, 0], // F
    [3, 1], // F#
    [4, 0], // G
    [4, 1], // G#
    [5, 0], // A
    [5, 1], // A#
    [6, 0], // B
  ];
  const flatMap: Array<[number, number]> = [
    [0, 0], // C
    [1, -1], // Db
    [1, 0], // D
    [2, -1], // Eb
    [2, 0], // E
    [3, 0], // F
    [4, -1], // Gb
    [4, 0], // G
    [5, -1], // Ab
    [5, 0], // A
    [6, -1], // Bb
    [6, 0], // B
  ];

  const [letterIdx, alt] = (preferFlats ? flatMap : sharpMap)[pc];
  const keyAlts = getKeySignatureAlterations(fifths);
  const keyAlt = keyAlts[letterIdx];

  let accidental: 'sharp' | 'flat' | 'natural' | null = null;
  if (alt !== keyAlt) {
    if (alt === 1) accidental = 'sharp';
    else if (alt === -1) accidental = 'flat';
    else accidental = 'natural';
  }

  const diatonicStep = octave * 7 + letterIdx;
  const clef: 'treble' | 'bass' =
    clefMode === 'treble'
      ? 'treble'
      : clefMode === 'bass'
        ? 'bass'
        : clamped >= 60
          ? 'treble'
          : 'bass';

  return { diatonicStep, accidental, clef };
}

/**
 * Converts a diatonic staff step (C0=0) back to a MIDI pitch, respecting key signature or explicit accidental.
 */
export function staffStepToMidi(
  diatonicStep: number,
  fifths: number,
  explicitAccidental: AccidentalChoice = 'auto',
): number {
  const octave = Math.floor(diatonicStep / 7);
  const letterIdx = ((diatonicStep % 7) + 7) % 7;
  const keyAlts = getKeySignatureAlterations(fifths);

  let alt = keyAlts[letterIdx];
  if (explicitAccidental === 'sharp') alt = 1;
  else if (explicitAccidental === 'flat') alt = -1;
  else if (explicitAccidental === 'natural') alt = 0;

  const midi = (octave + 1) * 12 + LETTER_TO_SEMITONE[letterIdx] + alt;
  return Math.max(24, Math.min(107, midi));
}

export interface RhythmicGlyph {
  hollow: boolean;
  hasStem: boolean;
  flags: 0 | 1 | 2 | 3;
  dotted: boolean;
}

export function classifyDuration(durationBeats: number): RhythmicGlyph {
  if (durationBeats >= 3.75) {
    return { hollow: true, hasStem: false, flags: 0, dotted: false };
  }
  if (durationBeats >= 2.75) {
    return { hollow: true, hasStem: true, flags: 0, dotted: true };
  }
  if (durationBeats >= 1.75) {
    return { hollow: true, hasStem: true, flags: 0, dotted: false };
  }
  if (durationBeats >= 1.35) {
    return { hollow: false, hasStem: true, flags: 0, dotted: true };
  }
  if (durationBeats >= 0.85) {
    return { hollow: false, hasStem: true, flags: 0, dotted: false };
  }
  if (durationBeats >= 0.68) {
    return { hollow: false, hasStem: true, flags: 1, dotted: true };
  }
  if (durationBeats >= 0.4) {
    return { hollow: false, hasStem: true, flags: 1, dotted: false };
  }
  if (durationBeats >= 0.2) {
    return { hollow: false, hasStem: true, flags: 2, dotted: false };
  }
  return { hollow: false, hasStem: true, flags: 3, dotted: false };
}

/**
 * Treble bottom line is E4 (diatonicStep = 4*7 + 2 = 30), top line is F5 (38).
 * Bass bottom line is G2 (diatonicStep = 2*7 + 4 = 18), top line is A3 (26).
 */
export function getStaffReferenceStep(clef: 'treble' | 'bass'): {
  bottomLineStep: number;
  middleLineStep: number;
  topLineStep: number;
} {
  if (clef === 'treble') {
    return { bottomLineStep: 30, middleLineStep: 34, topLineStep: 38 };
  }
  return { bottomLineStep: 18, middleLineStep: 22, topLineStep: 26 };
}

/**
 * Key signature symbol step positions on Treble (F5=38..E4=30) & Bass (A3=26..G2=18)
 */
export function getKeySignatureSymbolSteps(
  fifths: number,
  clef: 'treble' | 'bass',
): { symbol: 'sharp' | 'flat'; steps: number[] } {
  if (fifths === 0) return { symbol: 'sharp', steps: [] };
  if (fifths > 0) {
    const trebleSharps = [38, 35, 39, 36, 33, 37, 34]; // F5, C5, G5, D5, A4, E5, B4
    const bassSharps = [24, 21, 25, 22, 19, 23, 20]; // F3, C3, G3, D3, A2, E3, B2
    const src = clef === 'treble' ? trebleSharps : bassSharps;
    return { symbol: 'sharp', steps: src.slice(0, Math.min(7, fifths)) };
  }
  const trebleFlats = [34, 37, 33, 36, 32, 35, 31]; // B4, E5, A4, D5, G4, C5, F4
  const bassFlats = [20, 23, 19, 22, 18, 21, 17]; // B2, E3, A2, D3, G2, C3, F2
  const src = clef === 'treble' ? trebleFlats : bassFlats;
  return { symbol: 'flat', steps: src.slice(0, Math.min(7, -fifths)) };
}
