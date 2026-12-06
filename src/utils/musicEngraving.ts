import { getStaffReferenceStep } from './musicNotation';

export type NoteheadKind = 'whole' | 'half' | 'solid';
export type AccidentalType = 'sharp' | 'flat' | 'natural';

export interface EngravingMetrics {
  /** Base unit S (staffSpace): vertical distance between two adjacent staff lines */
  S: number;
  staffHeight: number;
  noteheadWidth: number;
  noteheadHeight: number;
  wholeNoteheadWidth: number;
  wholeNoteheadHeight: number;
  noteheadTiltDeg: number;
  ledgerLineWidth: number;
  ledgerHalfWidth: number;
  stemLength: number;
  stemWidth: number;
  beamThickness: number;
  beamSpacing: number;
  maxBeamAngleDeg: number;
  dotRadius: number;
  dotPadding: number;
  accidentalGap: number;
  accidentalColStep: number;
}

export interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getEngravingMetrics(S = 9): EngravingMetrics {
  const noteheadWidth = 1.32 * S;
  const noteheadHeight = 0.92 * S;
  const wholeNoteheadWidth = 1.64 * S;
  const wholeNoteheadHeight = 1.04 * S;
  const ledgerLineWidth = 1.6 * noteheadWidth;
  return {
    S,
    staffHeight: 4 * S,
    noteheadWidth,
    noteheadHeight,
    wholeNoteheadWidth,
    wholeNoteheadHeight,
    noteheadTiltDeg: -25,
    ledgerLineWidth,
    ledgerHalfWidth: ledgerLineWidth / 2,
    stemLength: 3.5 * S,
    stemWidth: Math.max(1.25, 0.16 * S),
    beamThickness: 0.48 * S,
    beamSpacing: 0.72 * S,
    maxBeamAngleDeg: 15,
    dotRadius: 0.2 * S,
    dotPadding: 0.48 * S,
    accidentalGap: 0.55 * S,
    accidentalColStep: 1.08 * S,
  };
}

// ============================================================================
// 1. Pitch-to-Y Vertical Grid Snapping & Ledger Lines
// ============================================================================

/**
 * Maps a diatonic pitch step onto strict 0.5 * S increments.
 * Line notes fall directly on n * S; space notes fall halfway at (n + 0.5) * S.
 */
export function pitchToY(
  diatonicStep: number,
  clef: 'treble' | 'bass',
  staffTopY: number,
  S = 9,
): number {
  const { topLineStep } = getStaffReferenceStep(clef);
  return staffTopY + (topLineStep - diatonicStep) * (0.5 * S);
}

/**
 * Inverse mapping from pointer Y back to the nearest diatonic pitch step.
 */
export function yToPitchStep(
  y: number,
  clef: 'treble' | 'bass',
  staffTopY: number,
  S = 9,
): number {
  const { topLineStep } = getStaffReferenceStep(clef);
  return Math.round(topLineStep - (y - staffTopY) / (0.5 * S));
}

/**
 * Both Treble (E4=30..F5=38) and Bass (G2=18..A3=26) staff lines are even diatonic steps.
 */
export function isLineStep(diatonicStep: number): boolean {
  return ((diatonicStep % 2) + 2) % 2 === 0;
}

/**
 * Computes Y positions for all horizontal ledger lines required between the staff boundary
 * and a notehead sitting above the top line or below the bottom line, spaced by 1.0 * S.
 */
export function computeLedgerLineYs(
  diatonicStep: number,
  clef: 'treble' | 'bass',
  staffTopY: number,
  S = 9,
): number[] {
  const { bottomLineStep, topLineStep } = getStaffReferenceStep(clef);
  const ys: number[] = [];
  for (let s = bottomLineStep - 2; s >= diatonicStep; s -= 2) {
    ys.push(pitchToY(s, clef, staffTopY, S));
  }
  for (let s = topLineStep + 2; s <= diatonicStep; s += 2) {
    ys.push(pitchToY(s, clef, staffTopY, S));
  }
  return ys;
}

// ============================================================================
// 2. Bounding-Box & Collision Checks
// ============================================================================

