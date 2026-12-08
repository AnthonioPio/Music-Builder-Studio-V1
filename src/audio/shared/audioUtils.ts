interface NoiseBuffers {
  white: AudioBuffer;
  impulseCache: Map<string, AudioBuffer>;
}

const contextNoiseCache = new WeakMap<BaseAudioContext, NoiseBuffers>();

export function midiToFreq(midi: number, referencePitchHz = 440): number {
  const safeRef =
    Number.isFinite(referencePitchHz) && referencePitchHz > 0 ? referencePitchHz : 440;
  return safeRef * Math.pow(2, (midi - 69) / 12);
}

export function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let cache = contextNoiseCache.get(ctx);
  if (!cache) {
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    cache = { white: buf, impulseCache: new Map() };
    contextNoiseCache.set(ctx, cache);
  }
  return cache.white;
}

export function getReverbImpulse(
  ctx: BaseAudioContext,
  decay: number,
  dampFreq: number,
): AudioBuffer {
  let cache = contextNoiseCache.get(ctx);
  if (!cache) {
    getNoiseBuffer(ctx);
    cache = contextNoiseCache.get(ctx)!;
  }
  const key = `${decay.toFixed(2)}_${Math.round(dampFreq)}`;
  const existing = cache.impulseCache.get(key);
  if (existing) return existing;

  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * Math.min(6, Math.max(0.25, decay))));
  const impulse = ctx.createBuffer(2, length, sampleRate);
  const dampFactor = Math.min(1, Math.max(0.05, dampFreq / 14000));

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.3);
      const white = Math.random() * 2 - 1;
      lp = lp + dampFactor * (white - lp);
      data[i] = lp * env;
    }
  }
  cache.impulseCache.set(key, impulse);
  return impulse;
}

export function makeDistortionCurve(
  amount: number,
  asymmetric = false,
): Float32Array<ArrayBuffer> {
  const n = 2048;
  const buffer = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buffer);
  const k = Math.max(1, amount);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    if (asymmetric && x > 0) {
      curve[i] = Math.tanh(x * (1 + k * 0.08));
    } else {
      curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    }
  }
  return curve;
}

export function makeBitcrusherCurve(bits: number): Float32Array<ArrayBuffer> {
  const n = 2048;
  const buffer = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buffer);
  const steps = Math.pow(2, Math.max(2, Math.min(16, Math.round(bits))) - 1);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.round(x * steps) / steps;
  }
  return curve;
}

export function scheduleNoiseBurst(
  ctx: BaseAudioContext,
  dest: AudioNode,
  startTime: number,
  duration: number,
  filterType: BiquadFilterType,
  freq: number,
  q: number,
  peakGain: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, startTime);
  filter.Q.setValueAtTime(q, startTime);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.008, duration * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(startTime);
  src.stop(startTime + duration + 0.02);
}
