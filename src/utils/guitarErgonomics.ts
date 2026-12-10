export type HandPositionMode = 'ergonomic' | 'full';

export interface GuitarNoteInput {
  id: string;
  midi: number;
  color: string;
  layerId: string;
}

export interface LockedFretEntry {
  stringIdx: number;
  fret: number;
  midi: number;
}

export interface PlacedFretNote {
  noteId?: string;
  stringIdx: number;
  fret: number;
  midi: number;
  color: string;
  layerId: string;
}

export interface GuitarErgonomicContext {
  anchorFret: number;
  prevStringIndices: number[];
  prevMidis: number[];
}

export interface MapNotesToFretboardOptions {
  /** Open MIDI pitches per visual string index (supports arbitrary string counts & custom/reversed tunings) */
  strings: number[];
  capo: number;
  fretCount: number;
  voicingMode: 'smart' | 'all';
  positionMode: HandPositionMode;
  manualAnchorFret: number | null;
  context?: GuitarErgonomicContext;
  lockedByNoteId?: ReadonlyMap<string, LockedFretEntry>;
  contextOccupied?: PlacedFretNote[];
}

export interface MapNotesToFretboardResult {
  placed: PlacedFretNote[];
  outOfRangeMidis: number[];
  resolvedAnchorFret: number;
  minFretted: number | null;
  maxFretted: number | null;
  fretSpan: number;
}

interface InternalChoice {
  note: GuitarNoteInput;
  stringIdx: number;
  fret: number;
}

/**
 * Physical reach limits relative to the nut/capo:
 * - Low positions (frets 1..4 above capo) have wider fret spacing -> 3-fret comfortable span (4-fret box), 4-fret max stretch.
 * - Mid/upper positions (frets 5+) have narrower fret spacing -> 4-fret comfortable span (5-fret box), 5-fret max stretch.
 */
export function getPositionSpanLimits(minFretOffset: number): {
  comfortableSpan: number;
  maxReachSpan: number;
} {
  if (minFretOffset <= 4) {
    return { comfortableSpan: 3, maxReachSpan: 4 };
  }
  return { comfortableSpan: 4, maxReachSpan: 5 };
}

export function getHandBoxWidth(anchorOffset: number): number {
  return anchorOffset <= 4 ? 3 : 4;
}

function summarizeFrets(
  placed: ReadonlyArray<{ fret: number }>,
  capo: number,
): { minFretted: number | null; maxFretted: number | null; fretSpan: number } {
  let minF = Infinity;
  let maxF = -Infinity;
  let count = 0;
  for (const p of placed) {
    if (p.fret > capo) {
      count += 1;
      if (p.fret < minF) minF = p.fret;
      if (p.fret > maxF) maxF = p.fret;
    }
  }
  if (count === 0) {
    return { minFretted: null, maxFretted: null, fretSpan: 0 };
  }
  return {
    minFretted: minF,
    maxFretted: maxF,
    fretSpan: count > 1 ? maxF - minF : 0,
  };
}