export function boxesOverlap(a: BBox, b: BBox, padding = 0): boolean {
  return (
    a.x - padding < b.x + b.width &&
    a.x + a.width + padding > b.x &&
    a.y - padding < b.y + b.height &&
    a.y + a.height + padding > b.y
  );
}

export function unionBBox(boxes: BBox[]): BBox | null {
  if (boxes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function getNoteheadBBox(
  cx: number,
  cy: number,
  kind: NoteheadKind,
  S = 9,
): BBox {
  const m = getEngravingMetrics(S);
  const w = kind === 'whole' ? m.wholeNoteheadWidth : m.noteheadWidth;
  const h = kind === 'whole' ? m.wholeNoteheadHeight : m.noteheadHeight;
  return {
    x: cx - w / 2,
    y: cy - h / 2,
    width: w,
    height: h,
  };
}

export function getAccidentalBBox(
  cx: number,
  cy: number,
  type: AccidentalType,
  S = 9,
): BBox {
  if (type === 'flat') {
    const w = 0.78 * S;
    const top = 1.25 * S;
    const bottom = 0.65 * S;
    return {
      x: cx - w / 2,
      y: cy - top,
      width: w,
      height: top + bottom,
    };
  }
  if (type === 'sharp') {
    const w = 0.94 * S;
    const h = 2.05 * S;
    return {
      x: cx - w / 2,
      y: cy - h / 2,
      width: w,
      height: h,
    };
  }
  const w = 0.76 * S;
  const h = 1.9 * S;
  return {
    x: cx - w / 2,
    y: cy - h / 2,
    width: w,
    height: h,
  };
}

// ============================================================================
// 3. Vector Notehead Paths (Whole, Half, Quarter & Shorter)
// ============================================================================

function rotatedEllipseSubpath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angleDeg: number,
  sweepFlag: 0 | 1,
): string {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x1 = cx - rx * cos;
  const y1 = cy - rx * sin;
  const x2 = cx + rx * cos;
  const y2 = cy + rx * sin;
  return (
    `M ${x1.toFixed(2)} ${y1.toFixed(2)} ` +
    `A ${rx.toFixed(2)} ${ry.toFixed(2)} ${angleDeg} 0 ${sweepFlag} ${x2.toFixed(2)} ${y2.toFixed(2)} ` +
    `A ${rx.toFixed(2)} ${ry.toFixed(2)} ${angleDeg} 0 ${sweepFlag} ${x1.toFixed(2)} ${y1.toFixed(2)} Z`
  );
}

/**
 * Whole note: wider horizontal oval with thicker top/bottom curves and thinner vertical sides.
 * Uses evenodd fill so the inner void remains transparent without masking staff lines awkwardly.
 */
export function getWholeNoteheadPath(cx: number, cy: number, S = 9): string {
  const m = getEngravingMetrics(S);
  const outerRx = m.wholeNoteheadWidth / 2;
  const outerRy = m.wholeNoteheadHeight / 2;
  // Slightly tilted inner counter-oval yields classic calligraphic weight contrast
  const innerRx = 0.42 * S;
  const innerRy = 0.34 * S;
  return (
    rotatedEllipseSubpath(cx, cy, outerRx, outerRy, 0, 1) +
    ' ' +
    rotatedEllipseSubpath(cx, cy, innerRx, innerRy, -22, 0)
  );
}

/**
 * Half note: hollow oval tilted upward to the right at 25 degrees (-25deg in SVG Y-down space).
 */
export function getHalfNoteheadPath(cx: number, cy: number, S = 9): string {
  const m = getEngravingMetrics(S);
  const outerRx = m.noteheadWidth / 2;
  const outerRy = m.noteheadHeight / 2;
  const innerRx = 0.49 * S;
  const innerRy = 0.23 * S;
  return (
    rotatedEllipseSubpath(cx, cy, outerRx, outerRy, m.noteheadTiltDeg, 1) +
    ' ' +
    rotatedEllipseSubpath(cx, cy, innerRx, innerRy, m.noteheadTiltDeg, 0)
  );
}

// ============================================================================
// 4. Stems & Chord Stacking (Seconds Collisions + Ledger Reach)
// ============================================================================

/**
 * Shared stem direction rule for both single notes and chords:
 * - Strictly below middle line -> stem UP (true)
 * - On or above middle line -> stem DOWN (false)
 * - Chords -> determined by whichever notehead is furthest from middleLineStep
 */
export function resolveChordStemDirection(
  diatonicSteps: number[],
  middleLineStep: number,
): boolean {
  if (diatonicSteps.length === 0) return true;
  let maxAbove = 0;
  let maxBelow = 0;
  for (const step of diatonicSteps) {
    if (step >= middleLineStep) {
      maxAbove = Math.max(maxAbove, step - middleLineStep);
    } else {
      maxBelow = Math.max(maxBelow, middleLineStep - step);
    }
  }
  if (maxBelow > maxAbove) return true;
  if (maxAbove > maxBelow) return false;
  // Tie: if any note sits on or above middle line (including exact tie distance), stem points down
  const hasOnOrAbove = diatonicSteps.some((s) => s >= middleLineStep);
  return !hasOnOrAbove;
}

/**
 * Computes horizontal offsets relative to baseX for chord notes sorted ascending by diatonicStep.
 * Guarantees that for any adjacent 2nd (1 step apart), the lower note sits on the LEFT side of the
 * stem and the higher note sits on the RIGHT side of the stem so they touch without overlapping.
 */
export function computeChordNoteOffsets(
  sortedStepsAscending: number[],
  stemUp: boolean,
  S = 9,
): number[] {
  const m = getEngravingMetrics(S);
  const touchStepX = m.noteheadWidth - m.stemWidth;
  const n = sortedStepsAscending.length;
  const offsets = new Array<number>(n).fill(0);
  const unisonCounts = new Map<number, number>();

  if (stemUp) {
    // Stem on RIGHT of base column: normal notes on left (0), colliding higher seconds go right (+touchStepX)
    let lastMainStep = -Infinity;
    for (let i = 0; i < n; i++) {
      const step = sortedStepsAscending[i];
      const u = unisonCounts.get(step) ?? 0;
      unisonCounts.set(step, u + 1);
      if (u > 0) {
        offsets[i] = u * touchStepX;
      } else if (step - lastMainStep === 1) {
        offsets[i] = touchStepX;
      } else {
        offsets[i] = 0;
        lastMainStep = step;
      }
    }
  } else {
    // Stem on LEFT of base column: normal notes on right (0), colliding lower seconds go left (-touchStepX)
    let lastMainStep = Infinity;
    for (let i = n - 1; i >= 0; i--) {
      const step = sortedStepsAscending[i];
      const u = unisonCounts.get(step) ?? 0;
      unisonCounts.set(step, u + 1);
      if (u > 0) {
        offsets[i] = -u * touchStepX;
      } else if (lastMainStep - step === 1) {
        offsets[i] = -touchStepX;
      } else {
        offsets[i] = 0;
        lastMainStep = step;
      }
    }
  }

  return offsets;
}

export function getStemAnchorX(baseX: number, stemUp: boolean, S = 9): number {
  const m = getEngravingMetrics(S);
  const offset = m.noteheadWidth / 2 - m.stemWidth / 2;
  return stemUp ? baseX + offset : baseX - offset;
}

/**
 * Computes standard stem span (3.5 * S) extended when necessary so extreme ledger notes
 * always reach at least the middle line of the staff.
 */
export function computeStemEndpointY(
  minNoteY: number,
  maxNoteY: number,
  stemUp: boolean,
  middleLineY: number,
  S = 9,
  extraTipReach = 0,
): { stemStartY: number; stemTipY: number } {
  const m = getEngravingMetrics(S);
  const minLen = m.stemLength + extraTipReach;
  if (stemUp) {
    return {
      stemStartY: maxNoteY,
      stemTipY: Math.min(minNoteY - minLen, middleLineY),
    };
  }
  return {
    stemStartY: minNoteY,
    stemTipY: Math.max(maxNoteY + minLen, middleLineY),
  };
}

// ============================================================================
// 5. Flags & Beams (Sub-Beat Modifiers)
// ============================================================================

/**
 * Curved flag path attached at stemX, always curving to the RIGHT regardless of stem direction.
 */
export function getFlagSvgPath(
  stemX: number,
  stemTipY: number,
  stemUp: boolean,
  flagIndex: number,
  S = 9,
): string {
  const dir = stemUp ? 1 : -1;
  const fy = stemTipY + dir * flagIndex * (0.68 * S);
  const tipSpanY = dir * 1.95 * S;
  const w1 = 0.95 * S;
  const w2 = 1.2 * S;
  const w3 = 0.45 * S;
  // Tapered calligraphy flag silhouette always curving right from stemX
  return (
    `M ${stemX.toFixed(2)} ${fy.toFixed(2)} ` +
    `C ${(stemX + w1).toFixed(2)} ${(fy + dir * 0.55 * S).toFixed(2)}, ` +
    `${(stemX + w2).toFixed(2)} ${(fy + dir * 1.3 * S).toFixed(2)}, ` +
    `${(stemX + w3).toFixed(2)} ${(fy + tipSpanY).toFixed(2)} ` +
    `C ${(stemX + w2 * 0.78).toFixed(2)} ${(fy + dir * 1.35 * S).toFixed(2)}, ` +
    `${(stemX + w1 * 0.72).toFixed(2)} ${(fy + dir * 0.85 * S).toFixed(2)}, ` +
    `${stemX.toFixed(2)} ${(fy + dir * 0.38 * S).toFixed(2)} Z`
  );
}

export interface BeamSlotInput {
  id: string;
  startBeat: number;
  duration: number;
  flags: 0 | 1 | 2 | 3;
  baseX: number;
  minStep: number;
  maxStep: number;
  minNoteY: number;
  maxNoteY: number;
}

export interface BeamSegmentOutput {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  points: string;
  level: 1 | 2 | 3;
}

export interface BeamedGroupLayout {
  slotIds: string[];
  stemUp: boolean;
  slope: number;
  stemXById: Record<string, number>;
  stemTipYById: Record<string, number>;
  beams: BeamSegmentOutput[];
}

/**
 * Groups consecutive sub-beat chords (flags >= 1) belonging to the same integer beat.
 */
export function groupConsecutiveSubBeatSlots<
  T extends { startBeat: number; duration: number; flags: 0 | 1 | 2 | 3 },
>(slots: T[], barStartBeat: number): T[][] {
  const groups: T[][] = [];
  let current: T[] = [];

  for (const slot of slots) {
    if (slot.flags === 0) {
      if (current.length > 0) {
        groups.push(current);
        current = [];
      }
      continue;
    }

    if (current.length === 0) {
      current.push(slot);
      continue;
    }

    const prev = current[current.length - 1];
    const prevBeatIdx = Math.floor(prev.startBeat - barStartBeat + 1e-4);
    const currBeatIdx = Math.floor(slot.startBeat - barStartBeat + 1e-4);
    const isContiguous = slot.startBeat <= prev.startBeat + prev.duration + 0.03;

    if (prevBeatIdx === currBeatIdx && isContiguous) {
      current.push(slot);
    } else {
      groups.push(current);
      current = [slot];
    }
  }

  if (current.length > 0) {
    groups.push(current);
  }

  return groups;
}

function makeBeamPolygon(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  stemUp: boolean,
): string {
  // Beam sits inside the stem tip toward the notehead
  const dy = stemUp ? thickness : -thickness;
  return [
    `${x1.toFixed(2)},${y1.toFixed(2)}`,
    `${x2.toFixed(2)},${y2.toFixed(2)}`,
    `${x2.toFixed(2)},${(y2 + dy).toFixed(2)}`,
    `${x1.toFixed(2)},${(y1 + dy).toFixed(2)}`,
  ].join(' ');
}

/**
 * Calculates shared stem direction, capped contour slope (<= 15 deg), dynamically adjusted
 * stem tip Y coordinates, and primary + secondary/tertiary beam polygons for a beamed group.
 */
export function computeBeamedGroupGeometry(
  slots: BeamSlotInput[],
  middleLineStep: number,
  middleLineY: number,
  S = 9,
): BeamedGroupLayout {
  const m = getEngravingMetrics(S);
  const allSteps: number[] = [];
  for (const slot of slots) {
    allSteps.push(slot.minStep, slot.maxStep);
  }
  const stemUp = resolveChordStemDirection(allSteps, middleLineStep);

  const stemXById: Record<string, number> = {};
  for (const slot of slots) {
    stemXById[slot.id] = getStemAnchorX(slot.baseX, stemUp, S);
  }

  const maxFlags = Math.max(...slots.map((s) => s.flags)) as 1 | 2 | 3;
  const extraBeamReach = Math.max(0, maxFlags - 1) * (m.beamSpacing * 0.65);

  const first = slots[0];
  const last = slots[slots.length - 1];
  const x0 = stemXById[first.id];
  const xN = stemXById[last.id];
  const outerY0 = stemUp ? first.minNoteY : first.maxNoteY;
  const outerYN = stemUp ? last.minNoteY : last.maxNoteY;

  const rawSlope = (outerYN - outerY0) / Math.max(1, xN - x0);
  const maxSlope = Math.tan((m.maxBeamAngleDeg * Math.PI) / 180);
  const slope = Math.max(-maxSlope, Math.min(maxSlope, rawSlope));

  // Initial line anchored to first slot's required tip Y
  const firstRequired = computeStemEndpointY(
    first.minNoteY,
    first.maxNoteY,
    stemUp,
    middleLineY,
    S,
    extraBeamReach,
  ).stemTipY;

  let shift = 0;
  for (const slot of slots) {
    const sx = stemXById[slot.id];
    const trialY = firstRequired + slope * (sx - x0);
    const requiredTipY = computeStemEndpointY(
      slot.minNoteY,
      slot.maxNoteY,
      stemUp,
      middleLineY,
      S,
      extraBeamReach,
    ).stemTipY;
    if (stemUp) {
      shift = Math.min(shift, requiredTipY - trialY);
    } else {
      shift = Math.max(shift, requiredTipY - trialY);
    }
  }

  const beamY0 = firstRequired + shift;
  const stemTipYById: Record<string, number> = {};
  for (const slot of slots) {
    const sx = stemXById[slot.id];
    stemTipYById[slot.id] = beamY0 + slope * (sx - x0);
  }

  const beams: BeamSegmentOutput[] = [];
  const halfStem = m.stemWidth / 2;

  for (let level = 1 as 1 | 2 | 3; level <= maxFlags; level = (level + 1) as 1 | 2 | 3) {
    const yOffset = (stemUp ? 1 : -1) * (level - 1) * m.beamSpacing;
    if (level === 1) {
      const bx1 = x0 - halfStem;
      const bx2 = xN + halfStem;
      const by1 = stemTipYById[first.id] + yOffset;
      const by2 = stemTipYById[last.id] + yOffset;
      beams.push({
        x1: bx1,
        y1: by1,
        x2: bx2,
        y2: by2,
        points: makeBeamPolygon(bx1, by1, bx2, by2, m.beamThickness, stemUp),
        level: 1,
      });
      continue;
    }

    // Contiguous sub-runs for 16th (level 2) & 32nd (level 3)
    let runStart = -1;
    for (let i = 0; i <= slots.length; i++) {
      const active = i < slots.length && slots[i].flags >= level;
      if (active && runStart === -1) {
        runStart = i;
      } else if (!active && runStart !== -1) {
        const runEnd = i - 1;
        if (runEnd > runStart) {
          const sA = slots[runStart];
          const sB = slots[runEnd];
          const bx1 = stemXById[sA.id] - halfStem;
          const bx2 = stemXById[sB.id] + halfStem;
          const by1 = stemTipYById[sA.id] + yOffset;
          const by2 = stemTipYById[sB.id] + yOffset;
          beams.push({
            x1: bx1,
            y1: by1,
            x2: bx2,
            y2: by2,
            points: makeBeamPolygon(bx1, by1, bx2, by2, m.beamThickness * 0.9, stemUp),
            level,
          });
        } else {
          // Single note sub-beam stub (beamlet pointing inward)
          const single = slots[runStart];
          const sx = stemXById[single.id];
          const stubLen = 0.9 * S;
          const dirToInside = runStart === 0 ? 1 : -1;
          const bx1 = dirToInside > 0 ? sx - halfStem : sx - stubLen;
          const bx2 = dirToInside > 0 ? sx + stubLen : sx + halfStem;
          const by1 = beamY0 + slope * (bx1 - x0) + yOffset;
          const by2 = beamY0 + slope * (bx2 - x0) + yOffset;
          beams.push({
            x1: bx1,
            y1: by1,
            x2: bx2,
            y2: by2,
            points: makeBeamPolygon(bx1, by1, bx2, by2, m.beamThickness * 0.9, stemUp),
            level,
          });
        }
        runStart = -1;
      }
    }
  }

  return {
    slotIds: slots.map((s) => s.id),
    stemUp,
    slope,
    stemXById,
    stemTipYById,
    beams,
  };
}

// ============================================================================
// 6. Augmentation Dots, Accidentals & Ties
// ============================================================================

/**
 * Places augmentation dots to the right of the rightmost notehead in the chord.
 * Space notes center the dot in their space; line notes shift up by 0.5 * S into the space above.
 */
export function layoutChordDots(
  notes: Array<{ diatonicStep: number; x: number; y: number; kind: NoteheadKind }>,
  S = 9,
): Array<{ cx: number; cy: number; r: number }> {
  if (notes.length === 0) return [];
  const m = getEngravingMetrics(S);
  const maxRightEdge = Math.max(
    ...notes.map((n) => {
      const box = getNoteheadBBox(n.x, n.y, n.kind, S);
      return box.x + box.width;
    }),
  );
  const baseDotX = maxRightEdge + m.dotPadding;
  const placedBoxes: BBox[] = [];
  const dots: Array<{ cx: number; cy: number; r: number }> = [];

  // Process top to bottom so upper dots hold priority in their space
  const sorted = [...notes].sort((a, b) => a.y - b.y);
  for (const n of sorted) {
    let cy = isLineStep(n.diatonicStep) ? n.y - 0.5 * S : n.y;
    let cx = baseDotX;
    let candidate: BBox = {
      x: cx - m.dotRadius,
      y: cy - m.dotRadius,
      width: m.dotRadius * 2,
      height: m.dotRadius * 2,
    };

    if (placedBoxes.some((b) => boxesOverlap(candidate, b, 0.12 * S))) {
      // If the space above is already occupied by a chord 2nd's dot, shift into space below or right
      const altY = n.y + 0.5 * S;
      const altBox: BBox = {
        x: cx - m.dotRadius,
        y: altY - m.dotRadius,
        width: m.dotRadius * 2,
        height: m.dotRadius * 2,
      };
      if (!placedBoxes.some((b) => boxesOverlap(altBox, b, 0.12 * S))) {
        cy = altY;
        candidate = altBox;
      } else {
        cx += 0.65 * S;
        candidate = {
          x: cx - m.dotRadius,
          y: cy - m.dotRadius,
          width: m.dotRadius * 2,
          height: m.dotRadius * 2,
        };
      }
    }

    placedBoxes.push(candidate);
    dots.push({ cx, cy, r: m.dotRadius });
  }

  return dots;
}

/**
 * Staggers accidentals strictly to the left of the noteheads from right to left,
 * processing from the top note downward so the top note's accidental sits closest to the chord.
 */
export function layoutChordAccidentals(
  items: Array<{
    id: string;
    diatonicStep: number;
    y: number;
    accidental: AccidentalType;
  }>,
  chordMinLeftX: number,
  S = 9,
): Array<{ id: string; x: number; y: number; type: AccidentalType; bbox: BBox }> {
  if (items.length === 0) return [];
  const m = getEngravingMetrics(S);
  const topToBottom = [...items].sort((a, b) => b.diatonicStep - a.diatonicStep);
  const firstColX = chordMinLeftX - m.accidentalGap;

  const placed: Array<{
    id: string;
    x: number;
    y: number;
    type: AccidentalType;
    bbox: BBox;
  }> = [];

  for (const item of topToBottom) {
    let col = 0;
    let candidateX = firstColX;
    let candidateBox = getAccidentalBBox(candidateX, item.y, item.accidental, S);

    while (placed.some((p) => boxesOverlap(candidateBox, p.bbox, 0.16 * S))) {
      col += 1;
      candidateX = firstColX - col * m.accidentalColStep;
      candidateBox = getAccidentalBBox(candidateX, item.y, item.accidental, S);
    }

    placed.push({
      id: item.id,
      x: candidateX,
      y: item.y,
      type: item.accidental,
      bbox: candidateBox,
    });
  }

  return placed;
}

/**
 * Tapered Bezier tie arc connecting adjacent noteheads of identical pitch.
 * Curves AWAY from the stem side (downward if stemUp, upward if stemDown).
 */
export function computeTiePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stemUp: boolean,
  S = 9,
): { d: string; bbox: BBox } {
  const dir = stemUp ? 1 : -1;
  const startX = x1 + 0.55 * S;
  const endX = Math.max(startX + 0.8 * S, x2 - 0.55 * S);
  const startY = y1 + dir * 0.42 * S;
  const endY = y2 + dir * 0.42 * S;
  const span = Math.max(1, endX - startX);
  const bow = Math.min(1.55 * S, Math.max(0.75 * S, span * 0.16));
  const thickness = 0.24 * S;

  const c1x = startX + span * 0.28;
  const c2x = endX - span * 0.28;
  const outerC1y = startY + dir * (bow + thickness);
  const outerC2y = endY + dir * (bow + thickness);
  const innerC1y = startY + dir * bow;
  const innerC2y = endY + dir * bow;

  const d =
    `M ${startX.toFixed(2)} ${startY.toFixed(2)} ` +
    `C ${c1x.toFixed(2)} ${outerC1y.toFixed(2)}, ${c2x.toFixed(2)} ${outerC2y.toFixed(2)}, ${endX.toFixed(2)} ${endY.toFixed(2)} ` +
    `C ${c2x.toFixed(2)} ${innerC2y.toFixed(2)}, ${c1x.toFixed(2)} ${innerC1y.toFixed(2)}, ${startX.toFixed(2)} ${startY.toFixed(2)} Z`;

  const minY = Math.min(startY, endY, outerC1y, outerC2y);
  const maxY = Math.max(startY, endY, outerC1y, outerC2y);

  return {
    d,
    bbox: {
      x: startX,
      y: minY,
      width: endX - startX,
      height: maxY - minY,
    },
  };
}

