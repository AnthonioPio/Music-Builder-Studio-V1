import { scheduleNoiseBurst } from './audioUtils';
import type { InstrumentNoteContext } from '../instruments/types';

export interface PartialSpec {
  mult: number;
  type: OscillatorType;
  gain: number;
  detuneCents?: number;
}

export interface ToneVoiceConfig {
  partials: PartialSpec[];
  attackSec: number;
  decaySec: number;
  sustainLevel: number;
  releaseSec: number;
  gainScale: number;
  filterType?: BiquadFilterType;
  filterFreqStart?: number;
  filterFreqRatio?: number;
  filterFreqEnd?: number;
  filterQ?: number;
  vibratoHz?: number;
  vibratoDepthRatio?: number;
  vibratoDelaySec?: number;
  pitchSlideFromRatio?: number;
  pitchSlideSec?: number;
  noiseBurst?: {
    durationSec: number;
    filterType: BiquadFilterType;
    freq: number;
    freqRatio?: number;
    q: number;
    gain: number;
  };
  decayOnly?: boolean;
}

export function scheduleToneVoice(
  { ctx, destination, freq, startTime, durationSec, velocity }: InstrumentNoteContext,
  cfg: ToneVoiceConfig,
): void {
  const peak = Math.max(0.02, velocity * cfg.gainScale);
  const attack = Math.max(0.002, Math.min(durationSec * 0.65, cfg.attackSec));
  const release = Math.max(0.03, cfg.releaseSec);
  const effectiveDur = cfg.decayOnly
    ? Math.max(0.08, Math.min(durationSec + release, cfg.decaySec + release))
    : durationSec;
  const stopTime = startTime + effectiveDur + release + 0.06;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(peak, startTime + attack);

  if (cfg.decayOnly) {
    const midTime = startTime + attack + Math.max(0.04, cfg.decaySec * 0.45);
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.0002, peak * Math.max(0.05, cfg.sustainLevel)),
      midTime,
    );
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + effectiveDur + release);
  } else {
    const decayEnd = Math.min(startTime + durationSec, startTime + attack + cfg.decaySec);
    const sustainGain = Math.max(0.0002, peak * Math.max(0.02, cfg.sustainLevel));
    if (decayEnd > startTime + attack + 0.004) {
      env.gain.exponentialRampToValueAtTime(sustainGain, decayEnd);
    } else {
      env.gain.setValueAtTime(sustainGain, startTime + durationSec);
    }
    env.gain.setValueAtTime(sustainGain, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + release);
  }

  let inputNode: AudioNode = env;
  if (cfg.filterType) {
    const filter = ctx.createBiquadFilter();
    filter.type = cfg.filterType;
    const fStart = Math.max(
      120,
      Math.min(
        18000,
        (cfg.filterFreqStart ?? 900) + freq * (cfg.filterFreqRatio ?? 3.2) + velocity * 1400,
      ),
    );
    const fEnd = Math.max(
      120,
      Math.min(14000, cfg.filterFreqEnd ?? Math.max(260, freq * 2.0)),
    );
    filter.frequency.setValueAtTime(fStart, startTime);
    if (filter.type === 'lowpass' && fEnd < fStart) {
      filter.frequency.exponentialRampToValueAtTime(
        fEnd,
        startTime + Math.min(2.4, effectiveDur + release * 0.5),
      );
    }
    filter.Q.setValueAtTime(cfg.filterQ ?? 0.9, startTime);
    filter.connect(env);
    inputNode = filter;
  }

  env.connect(destination);

  let vibNode: OscillatorNode | null = null;
  let vibGain: GainNode | null = null;
  if (cfg.vibratoHz && cfg.vibratoDepthRatio) {
    vibNode = ctx.createOscillator();
    vibNode.type = 'sine';
    vibNode.frequency.setValueAtTime(cfg.vibratoHz, startTime);
    vibGain = ctx.createGain();
    const vibDelay = cfg.vibratoDelaySec ?? 0.08;
    vibGain.gain.setValueAtTime(0.0001, startTime);
    vibGain.gain.linearRampToValueAtTime(freq * cfg.vibratoDepthRatio, startTime + vibDelay + 0.08);
    vibNode.connect(vibGain);
    vibNode.start(startTime);
    vibNode.stop(stopTime);
  }

  for (const p of cfg.partials) {
    const osc = ctx.createOscillator();
    osc.type = p.type;
    const targetFreq = Math.max(20, Math.min(18000, freq * p.mult));
    if (cfg.pitchSlideFromRatio && cfg.pitchSlideSec) {
      osc.frequency.setValueAtTime(
        Math.max(20, Math.min(18000, targetFreq * cfg.pitchSlideFromRatio)),
        startTime,
      );
      osc.frequency.exponentialRampToValueAtTime(targetFreq, startTime + cfg.pitchSlideSec);
    } else {
      osc.frequency.setValueAtTime(targetFreq, startTime);
    }
    if (p.detuneCents) {
      osc.detune.setValueAtTime(p.detuneCents, startTime);
    }
    if (vibGain) {
      vibGain.connect(osc.frequency);
    }
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(p.gain, startTime);
    osc.connect(pg);
    pg.connect(inputNode);
    osc.start(startTime);
    osc.stop(stopTime);
  }

  if (cfg.noiseBurst) {
    const nFreq = Math.max(
      120,
      Math.min(14000, cfg.noiseBurst.freqRatio ? freq * cfg.noiseBurst.freqRatio : cfg.noiseBurst.freq),
    );
    scheduleNoiseBurst(
      ctx,
      inputNode,
      startTime,
      cfg.noiseBurst.durationSec,
      cfg.noiseBurst.filterType,
      nFreq,
      cfg.noiseBurst.q,
      velocity * cfg.noiseBurst.gain,
    );
  }
}