export function mapNotesToFretboardErgonomic(
  notes: GuitarNoteInput[],
  options: MapNotesToFretboardOptions,
): MapNotesToFretboardResult {
  const {
    strings,
    capo,
    fretCount,
    voicingMode,
    positionMode,
    manualAnchorFret,
    context,
    lockedByNoteId,
    contextOccupied,
  } = options;

  const placed: PlacedFretNote[] = [];
  const outOfRangeMidis: number[] = [];

  const isErgonomic = positionMode === 'ergonomic';
  const rawAnchor =
    manualAnchorFret !== null ? manualAnchorFret : (context?.anchorFret ?? capo + 1);
  const targetAnchor = isErgonomic
    ? Math.max(capo + 1, Math.min(fretCount, rawAnchor))
    : capo + 1;
  const isPinnedAnchor = isErgonomic && manualAnchorFret !== null;
  const isUpperAnchor = isErgonomic && targetAnchor >= capo + 4;
  const targetBoxLow = targetAnchor;
  const targetBoxHigh = Math.min(
    fretCount,
    targetAnchor + getHandBoxWidth(targetAnchor - capo),
  );

  if (voicingMode === 'all') {
    for (const note of notes) {
      let found = false;
      for (let s = 0; s < strings.length; s++) {
        const fret = note.midi - strings[s];
        if (fret >= capo && fret <= fretCount) {
          placed.push({
            noteId: note.id,
            stringIdx: s,
            fret,
            midi: note.midi,
            color: note.color,
            layerId: note.layerId,
          });
          found = true;
        }
      }
      if (!found) outOfRangeMidis.push(note.midi);
    }
    const summary = summarizeFrets(placed, capo);
    return {
      placed,
      outOfRangeMidis,
      resolvedAnchorFret: summary.minFretted ?? targetAnchor,
      ...summary,
    };
  }

  const lockedChoices: InternalChoice[] = [];
  const occupiedStrings = new Set<number>();
  const unlockedNotes: GuitarNoteInput[] = [];

  // Lock already-playing notes to their current (stringIdx, fret) to eliminate mid-sustain teleporting
  for (const note of notes) {
    const locked = lockedByNoteId?.get(note.id);
    if (
      locked &&
      locked.midi === note.midi &&
      locked.stringIdx >= 0 &&
      locked.stringIdx < strings.length &&
      locked.fret >= capo &&
      locked.fret <= fretCount &&
      strings[locked.stringIdx] + locked.fret === note.midi &&
      !occupiedStrings.has(locked.stringIdx)
    ) {
      occupiedStrings.add(locked.stringIdx);
      lockedChoices.push({ note, stringIdx: locked.stringIdx, fret: locked.fret });
      placed.push({
        noteId: note.id,
        stringIdx: locked.stringIdx,
        fret: locked.fret,
        midi: note.midi,
        color: note.color,
        layerId: note.layerId,
      });
    } else {
      unlockedNotes.push(note);
    }
  }

  const contextAnchorChoices: InternalChoice[] = [];
  if (contextOccupied) {
    for (const occ of contextOccupied) {
      if (
        occ.stringIdx >= 0 &&
        occ.stringIdx < strings.length &&
        occ.fret >= capo &&
        occ.fret <= fretCount &&
        !occupiedStrings.has(occ.stringIdx)
      ) {
        occupiedStrings.add(occ.stringIdx);
        contextAnchorChoices.push({
          note: {
            id: occ.noteId ?? `ctx_${occ.stringIdx}_${occ.fret}`,
            midi: occ.midi,
            color: occ.color,
            layerId: occ.layerId,
          },
          stringIdx: occ.stringIdx,
          fret: occ.fret,
        });
      }
    }
  }

  const prevStrings = context?.prevStringIndices ?? [];
  const prevMidis = context?.prevMidis ?? [];
  const prevMeanStr =
    prevStrings.length > 0
      ? prevStrings.reduce((acc, idx) => acc + idx, 0) / prevStrings.length
      : null;

  const resolveNextAnchor = (allPlaced: ReadonlyArray<{ fret: number }>): number => {
    if (isPinnedAnchor) return targetAnchor;
    if (!isErgonomic) {
      const { minFretted } = summarizeFrets(allPlaced, capo);
      return minFretted ?? capo + 1;
    }
    const { minFretted, maxFretted } = summarizeFrets(allPlaced, capo);
    if (minFretted === null || maxFretted === null) {
      return targetAnchor;
    }
    if (maxFretted <= capo + 4) return capo + 1;
    if (minFretted >= targetBoxLow && maxFretted <= targetBoxHigh) return targetAnchor;
    return Math.max(capo + 1, minFretted);
  };

  if (unlockedNotes.length === 0) {
    const summary = summarizeFrets(placed, capo);
    return {
      placed,
      outOfRangeMidis,
      resolvedAnchorFret: resolveNextAnchor(placed),
      ...summary,
    };
  }

  const playableItems: Array<{
    note: GuitarNoteInput;
    opts: Array<{ stringIdx: number; fret: number }>;
  }> = [];

  for (const note of unlockedNotes) {
    const opts: Array<{ stringIdx: number; fret: number }> = [];
    for (let s = 0; s < strings.length; s++) {
      if (occupiedStrings.has(s)) continue;
      const fret = note.midi - strings[s];
      if (fret >= capo && fret <= fretCount) {
        opts.push({ stringIdx: s, fret });
      }
    }
    if (opts.length === 0) {
      outOfRangeMidis.push(note.midi);
      continue;
    }

    opts.sort((a, b) => {
      if (isUpperAnchor) {
        const aInBox = a.fret >= targetBoxLow && a.fret <= targetBoxHigh ? 0 : a.fret === capo ? 1 : 2;
        const bInBox = b.fret >= targetBoxLow && b.fret <= targetBoxHigh ? 0 : b.fret === capo ? 1 : 2;
        if (aInBox !== bInBox) return aInBox - bInBox;
        const aDist = a.fret === capo ? 99 : Math.abs(a.fret - targetAnchor);
        const bDist = b.fret === capo ? 99 : Math.abs(b.fret - targetAnchor);
        if (aDist !== bDist) return aDist - bDist;
      } else if (a.fret !== b.fret) {
        return a.fret - b.fret;
      }

      if (prevMeanStr !== null) {
        const da = Math.abs(a.stringIdx - prevMeanStr);
        const db = Math.abs(b.stringIdx - prevMeanStr);
        if (da !== db) return da - db;
      }
      // Pitch-order tie-break independent of string array orientation
      return strings[a.stringIdx] - strings[b.stringIdx];
    });

    playableItems.push({ note, opts });
  }

  if (playableItems.length === 0) {
    const summary = summarizeFrets(placed, capo);
    return {
      placed,
      outOfRangeMidis,
      resolvedAnchorFret: resolveNextAnchor(placed),
      ...summary,
    };
  }

  playableItems.sort(
    (a, b) => a.opts.length - b.opts.length || a.note.midi - b.note.midi,
  );

  const anchorChoices = [...lockedChoices, ...contextAnchorChoices];
  const anchorFretted = anchorChoices.filter((c) => c.fret > capo);

  const scoreChoices = (newChoices: InternalChoice[]): number => {
    const all = anchorChoices.length > 0 ? [...anchorChoices, ...newChoices] : newChoices;
    let minFretted = Infinity;
    let maxFretted = -Infinity;
    let frettedCount = 0;
    let frettedOffsetSum = 0;
    let openCount = 0;

    for (const c of all) {
      if (c.fret === capo) {
        openCount += 1;
      } else {
        frettedCount += 1;
        frettedOffsetSum += c.fret - capo;
        if (c.fret < minFretted) minFretted = c.fret;
        if (c.fret > maxFretted) maxFretted = c.fret;
      }
    }

    const span = frettedCount > 1 ? maxFretted - minFretted : 0;
    const minOffset = frettedCount > 0 ? minFretted - capo : 0;
    const maxOffset = frettedCount > 0 ? maxFretted - capo : 0;
    const { comfortableSpan, maxReachSpan } = getPositionSpanLimits(minOffset);

    let spanPenalty = 0;
    if (span <= comfortableSpan) {
      spanPenalty = span * 2;
    } else if (span <= maxReachSpan) {
      spanPenalty =
        comfortableSpan * 2 +
        (minOffset <= 4 ? 520 : 260) +
        (span - comfortableSpan) * 180;
    } else {
      spanPenalty = 1200 + (span - maxReachSpan) * 4000;
    }

    // Penalize impossible >4-finger frettings (accounting for a single index barre at minFretted)
    let fingerPenalty = 0;
    if (frettedCount > 4) {
      let aboveMinCount = 0;
      for (const c of all) {
        if (c.fret > minFretted) aboveMinCount += 1;
      }
      const fingersRequired = 1 + aboveMinCount;
      if (fingersRequired > 4) {
        fingerPenalty = (fingersRequired - 4) * 350;
      }
    }

    // Hand anchor shift, nut area gravity, and open-string reward
    let positionScore = 0;
    if (isErgonomic) {
      const openReward = isUpperAnchor ? openCount * 12 : openCount * 44;
      if (frettedCount > 0) {
        const belowBox = Math.max(0, targetBoxLow - minFretted);
        const aboveBox = Math.max(0, maxFretted - targetBoxHigh);
        const outOfBoxShift = Math.max(belowBox, aboveBox);
        const shiftWeight = isPinnedAnchor ? 130 : 75;
        const centerDist = Math.abs(
          (minFretted + maxFretted) / 2 - (targetBoxLow + targetBoxHigh) / 2,
        );
        const nutPull = isPinnedAnchor
          ? Math.max(0, maxFretted - targetAnchor) * 10 +
            Math.abs(minFretted - targetAnchor) * 14
          : isUpperAnchor
            ? Math.max(0, maxFretted - targetBoxHigh) * 18 + maxOffset * 4
            : maxOffset * 22 + frettedOffsetSum * 4;
        positionScore =
          outOfBoxShift * shiftWeight + centerDist * 8 + nutPull - openReward;
      } else {
        const upperOpenBreak = isUpperAnchor ? (targetAnchor - (capo + 3)) * 28 : 0;
        positionScore = upperOpenBreak - openReward;
      }
    } else {
      positionScore = maxOffset * 38 + frettedOffsetSum * 6 - openCount * 44;
    }

    // String adjacency for chords (penalize interior string skips)
    let stringSkipPenalty = 0;
    if (all.length > 1) {
      const sortedStr = [...all].sort((a, b) => a.stringIdx - b.stringIdx);
      for (let i = 1; i < sortedStr.length; i++) {
        const gap = sortedStr[i].stringIdx - sortedStr[i - 1].stringIdx - 1;
        if (gap > 0) stringSkipPenalty += gap * 14;
      }
    }

    // Natural pitch/register ordering across strings (works with any custom or reversed tuning)
    let crossingPenalty = 0;
    if (all.length > 1) {
      const byMidi = [...all].sort((a, b) => a.note.midi - b.note.midi);
      for (let i = 0; i < byMidi.length; i++) {
        for (let j = i + 1; j < byMidi.length; j++) {
          if (
            byMidi[i].note.midi < byMidi[j].note.midi &&
            strings[byMidi[i].stringIdx] > strings[byMidi[j].stringIdx]
          ) {
            crossingPenalty += 70;
          }
        }
      }
    }

    // Sequential string & ascending/descending line continuity
    let continuityPenalty = 0;
    if (
      isErgonomic &&
      prevMeanStr !== null &&
      newChoices.length <= 2 &&
      prevStrings.length <= 2
    ) {
      const curMeanStr =
        newChoices.reduce((acc, c) => acc + c.stringIdx, 0) / newChoices.length;
      const strJump = Math.abs(curMeanStr - prevMeanStr);
      if (strJump > 1) {
        continuityPenalty += (strJump - 1) * 14;
      }
      if (newChoices.length === 1 && prevMidis.length === 1) {
        const dMidi = newChoices[0].note.midi - prevMidis[0];
        const dStrPitch = strings[newChoices[0].stringIdx] - strings[prevStrings[0]];
        if ((dMidi > 0 && dStrPitch < 0) || (dMidi < 0 && dStrPitch > 0)) {
          continuityPenalty += 24;
        }
      }
    }

    return (
      spanPenalty +
      fingerPenalty +
      positionScore +
      stringSkipPenalty +
      crossingPenalty +
      continuityPenalty
    );
  };

  // Phase A: Search ergonomic hand-position windows (Pass 1 = comfortable reach, Pass 2 = 1-fret stretch)
  const runWindowSearch = (allowStretch: boolean): InternalChoice[] => {
    let bestChoices: InternalChoice[] = [];
    let bestScore = Infinity;

    const firstPosStart = capo + 1;
    const maxWindowStart = Math.max(firstPosStart, fretCount - 3);

    for (let wStart = firstPosStart; wStart <= maxWindowStart; wStart++) {
      const baseWidth = getHandBoxWidth(wStart - capo);
      const wEnd = Math.min(fretCount, wStart + baseWidth + (allowStretch ? 1 : 0));
      if (anchorFretted.some((c) => c.fret < wStart || c.fret > wEnd)) continue;

      const windowOpts = playableItems.map((item) =>
        item.opts.filter((o) => o.fret === capo || (o.fret >= wStart && o.fret <= wEnd)),
      );
      if (windowOpts.some((opts) => opts.length === 0)) continue;

      const used = new Set<number>(occupiedStrings);
      const current: InternalChoice[] = [];
      let steps = 0;

      const dfsWindow = (idx: number) => {
        if (++steps > 1400) return;
        if (idx === playableItems.length) {
          const sc = scoreChoices(current);
          if (sc < bestScore) {
            bestScore = sc;
            bestChoices = [...current];
          }
          return;
        }
        const item = playableItems[idx];
        for (const opt of windowOpts[idx]) {
          if (used.has(opt.stringIdx)) continue;
          used.add(opt.stringIdx);
          current.push({ note: item.note, stringIdx: opt.stringIdx, fret: opt.fret });
          dfsWindow(idx + 1);
          current.pop();
          used.delete(opt.stringIdx);
        }
      };

      dfsWindow(0);
    }

    return bestChoices;
  };

  let bestFullChoices = runWindowSearch(false);
  if (bestFullChoices.length === 0) {
    bestFullChoices = runWindowSearch(true);
  }

  if (bestFullChoices.length > 0) {
    for (const c of bestFullChoices) {
      placed.push({
        noteId: c.note.id,
        stringIdx: c.stringIdx,
        fret: c.fret,
        midi: c.note.midi,
        color: c.note.color,
        layerId: c.note.layerId,
      });
    }
    const summary = summarizeFrets(placed, capo);
    return {
      placed,
      outOfRangeMidis,
      resolvedAnchorFret: resolveNextAnchor(placed),
      ...summary,
    };
  }

  // Phase B: Fallback when notes exceed a single hand reach or available free strings
  let bestPartialChoices: InternalChoice[] = [];
  let bestPartialRank = -Infinity;
  const usedFallback = new Set<number>(occupiedStrings);
  const curFallback: InternalChoice[] = [];
  let fallbackSteps = 0;

  const dfsFallback = (idx: number) => {
    if (++fallbackSteps > 1800) return;
    if (curFallback.length + (playableItems.length - idx) < bestPartialChoices.length) {
      return;
    }
    if (idx === playableItems.length) {
      const rank = curFallback.length * 100000 - scoreChoices(curFallback);
      if (rank > bestPartialRank) {
        bestPartialRank = rank;
        bestPartialChoices = [...curFallback];
      }
      return;
    }
    const item = playableItems[idx];
    let placedAny = false;
    for (const opt of item.opts) {
      if (usedFallback.has(opt.stringIdx)) continue;
      placedAny = true;
      usedFallback.add(opt.stringIdx);
      curFallback.push({ note: item.note, stringIdx: opt.stringIdx, fret: opt.fret });
      dfsFallback(idx + 1);
      curFallback.pop();
      usedFallback.delete(opt.stringIdx);
    }
    if (!placedAny || playableItems.length + occupiedStrings.size > strings.length) {
      dfsFallback(idx + 1);
    }
  };

  dfsFallback(0);

  for (const c of bestPartialChoices) {
    placed.push({
      noteId: c.note.id,
      stringIdx: c.stringIdx,
      fret: c.fret,
      midi: c.note.midi,
      color: c.note.color,
      layerId: c.note.layerId,
    });
  }

  const summary = summarizeFrets(placed, capo);
  return {
    placed,
    outOfRangeMidis,
    resolvedAnchorFret: resolveNextAnchor(placed),
    ...summary,
  };
}