/**
 * Half-tie Bezier arc used when a tied note crosses a system/row boundary.
 */
export function computeHalfTiePath(
  x: number,
  y: number,
  side: 'outgoing' | 'incoming',
  stemUp: boolean,
  S = 9,
): string {
  const dir = stemUp ? 1 : -1;
  const len = 1.6 * S;
  const startX = side === 'outgoing' ? x + 0.55 * S : x - 0.55 * S - len;
  const endX = startX + len;
  const baseY = y + dir * 0.42 * S;
  const tipDrop = dir * 0.68 * S;
  const thickness = 0.2 * S;

  if (side === 'outgoing') {
    return (
      `M ${startX.toFixed(2)} ${baseY.toFixed(2)} ` +
      `Q ${(startX + len * 0.55).toFixed(2)} ${(baseY + tipDrop + dir * thickness).toFixed(2)}, ${endX.toFixed(2)} ${(baseY + tipDrop).toFixed(2)} ` +
      `Q ${(startX + len * 0.5).toFixed(2)} ${(baseY + tipDrop * 0.65).toFixed(2)}, ${startX.toFixed(2)} ${baseY.toFixed(2)} Z`
    );
  }
  return (
    `M ${startX.toFixed(2)} ${(baseY + tipDrop).toFixed(2)} ` +
    `Q ${(startX + len * 0.45).toFixed(2)} ${(baseY + tipDrop + dir * thickness).toFixed(2)}, ${endX.toFixed(2)} ${baseY.toFixed(2)} ` +
    `Q ${(startX + len * 0.5).toFixed(2)} ${(baseY + tipDrop * 0.65).toFixed(2)}, ${startX.toFixed(2)} ${(baseY + tipDrop).toFixed(2)} Z`
  );
}