export interface DrumVoiceConfig {
  baseFreq: number;
  pitchFollowRatio?: number;
  sweepStartMult?: number;
  sweepSec?: number;
  decaySec: number;
  toneGain: number;
  partials?: Array<{ ratio: number; type: OscillatorType; gain: number; decayMult?: number }>;
  noise?: {
    durationSec: number;
    filterType: BiquadFilterType;
    freq: number;
    q: number;
    gain: number;
    delaySec?: number;
  };
  secondaryNoise?: {
    durationSec: number;
    filterType: BiquadFilterType;
    freq: number;
    q: number;
    gain: number;
    delaySec?: number;
  };
}

export function scheduleDrumVoice(
  { ctx, destination, freq, startTime, velocity }: InstrumentNoteContext,
  cfg: DrumVoiceConfig,
): void {
  const follow = cfg.pitchFollowRatio ?? 0;
  const f0 = Math.max(
    32,
    Math.min(6000, cfg.baseFreq * (1 - follow) + Math.min(2400, freq) * follow),
  );
  const partials = cfg.partials ?? [{ ratio: 1, type: 'sine', gain: 1, decayMult: 1 }];

  for (const p of partials) {
    const osc = ctx.createOscillator();
    osc.type = p.type;
    const pFreq = Math.max(24, Math.min(16000, f0 * p.ratio));
    if (cfg.sweepStartMult && cfg.sweepSec) {
      osc.frequency.setValueAtTime(Math.min(16000, pFreq * cfg.sweepStartMult), startTime);
      osc.frequency.exponentialRampToValueAtTime(pFreq, startTime + cfg.sweepSec);
    } else {
      osc.frequency.setValueAtTime(pFreq, startTime);
    }

    const dSec = Math.max(0.03, cfg.decaySec * (p.decayMult ?? 1));
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.01, velocity * cfg.toneGain * p.gain), startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + dSec);

    osc.connect(env);
    env.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + dSec + 0.04);
  }

  if (cfg.noise) {
    scheduleNoiseBurst(
      ctx,
      destination,
      startTime + (cfg.noise.delaySec ?? 0),
      cfg.noise.durationSec,
      cfg.noise.filterType,
      cfg.noise.freq,
      cfg.noise.q,
      velocity * cfg.noise.gain,
    );
  }

  if (cfg.secondaryNoise) {
    scheduleNoiseBurst(
      ctx,
      destination,
      startTime + (cfg.secondaryNoise.delaySec ?? 0),
      cfg.secondaryNoise.durationSec,
      cfg.secondaryNoise.filterType,
      cfg.secondaryNoise.freq,
      cfg.secondaryNoise.q,
      velocity * cfg.secondaryNoise.gain,
    );
  }
}
