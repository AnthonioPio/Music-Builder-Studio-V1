import type { BeatSegment } from '../constants/audioCatalog';
import type { SpeedPoint } from '../types/music';

export const MIN_SPEED_BPM = 20;
export const MAX_SPEED_BPM = 320;

export function clampBpm(bpm: number, fallback = 120): number {
  if (!Number.isFinite(bpm)) return Math.max(MIN_SPEED_BPM, Math.min(MAX_SPEED_BPM, fallback));
  return Math.max(MIN_SPEED_BPM, Math.min(MAX_SPEED_BPM, Math.round(bpm * 10) / 10));
}

export function getSortedSpeedEnvelope(speedEnvelope?: SpeedPoint[]): SpeedPoint[] {
  if (!speedEnvelope || speedEnvelope.length === 0) return [];
  return [...speedEnvelope].sort((a, b) => a.beat - b.beat);
}

export function evaluateSpeedAtBeat(
  baseBpm: number,
  speedEnvelope: SpeedPoint[] | undefined,
  beat: number,
): number {
  const safeBase = clampBpm(baseBpm, 120);
  const pts = getSortedSpeedEnvelope(speedEnvelope);
  if (pts.length === 0) return safeBase;
  if (pts.length === 1) return clampBpm(pts[0].bpm, safeBase);
  if (beat <= pts[0].beat) return clampBpm(pts[0].bpm, safeBase);
  const last = pts[pts.length - 1];
  if (beat >= last.beat) return clampBpm(last.bpm, safeBase);

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (beat >= a.beat && beat <= b.beat) {
      const span = b.beat - a.beat;
      if (span <= 0.00001) return clampBpm(b.bpm, safeBase);
      const t = (beat - a.beat) / span;
      const ba = clampBpm(a.bpm, safeBase);
      const bb = clampBpm(b.bpm, safeBase);
      return ba + (bb - ba) * t;
    }
  }
  return clampBpm(last.bpm, safeBase);
}

export interface PlayableTimeInterval {
  playableStart: number;
  playableEnd: number;
  songStart: number;
  songEnd: number;
  startBpm: number;
  endBpm: number;
  timeStartSec: number;
  timeEndSec: number;
}

export interface PlayableTimeMap {
  intervals: PlayableTimeInterval[];
  totalPlayableBeats: number;
  totalDurationSec: number;
}

function integrateLinearBpmSegmentSec(beatSpan: number, bpmA: number, bpmB: number): number {
  if (beatSpan <= 0) return 0;
  const safeA = Math.max(MIN_SPEED_BPM, bpmA);
  const safeB = Math.max(MIN_SPEED_BPM, bpmB);
  if (Math.abs(safeB - safeA) < 0.001) {
    return (60 * beatSpan) / safeA;
  }
  return ((60 * beatSpan) / (safeB - safeA)) * Math.log(safeB / safeA);
}

function invertLinearBpmSegmentBeatOffset(
  elapsedSec: number,
  beatSpan: number,
  bpmA: number,
  bpmB: number,
): number {
  if (elapsedSec <= 0 || beatSpan <= 0) return 0;
  const safeA = Math.max(MIN_SPEED_BPM, bpmA);
  const safeB = Math.max(MIN_SPEED_BPM, bpmB);
  if (Math.abs(safeB - safeA) < 0.001) {
    return Math.min(beatSpan, (elapsedSec * safeA) / 60);
  }
  const slope = (safeB - safeA) / beatSpan;
  const offset = (safeA / slope) * (Math.exp((slope * elapsedSec) / 60) - 1);
  return Math.max(0, Math.min(beatSpan, offset));
}

export function buildPlayableTimeMap(
  segments: BeatSegment[],
  baseBpm: number,
  speedEnvelope?: SpeedPoint[],
): PlayableTimeMap {
  const safeBase = clampBpm(baseBpm, 120);
  const pts = getSortedSpeedEnvelope(speedEnvelope);
  const intervals: PlayableTimeInterval[] = [];

  let timeCursor = 0;
  let totalPlayableBeats = 0;

  for (const seg of segments) {
    const segSpan = seg.endBeat - seg.startBeat;
    if (segSpan <= 0.00001) continue;

    const splitBeats = new Set<number>([seg.startBeat, seg.endBeat]);
    for (const pt of pts) {
      if (pt.beat > seg.startBeat + 0.00001 && pt.beat < seg.endBeat - 0.00001) {
        splitBeats.add(pt.beat);
      }
    }

    const ordered = Array.from(splitBeats).sort((a, b) => a - b);
    for (let i = 0; i < ordered.length - 1; i++) {
      const s0 = ordered[i];
      const s1 = ordered[i + 1];
      const span = s1 - s0;
      if (span <= 0.00001) continue;

      const p0 = seg.playableStart + (s0 - seg.startBeat);
      const p1 = seg.playableStart + (s1 - seg.startBeat);
      const b0 = evaluateSpeedAtBeat(safeBase, pts, s0);
      const b1 = evaluateSpeedAtBeat(safeBase, pts, s1);
      const dur = integrateLinearBpmSegmentSec(span, b0, b1);

      intervals.push({
        playableStart: p0,
        playableEnd: p1,
        songStart: s0,
        songEnd: s1,
        startBpm: b0,
        endBpm: b1,
        timeStartSec: timeCursor,
        timeEndSec: timeCursor + dur,
      });
      timeCursor += dur;
      totalPlayableBeats = Math.max(totalPlayableBeats, p1);
    }
  }

  return {
    intervals,
    totalPlayableBeats,
    totalDurationSec: timeCursor,
  };
}

export function playableOffsetToTimeSec(offsetBeat: number, map: PlayableTimeMap): number {
  const { intervals, totalDurationSec } = map;
  if (intervals.length === 0 || offsetBeat <= 0) return 0;

  for (const iv of intervals) {
    if (offsetBeat <= iv.playableEnd + 0.00001) {
      const localBeat = Math.max(0, offsetBeat - iv.playableStart);
      const span = iv.playableEnd - iv.playableStart;
      if (localBeat >= span) return iv.timeEndSec;
      const localBpmEnd =
        iv.startBpm + ((iv.endBpm - iv.startBpm) * localBeat) / Math.max(0.00001, span);
      return iv.timeStartSec + integrateLinearBpmSegmentSec(localBeat, iv.startBpm, localBpmEnd);
    }
  }
  return totalDurationSec;
}

export function timeSecToPlayableOffset(timeSec: number, map: PlayableTimeMap): number {
  const { intervals, totalPlayableBeats } = map;
  if (intervals.length === 0 || timeSec <= 0) return 0;

  for (const iv of intervals) {
    if (timeSec <= iv.timeEndSec + 0.000001) {
      const localSec = Math.max(0, timeSec - iv.timeStartSec);
      const span = iv.playableEnd - iv.playableStart;
      if (timeSec >= iv.timeEndSec) return iv.playableEnd;
      return (
        iv.playableStart +
        invertLinearBpmSegmentBeatOffset(localSec, span, iv.startBpm, iv.endBpm)
      );
    }
  }
  return totalPlayableBeats;
}
