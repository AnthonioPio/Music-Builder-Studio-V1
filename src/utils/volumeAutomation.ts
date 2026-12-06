import type {
  Layer,
  LayerVolumePoint,
  Section,
  SectionVolumePoint,
} from '../types/music';

function interpolatePoints(
  points: Array<{ x: number; y: number }>,
  x: number,
  fallback: number,
): number {
  if (points.length === 0) return fallback;
  if (points.length === 1) return points[0].y;
  if (x <= points[0].x) return points[0].y;
  const last = points[points.length - 1];
  if (x >= last.x) return last.y;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (x >= a.x && x <= b.x) {
      const span = b.x - a.x;
      if (span <= 0.00001) return b.y;
      const t = (x - a.x) / span;
      return a.y + (b.y - a.y) * t;
    }
  }
  return last.y;
}

export function getSortedLayerEnvelope(layer: Layer): LayerVolumePoint[] {
  const pts = layer.volumeEnvelope;
  if (!pts || pts.length === 0) return [];
  return [...pts].sort((a, b) => a.beat - b.beat);
}

export function getSortedSectionEnvelope(section: Section): SectionVolumePoint[] {
  const pts = section.volumeEnvelope;
  if (!pts || pts.length === 0) return [];
  return [...pts].sort((a, b) => a.progress - b.progress);
}

export function evaluateLayerEnvelopeAtBeat(layer: Layer, beat: number): number {
  const sorted = getSortedLayerEnvelope(layer);
  if (sorted.length === 0) return 1;
  return Math.max(
    0,
    Math.min(
      1.5,
      interpolatePoints(
        sorted.map((p) => ({ x: p.beat, y: p.volume })),
        beat,
        1,
      ),
    ),
  );
}

export function evaluateSectionEnvelopeAtBeat(
  section: Section,
  beat: number,
  beatsPerBar: number,
): number {
  const sorted = getSortedSectionEnvelope(section);
  if (sorted.length === 0) return 1;
  const secStart = (section.barFrom - 1) * beatsPerBar;
  const secEnd = section.barTo * beatsPerBar;
  const span = Math.max(0.0001, secEnd - secStart);
  const progress = Math.max(0, Math.min(1, (beat - secStart) / span));
  return Math.max(
    0,
    Math.min(
      1.5,
      interpolatePoints(
        sorted.map((p) => ({ x: p.progress, y: p.volume })),
        progress,
        1,
      ),
    ),
  );
}

/**
 * Computes piecewise-linear gain checkpoints (beat, multiplier) across [startBeat, endBeat]
 * combining layer volume envelope + active section base volume & section volume envelopes.
 */
export function computeCombinedVolumeCheckpoints(
  layer: Layer,
  sections: Section[],
  beatsPerBar: number,
  startBeat: number,
  endBeat: number,
): Array<{ beat: number; gain: number }> {
  const evalAt = (b: number): number => {
    const layerMult = evaluateLayerEnvelopeAtBeat(layer, b);
    let secMult = 1;
    if (sections.length > 0) {
      for (const sec of sections) {
        const sStart = (sec.barFrom - 1) * beatsPerBar;
        const sEnd = sec.barTo * beatsPerBar;
        if (b >= sStart - 0.0001 && b <= sEnd + 0.0001) {
          if (sec.enabled === false) {
            return 0;
          }
          const baseSecVol = typeof sec.volume === 'number' ? Math.max(0, sec.volume) : 1;
          const envSecVol = evaluateSectionEnvelopeAtBeat(sec, b, beatsPerBar);
          secMult *= baseSecVol * envSecVol;
        }
      }
    }
    return Math.max(0, layerMult * secMult);
  };

  const sampleBeats = new Set<number>([startBeat, endBeat]);

  for (const pt of getSortedLayerEnvelope(layer)) {
    if (pt.beat > startBeat + 0.0001 && pt.beat < endBeat - 0.0001) {
      sampleBeats.add(pt.beat);
    }
  }

  for (const sec of sections) {
    const sStart = (sec.barFrom - 1) * beatsPerBar;
    const sEnd = sec.barTo * beatsPerBar;
    if (sEnd < startBeat - 0.0001 || sStart > endBeat + 0.0001) continue;
    const span = Math.max(0.0001, sEnd - sStart);
    for (const pt of getSortedSectionEnvelope(sec)) {
      const b = sStart + pt.progress * span;
      if (b > startBeat + 0.0001 && b < endBeat - 0.0001) {
        sampleBeats.add(b);
      }
    }
  }

  const orderedBeats = Array.from(sampleBeats).sort((a, b) => a - b);
  return orderedBeats.map((beat) => ({ beat, gain: evalAt(beat) }));
}
