import * as Tone from 'tone';
import { midiToFreq } from '../constants/audioCatalog';
import type {
  BarFade,
  CustomToneEffect,
  EffectId,
  EffectParamValues,
  InstrumentId,
  Layer,
  NoteItem,
  ProjectData,
} from '../types/music';
import { wouldCreateCycle } from '../utils/toneGraph';
import { encodeWavFromAudioBuffer } from './wavEncoder';

interface NoiseBuffers {
  white: AudioBuffer;
  impulseCache: Map<string, AudioBuffer>;
}

const contextNoiseCache = new WeakMap<BaseAudioContext, NoiseBuffers>();

function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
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

function getReverbImpulse(ctx: BaseAudioContext, decay: number, dampFreq: number): AudioBuffer {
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

function makeDistortionCurve(amount: number, asymmetric = false): Float32Array<ArrayBuffer> {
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

function makeBitcrusherCurve(bits: number): Float32Array<ArrayBuffer> {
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

export interface EffectChainResult {
  input: AudioNode;
  output: AudioNode;
  cleanup: () => void;
}

export function buildEffectChain(
  ctx: BaseAudioContext,
  effectId: EffectId,
  enabled: boolean,
  params: EffectParamValues | undefined,
): EffectChainResult {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const stoppable: OscillatorNode[] = [];
  const p = params ?? {};

  const num = (k: string, def: number): number => {
    const v = p[k];
    return typeof v === 'number' && !Number.isNaN(v) ? v : def;
  };
  const bool = (k: string, def: boolean): boolean => {
    const v = p[k];
    return typeof v === 'boolean' ? v : def;
  };

  if (!enabled || effectId === 'none') {
    const gain = effectId === 'none' ? num('outputGain', 1) : 1;
    input.gain.value = gain;
    input.connect(output);
    return { input, output, cleanup: () => {} };
  }

  switch (effectId) {
    case 'eq': {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      low.gain.value = num('lowGain', 2);

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = num('midFreq', 1000);
      mid.Q.value = bool('warmth', true) ? 0.9 : 1.6;
      mid.gain.value = num('midGain', 0);

      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4800;
      high.gain.value = num('highGain', 2.5);

      input.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(output);
      break;
    }

    case 'compressor': {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = num('threshold', -20);
      comp.ratio.value = num('ratio', 4);
      comp.attack.value = num('attack', 0.01);
      comp.release.value = num('release', 0.25);
      comp.knee.value = 12;

      const makeup = ctx.createGain();
      makeup.gain.value = bool('makeup', true) ? 1.35 : 1.0;

      input.connect(comp);
      comp.connect(makeup);
      makeup.connect(output);
      break;
    }

    case 'reverb': {
      const mix = num('mix', 0.35);
      const decay = num('decay', 2.2);
      const damp = num('damp', 5500);
      const preDelayOn = bool('preDelay', true);

      const dry = ctx.createGain();
      dry.gain.value = 1 - mix * 0.45;
      const wet = ctx.createGain();
      wet.gain.value = mix;

      const convolver = ctx.createConvolver();
      convolver.buffer = getReverbImpulse(ctx, decay, damp);

      input.connect(dry);
      dry.connect(output);

      if (preDelayOn) {
        const pre = ctx.createDelay(0.1);
        pre.delayTime.value = 0.022;
        input.connect(pre);
        pre.connect(convolver);
      } else {
        input.connect(convolver);
      }
      convolver.connect(wet);
      wet.connect(output);
      break;
    }

    case 'delay': {
      const time = num('time', 0.32);
      const feedbackVal = num('feedback', 0.38);
      const mix = num('mix', 0.3);
      const damped = bool('pingPong', true);

      const dry = ctx.createGain();
      dry.gain.value = 1;
      const wet = ctx.createGain();
      wet.gain.value = mix;

      const delayNode = ctx.createDelay(2.0);
      delayNode.delayTime.value = time;

      const fb = ctx.createGain();
      fb.gain.value = feedbackVal;

      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = damped ? 3200 : 16000;

      input.connect(dry);
      dry.connect(output);

      input.connect(delayNode);
      delayNode.connect(tone);
      tone.connect(fb);
      fb.connect(delayNode);
      tone.connect(wet);
      wet.connect(output);
      break;
    }

    case 'saturation': {
      const drive = num('drive', 35);
      const toneFreq = num('tone', 7500);
      const mix = num('mix', 0.7);
      const soft = bool('softClip', true);

      const dry = ctx.createGain();
      dry.gain.value = 1 - mix;
      const wet = ctx.createGain();
      wet.gain.value = mix;

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(drive * 0.6, !soft);
      shaper.oversample = '2x';

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = toneFreq;

      input.connect(dry);
      dry.connect(output);
      input.connect(shaper);
      shaper.connect(lp);
      lp.connect(wet);
      wet.connect(output);
      break;
    }

    case 'distortion': {
      const drive = num('drive', 55);
      const toneFreq = num('tone', 4200);
      const level = num('level', 0.65);
      const asym = bool('hardClip', false);

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(drive * 2.4, asym);
      shaper.oversample = '4x';

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = toneFreq;

      const outGain = ctx.createGain();
      outGain.gain.value = level;

      input.connect(shaper);
      shaper.connect(lp);
      lp.connect(outGain);
      outGain.connect(output);
      break;
    }

    case 'limiter': {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = num('ceiling', -1);
      comp.ratio.value = 20;
      comp.knee.value = 0;
      comp.attack.value = bool('lookahead', true) ? 0.001 : 0.006;
      comp.release.value = num('release', 0.08);
      input.connect(comp);
      comp.connect(output);
      break;
    }

    case 'gate': {
      const threshold = num('threshold', -42);
      const tightness = num('tightness', 0.6);
      const smooth = bool('softKnee', true);
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = threshold;
      comp.ratio.value = 1 + tightness * 8;
      comp.knee.value = smooth ? 18 : 2;
      comp.attack.value = 0.003;
      comp.release.value = 0.06;
      const trim = ctx.createGain();
      trim.gain.value = 1.0 - tightness * 0.12;
      input.connect(comp);
      comp.connect(trim);
      trim.connect(output);
      break;
    }

    case 'chorus': {
      const rate = num('rate', 1.4);
      const depth = num('depth', 0.006);
      const mix = num('mix', 0.45);
      const stereo = bool('stereo', true);

      const dry = ctx.createGain();
      dry.gain.value = 1 - mix * 0.35;
      const wet = ctx.createGain();
      wet.gain.value = mix;

      const delayL = ctx.createDelay(0.08);
      delayL.delayTime.value = 0.022;
      const delayR = ctx.createDelay(0.08);
      delayR.delayTime.value = stereo ? 0.029 : 0.022;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = rate;
      const lfoGainL = ctx.createGain();
      lfoGainL.gain.value = depth;
      const lfoGainR = ctx.createGain();
      lfoGainR.gain.value = stereo ? -depth : depth;

      lfo.connect(lfoGainL);
      lfo.connect(lfoGainR);
      lfoGainL.connect(delayL.delayTime);
      lfoGainR.connect(delayR.delayTime);
      lfo.start();
      stoppable.push(lfo);

      input.connect(dry);
      dry.connect(output);
      input.connect(delayL);
      input.connect(delayR);
      delayL.connect(wet);
      delayR.connect(wet);
      wet.connect(output);
      break;
    }

    case 'flanger': {
      const rate = num('rate', 0.45);
      const depth = num('depth', 0.003);
      const feedbackVal = num('feedback', 0.55);
      const invert = bool('invert', false);

      const delay = ctx.createDelay(0.05);
      delay.delayTime.value = 0.005;

      const fb = ctx.createGain();
      fb.gain.value = invert ? -feedbackVal : feedbackVal;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = rate;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = depth;
      lfo.connect(lfoGain);
      lfoGain.connect(delay.delayTime);
      lfo.start();
      stoppable.push(lfo);

      const dry = ctx.createGain();
      dry.gain.value = 0.7;
      const wet = ctx.createGain();
      wet.gain.value = 0.7;

      input.connect(dry);
      dry.connect(output);
      input.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(output);
      break;
    }

    case 'phaser': {
      const rate = num('rate', 0.8);
      const baseFreq = num('baseFreq', 900);
      const q = num('q', 3.5);
      const stages4 = bool('stages4', true);
      const count = stages4 ? 4 : 2;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = rate;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = baseFreq * 0.65;
      lfo.connect(lfoGain);
      lfo.start();
      stoppable.push(lfo);

      let prev: AudioNode = input;
      for (let i = 0; i < count; i++) {
        const ap = ctx.createBiquadFilter();
        ap.type = 'allpass';
        ap.frequency.value = baseFreq;
        ap.Q.value = q;
        lfoGain.connect(ap.frequency);
        prev.connect(ap);
        prev = ap;
      }

      const dry = ctx.createGain();
      dry.gain.value = 0.65;
      const wet = ctx.createGain();
      wet.gain.value = 0.65;
      input.connect(dry);
      dry.connect(output);
      prev.connect(wet);
      wet.connect(output);
      break;
    }

    case 'tremolo': {
      const rate = num('rate', 5.5);
      const depth = num('depth', 0.65);
      const smooth = bool('smooth', true);

      const modGain = ctx.createGain();
      modGain.gain.value = 1 - depth * 0.5;

      const lfo = ctx.createOscillator();
      lfo.type = smooth ? 'sine' : 'triangle';
      lfo.frequency.value = rate;

      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = depth * 0.5;

      lfo.connect(lfoDepth);
      lfoDepth.connect(modGain.gain);
      lfo.start();
      stoppable.push(lfo);

      input.connect(modGain);
      modGain.connect(output);
      break;
    }

    case 'vibrato': {
      const rate = num('rate', 5.2);
      const depth = num('depth', 0.0018);
      const gentle = bool('gentle', true);

      const delay = ctx.createDelay(0.04);
      delay.delayTime.value = 0.008;

      const lfo = ctx.createOscillator();
      lfo.type = gentle ? 'sine' : 'triangle';
      lfo.frequency.value = rate;

      const lfoGain = ctx.createGain();
      lfoGain.gain.value = depth;

      lfo.connect(lfoGain);
      lfoGain.connect(delay.delayTime);
      lfo.start();
      stoppable.push(lfo);

      input.connect(delay);
      delay.connect(output);
      break;
    }

    case 'stereoImager': {
      const width = num('width', 1.35);
      const panVal = num('pan', 0);
      const monoBass = bool('monoBass', true);

      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, panVal));

      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);

      const midGainL = ctx.createGain();
      const midGainR = ctx.createGain();
      const sideGainL = ctx.createGain();
      const sideGainR = ctx.createGain();

      const midCoeff = monoBass ? 0.6 : 0.5;
      const sideCoeff = 0.5 * width;

      midGainL.gain.value = midCoeff;
      midGainR.gain.value = midCoeff;
      sideGainL.gain.value = sideCoeff;
      sideGainR.gain.value = -sideCoeff;

      input.connect(panner);
      panner.connect(splitter);

      // Mid = (L+R)*midCoeff, Side = (L-R)*sideCoeff
      splitter.connect(midGainL, 0);
      splitter.connect(midGainL, 1);
      splitter.connect(midGainR, 0);
      splitter.connect(midGainR, 1);

      splitter.connect(sideGainL, 0);
      const invR = ctx.createGain();
      invR.gain.value = -1;
      splitter.connect(invR, 1);
      invR.connect(sideGainL);

      sideGainL.connect(sideGainR);
      const invSideR = ctx.createGain();
      invSideR.gain.value = -1;
      sideGainL.connect(invSideR);

      midGainL.connect(merger, 0, 0);
      sideGainL.connect(merger, 0, 0);
      midGainR.connect(merger, 0, 1);
      invSideR.connect(merger, 0, 1);

      merger.connect(output);
      break;
    }

    case 'deEsser': {
      const freq = num('freq', 6200);
      const reduction = num('reduction', 6);
      const wideband = bool('wideband', true);

      const notch = ctx.createBiquadFilter();
      notch.type = wideband ? 'highshelf' : 'peaking';
      notch.frequency.value = freq;
      notch.Q.value = 2.0;
      notch.gain.value = -Math.abs(reduction);

      input.connect(notch);
      notch.connect(output);
      break;
    }

    case 'filter': {
      const cutoff = num('cutoff', 2600);
      const resonance = num('resonance', 2.2);
      const hp = bool('highpass', false);

      const filter = ctx.createBiquadFilter();
      filter.type = hp ? 'highpass' : 'lowpass';
      filter.frequency.value = cutoff;
      filter.Q.value = resonance;

      input.connect(filter);
      filter.connect(output);
      break;
    }

    case 'pitchShifter': {
      const semitones = num('semitones', 7);
      const mix = num('mix', 0.45);
      const preserveDry = bool('preserveDry', true);

      const dry = ctx.createGain();
      dry.gain.value = preserveDry ? 1 - mix * 0.4 : 0;
      const wet = ctx.createGain();
      wet.gain.value = mix;

      // Dual-tap harmonic pitch-shift resonator approximation compatible with OfflineAudioContext
      const delayA = ctx.createDelay(0.1);
      delayA.delayTime.value = 0.025;
      const ratio = Math.pow(2, semitones / 12);
      const lfo = ctx.createOscillator();
      lfo.type = 'sawtooth';
      lfo.frequency.value = Math.max(0.5, Math.abs(1 - ratio) * 18);
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = semitones >= 0 ? -0.012 : 0.012;

      lfo.connect(lfoGain);
      lfoGain.connect(delayA.delayTime);
      lfo.start();
      stoppable.push(lfo);

      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.value = Math.max(200, Math.min(8000, 1200 * ratio));
      formant.Q.value = 0.6;

      input.connect(dry);
      dry.connect(output);
      input.connect(delayA);
      delayA.connect(formant);
      formant.connect(wet);
      wet.connect(output);
      break;
    }

    case 'transientShaper': {
      const attackDb = num('attack', 4);
      const sustainDb = num('sustain', 0);
      const punchy = bool('punchy', true);

      const attackShelf = ctx.createBiquadFilter();
      attackShelf.type = 'highshelf';
      attackShelf.frequency.value = punchy ? 2600 : 1800;
      attackShelf.gain.value = attackDb * 0.7;

      const bodyPeak = ctx.createBiquadFilter();
      bodyPeak.type = 'lowshelf';
      bodyPeak.frequency.value = 320;
      bodyPeak.gain.value = sustainDb * 0.65;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = attackDb > 0 ? 2.5 : 4.5;
      comp.attack.value = attackDb > 0 ? 0.025 : 0.002;
      comp.release.value = 0.12;

      input.connect(attackShelf);
      attackShelf.connect(bodyPeak);
      bodyPeak.connect(comp);
      comp.connect(output);
      break;
    }

    case 'bitcrusher': {
      const bits = num('bits', 6);
      const mix = num('mix', 0.65);
      const antiAlias = bool('antiAlias', true);

      const dry = ctx.createGain();
      dry.gain.value = 1 - mix;
      const wet = ctx.createGain();
      wet.gain.value = mix;

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeBitcrusherCurve(bits);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = antiAlias ? 4800 : 18000;

      input.connect(dry);
      dry.connect(output);
      input.connect(shaper);
      shaper.connect(lp);
      lp.connect(wet);
      wet.connect(output);
      break;
    }
  }

  return {
    input,
    output,
    cleanup: () => {
      for (const osc of stoppable) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      }
    },
  };
}

export function buildCustomEffectChain(
  ctx: BaseAudioContext,
  customFx: CustomToneEffect | undefined,
  enabled: boolean,
  allCustomEffects: CustomToneEffect[],
  startOscillators: boolean,
  oscStartTime = 0,
  oscStopTime?: number,
  depth = 0,
): EffectChainResult {
  const input = ctx.createGain();
  const output = ctx.createGain();

  if (!enabled || !customFx || customFx.nodes.length === 0 || depth > 3) {
    input.connect(output);
    return { input, output, cleanup: () => {} };
  }

  const cleanups: Array<() => void> = [];
  const nodeMap = new Map<string, { input: AudioNode; output: AudioNode }>();

  for (const node of customFx.nodes) {
    if (node.type === 'effect') {
      if (!node.enabled) {
        const pass = ctx.createGain();
        nodeMap.set(node.id, { input: pass, output: pass });
      } else {
        const eff = buildEffectChain(
          ctx,
          node.effectId ?? 'none',
          true,
          node.effectParams,
        );
        nodeMap.set(node.id, { input: eff.input, output: eff.output });
        cleanups.push(eff.cleanup);
      }
    } else if (node.type === 'customEffect') {
      const nested = allCustomEffects.find((c) => c.id === node.customEffectId);
      const eff = buildCustomEffectChain(
        ctx,
        nested,
        node.enabled,
        allCustomEffects,
        startOscillators,
        oscStartTime,
        oscStopTime,
        depth + 1,
      );
      nodeMap.set(node.id, { input: eff.input, output: eff.output });
      cleanups.push(eff.cleanup);
    } else if (node.type === 'gain') {
      const g = ctx.createGain();
      g.gain.value = node.enabled ? (node.gain ?? 1) : 0;
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, node.pan ?? 0));
      g.connect(pan);
      nodeMap.set(node.id, { input: g, output: pan });
    } else if (node.type === 'oscillator') {
      const g = ctx.createGain();
      g.gain.value = node.enabled ? (node.gain ?? 0.12) : 0;
      if (startOscillators && node.enabled) {
        const osc = ctx.createOscillator();
        osc.type = node.waveform ?? 'sine';
        osc.frequency.value = Math.max(20, Math.min(12000, node.frequency ?? 220));
        osc.connect(g);
        osc.start(oscStartTime);
        if (oscStopTime !== undefined) {
          osc.stop(oscStopTime);
        }
        cleanups.push(() => {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // ignore
          }
        });
      }
      nodeMap.set(node.id, { input: g, output: g });
    }
  }

  const appliedEdges: Array<{ fromNodeId: string; toNodeId: string }> = [];
  for (const edge of customFx.edges) {
    const src = nodeMap.get(edge.fromNodeId);
    const dst = nodeMap.get(edge.toNodeId);
    if (!src || !dst) continue;
    if (
      wouldCreateCycle(
        appliedEdges.map((e, i) => ({ ...e, id: String(i) })),
        edge.fromNodeId,
        edge.toNodeId,
      )
    ) {
      continue;
    }
    src.output.connect(dst.input);
    appliedEdges.push({ fromNodeId: edge.fromNodeId, toNodeId: edge.toNodeId });
  }

  let hasInputRoute = false;
  for (const inId of customFx.inputNodeIds) {
    const dst = nodeMap.get(inId);
    if (dst) {
      input.connect(dst.input);
      hasInputRoute = true;
    }
  }
  if (!hasInputRoute) {
    input.connect(output);
  }

  let hasOutputRoute = false;
  for (const outId of customFx.outputNodeIds) {
    const src = nodeMap.get(outId);
    if (src) {
      src.output.connect(output);
      hasOutputRoute = true;
    }
  }
  if (!hasOutputRoute) {
    input.connect(output);
  }

  return {
    input,
    output,
    cleanup: () => {
      for (const fn of cleanups) fn();
      for (const pair of nodeMap.values()) {
        try {
          pair.output.disconnect();
        } catch {
          // ignore
        }
      }
    },
  };
}

function scheduleNoiseBurst(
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

export function scheduleInstrumentNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  instrumentId: InstrumentId,
  midi: number,
  startTime: number,
  durationSec: number,
  velocity: number,
): void {
  const freq = midiToFreq(midi);
  const vel = Math.max(0.05, Math.min(1, velocity));
  const safeDur = Math.max(0.04, durationSec);

  switch (instrumentId) {
    case 'piano': {
      // Grand piano: inharmonic harmonic partials + felt hammer transient + dynamic brightness
      const brightness = 900 + vel * 4800 + Math.min(3500, freq * 3.5);
      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = 'lowpass';
      bodyFilter.frequency.setValueAtTime(brightness, startTime);
      bodyFilter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.1), startTime + Math.min(2.4, safeDur + 0.45));
      bodyFilter.Q.value = 0.7;

      const env = ctx.createGain();
      const release = Math.max(0.32, Math.min(1.6, 1.4 - (midi - 24) / 85));
      const decayTarget = Math.max(0.04, vel * 0.18);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.48, startTime + 0.005);
      env.gain.exponentialRampToValueAtTime(decayTarget, startTime + Math.min(safeDur, 1.8));
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + release);

      bodyFilter.connect(env);
      env.connect(destination);

      const partials: Array<{ mult: number; type: OscillatorType; gain: number }> = [
        { mult: 1.0, type: 'triangle', gain: 0.72 },
        { mult: 2.0007, type: 'sine', gain: 0.34 },
        { mult: 3.0022, type: 'sine', gain: 0.16 },
        { mult: 4.0045, type: 'sine', gain: 0.07 },
      ];

      for (const p of partials) {
        const osc = ctx.createOscillator();
        osc.type = p.type;
        osc.frequency.setValueAtTime(freq * p.mult, startTime);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(p.gain, startTime);
        osc.connect(pg);
        pg.connect(bodyFilter);
        osc.start(startTime);
        osc.stop(startTime + safeDur + release + 0.05);
      }

      // Soft felt hammer thud
      scheduleNoiseBurst(ctx, bodyFilter, startTime, 0.025, 'bandpass', Math.min(3500, freq * 2.2), 1.4, vel * 0.14);
      break;
    }

    case 'electric_piano': {
      // FM Rhodes tine + warm fundamental
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.45, startTime + 0.006);
      env.gain.exponentialRampToValueAtTime(vel * 0.16, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.45);
      env.connect(destination);

      const carrier = ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, startTime);

      const mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * 7, startTime);
      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(freq * 1.4 * vel, startTime);
      modGain.gain.exponentialRampToValueAtTime(0.5, startTime + 0.14);
      mod.connect(modGain);
      modGain.connect(carrier.frequency);

      const sub = ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(freq, startTime);
      const subGain = ctx.createGain();
      subGain.gain.value = 0.25;

      carrier.connect(env);
      sub.connect(subGain);
      subGain.connect(env);

      carrier.start(startTime);
      mod.start(startTime);
      sub.start(startTime);
      const stopT = startTime + safeDur + 0.5;
      carrier.stop(stopT);
      mod.stop(stopT);
      sub.stop(stopT);
      break;
    }

    case 'synthesizer': {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 3.2;
      filter.frequency.setValueAtTime(4500 * vel + 400, startTime);
      filter.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 2), startTime + Math.min(0.6, safeDur));

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.36, startTime + 0.015);
      env.gain.setValueAtTime(vel * 0.3, startTime + Math.max(0.02, safeDur - 0.02));
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.22);

      filter.connect(env);
      env.connect(destination);

      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.detune.setValueAtTime(detune, startTime);
        osc.connect(filter);
        osc.start(startTime);
        osc.stop(startTime + safeDur + 0.26);
      }
      break;
    }

    case 'organ': {
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.35, startTime + 0.008);
      env.gain.setValueAtTime(vel * 0.35, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.06);
      env.connect(destination);

      const drawbars = [
        { mult: 0.5, g: 0.3 },
        { mult: 1, g: 0.55 },
        { mult: 1.5, g: 0.22 },
        { mult: 2, g: 0.35 },
        { mult: 3, g: 0.14 },
        { mult: 4, g: 0.18 },
      ];
      for (const d of drawbars) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * d.mult, startTime);
        const dg = ctx.createGain();
        dg.gain.value = d.g;
        osc.connect(dg);
        dg.connect(env);
        osc.start(startTime);
        osc.stop(startTime + safeDur + 0.09);
      }
      scheduleNoiseBurst(ctx, env, startTime, 0.012, 'highpass', 2200, 1.0, vel * 0.15);
      break;
    }

    case 'acoustic_guitar': {
      const body = ctx.createBiquadFilter();
      body.type = 'lowpass';
      body.frequency.setValueAtTime(4800 * vel + 800, startTime);
      body.frequency.exponentialRampToValueAtTime(Math.max(350, freq * 1.8), startTime + Math.min(1.1, safeDur + 0.3));
      body.Q.value = 1.6;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.44, startTime + 0.004);
      env.gain.exponentialRampToValueAtTime(vel * 0.1, startTime + Math.min(safeDur + 0.2, 1.3));
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.55);

      body.connect(env);
      env.connect(destination);

      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, startTime);
      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq, startTime);
      const g2 = ctx.createGain();
      g2.gain.value = 0.35;

      osc1.connect(body);
      osc2.connect(g2);
      g2.connect(body);
      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + safeDur + 0.6);
      osc2.stop(startTime + safeDur + 0.6);
      scheduleNoiseBurst(ctx, body, startTime, 0.015, 'bandpass', 1800, 1.5, vel * 0.2);
      break;
    }

    case 'electric_guitar': {
      const pickup = ctx.createBiquadFilter();
      pickup.type = 'bandpass';
      pickup.frequency.setValueAtTime(Math.min(3600, Math.max(600, freq * 3)), startTime);
      pickup.Q.value = 0.85;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.42, startTime + 0.006);
      env.gain.exponentialRampToValueAtTime(vel * 0.18, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.35);

      pickup.connect(env);
      env.connect(destination);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.connect(pickup);
      osc.start(startTime);
      osc.stop(startTime + safeDur + 0.4);
      break;
    }

    case 'bass_guitar': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400 * vel + 240, startTime);
      lp.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 2.2), startTime + 0.18);
      lp.Q.value = 1.4;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.6, startTime + 0.006);
      env.gain.exponentialRampToValueAtTime(vel * 0.32, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.16);

      lp.connect(env);
      env.connect(destination);

      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(freq, startTime);
      const pluck = ctx.createOscillator();
      pluck.type = 'triangle';
      pluck.frequency.setValueAtTime(freq * 2, startTime);
      const pg = ctx.createGain();
      pg.gain.value = 0.25;

      sub.connect(lp);
      pluck.connect(pg);
      pg.connect(lp);
      sub.start(startTime);
      pluck.start(startTime);
      sub.stop(startTime + safeDur + 0.2);
      pluck.stop(startTime + safeDur + 0.2);
      break;
    }

    case 'violin':
    case 'cello': {
      const isCello = instrumentId === 'cello';
      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(isCello ? 480 : 1250, startTime);
      formant.Q.value = 0.75;

      const warm = ctx.createBiquadFilter();
      warm.type = 'lowpass';
      warm.frequency.setValueAtTime(isCello ? 2400 : 4800, startTime);

      const attack = Math.min(safeDur * 0.4, isCello ? 0.14 : 0.1);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.38, startTime + attack);
      env.gain.setValueAtTime(vel * 0.35, startTime + Math.max(attack, safeDur));
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.28);

      formant.connect(warm);
      warm.connect(env);
      env.connect(destination);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);

      const vib = ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.value = isCello ? 4.8 : 5.8;
      const vibG = ctx.createGain();
      vibG.gain.setValueAtTime(0, startTime);
      vibG.gain.linearRampToValueAtTime(freq * 0.009, startTime + attack + 0.15);
      vib.connect(vibG);
      vibG.connect(osc.frequency);

      osc.connect(formant);
      osc.start(startTime);
      vib.start(startTime);
      osc.stop(startTime + safeDur + 0.32);
      vib.stop(startTime + safeDur + 0.32);

      scheduleNoiseBurst(ctx, warm, startTime, Math.min(0.18, safeDur), 'bandpass', isCello ? 900 : 2800, 2.0, vel * 0.06);
      break;
    }

    case 'harp': {
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.45, startTime + 0.004);
      env.gain.exponentialRampToValueAtTime(vel * 0.12, startTime + safeDur + 0.3);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.9);
      env.connect(destination);

      const o1 = ctx.createOscillator();
      o1.type = 'triangle';
      o1.frequency.setValueAtTime(freq, startTime);
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2, startTime);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.32, startTime);
      g2.gain.exponentialRampToValueAtTime(0.02, startTime + 0.35);

      o1.connect(env);
      o2.connect(g2);
      g2.connect(env);
      o1.start(startTime);
      o2.start(startTime);
      o1.stop(startTime + safeDur + 0.95);
      o2.stop(startTime + safeDur + 0.95);
      break;
    }

    case 'flute': {
      const attack = Math.min(safeDur * 0.35, 0.075);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.42, startTime + attack);
      env.gain.setValueAtTime(vel * 0.38, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.16);
      env.connect(destination);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);

      const air = ctx.createOscillator();
      air.type = 'triangle';
      air.frequency.setValueAtTime(freq * 2, startTime);
      const airG = ctx.createGain();
      airG.gain.value = 0.09;

      const vib = ctx.createOscillator();
      vib.frequency.value = 5.0;
      const vibG = ctx.createGain();
      vibG.gain.value = freq * 0.007;
      vib.connect(vibG);
      vibG.connect(osc.frequency);

      osc.connect(env);
      air.connect(airG);
      airG.connect(env);
      osc.start(startTime);
      air.start(startTime);
      vib.start(startTime);
      const end = startTime + safeDur + 0.2;
      osc.stop(end);
      air.stop(end);
      vib.stop(end);

      scheduleNoiseBurst(ctx, env, startTime, 0.08, 'bandpass', Math.min(4000, freq * 1.8), 2.5, vel * 0.11);
      break;
    }

    case 'saxophone':
    case 'clarinet':
    case 'oboe': {
      const isClarinet = instrumentId === 'clarinet';
      const isOboe = instrumentId === 'oboe';
      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(isOboe ? 1550 : isClarinet ? 1100 : 880, startTime);
      formant.Q.value = isOboe ? 1.8 : 0.9;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isOboe ? 4200 : isClarinet ? 2600 : 3400, startTime);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.4, startTime + 0.055);
      env.gain.setValueAtTime(vel * 0.36, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.15);

      formant.connect(lp);
      lp.connect(env);
      env.connect(destination);

      const osc = ctx.createOscillator();
      osc.type = isClarinet ? 'square' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);

      const vib = ctx.createOscillator();
      vib.frequency.value = 5.2;
      const vibG = ctx.createGain();
      vibG.gain.value = freq * 0.006;
      vib.connect(vibG);
      vibG.connect(osc.frequency);

      osc.connect(formant);
      osc.start(startTime);
      vib.start(startTime);
      osc.stop(startTime + safeDur + 0.2);
      vib.stop(startTime + safeDur + 0.2);
      break;
    }

    case 'trumpet':
    case 'trombone': {
      const isTrombone = instrumentId === 'trombone';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.8;
      lp.frequency.setValueAtTime(isTrombone ? 400 : 700, startTime);
      lp.frequency.linearRampToValueAtTime((isTrombone ? 2100 : 3800) * vel + 600, startTime + 0.045);
      lp.frequency.exponentialRampToValueAtTime(isTrombone ? 1200 : 2200, startTime + Math.min(0.4, safeDur));

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.42, startTime + 0.032);
      env.gain.setValueAtTime(vel * 0.36, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.14);

      lp.connect(env);
      env.connect(destination);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * 0.985, startTime);
      osc.frequency.linearRampToValueAtTime(freq, startTime + 0.025);
      osc.connect(lp);
      osc.start(startTime);
      osc.stop(startTime + safeDur + 0.18);
      break;
    }

    case 'synth_lead': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(6500, startTime);
      lp.Q.value = 2.5;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.38, startTime + 0.01);
      env.gain.setValueAtTime(vel * 0.34, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.14);
      lp.connect(env);
      env.connect(destination);

      for (const det of [-10, 0, 10]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.detune.setValueAtTime(det, startTime);
        osc.connect(lp);
        osc.start(startTime);
        osc.stop(startTime + safeDur + 0.18);
      }
      break;
    }

    case 'synth_pad': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(750, startTime);
      lp.frequency.linearRampToValueAtTime(2600, startTime + Math.min(0.5, safeDur));
      lp.Q.value = 1.2;

      const attack = Math.min(0.28, safeDur * 0.5);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.3, startTime + attack);
      env.gain.setValueAtTime(vel * 0.28, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.65);

      lp.connect(env);
      env.connect(destination);

      for (const det of [-12, 0, 12]) {
        const osc = ctx.createOscillator();
        osc.type = det === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.detune.setValueAtTime(det, startTime);
        osc.connect(lp);
        osc.start(startTime);
        osc.stop(startTime + safeDur + 0.7);
      }
      break;
    }

    case 'synth_bass': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 5.0;
      lp.frequency.setValueAtTime(2400 * vel + 280, startTime);
      lp.frequency.exponentialRampToValueAtTime(Math.max(110, freq * 1.6), startTime + 0.16);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.52, startTime + 0.005);
      env.gain.setValueAtTime(vel * 0.42, startTime + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + safeDur + 0.1);
      lp.connect(env);
      env.connect(destination);

      const o1 = ctx.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.setValueAtTime(freq, startTime);
      const o2 = ctx.createOscillator();
      o2.type = 'square';
      o2.frequency.setValueAtTime(freq * 0.5, startTime);
      const g2 = ctx.createGain();
      g2.gain.value = 0.4;

      o1.connect(lp);
      o2.connect(g2);
      g2.connect(lp);
      o1.start(startTime);
      o2.start(startTime);
      o1.stop(startTime + safeDur + 0.12);
      o2.stop(startTime + safeDur + 0.12);
      break;
    }

    case 'pluck_synth': {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 2.0;
      lp.frequency.setValueAtTime(6500, startTime);
      lp.frequency.exponentialRampToValueAtTime(Math.max(250, freq * 1.4), startTime + 0.22);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.45, startTime + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(safeDur + 0.25, 0.55));
      lp.connect(env);
      env.connect(destination);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.connect(lp);
      osc.start(startTime);
      osc.stop(startTime + Math.min(safeDur + 0.3, 0.6));
      break;
    }

    case 'arpeggiator': {
      const stepDur = Math.max(0.075, Math.min(0.16, safeDur / 4));
      const steps = Math.max(1, Math.floor(safeDur / stepDur));
      const intervals = [0, 4, 7, 12];
      for (let i = 0; i < steps; i++) {
        const t = startTime + i * stepDur;
        const stepMidi = midi + intervals[i % intervals.length];
        const stepFreq = midiToFreq(stepMidi);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(3800, t);
        lp.frequency.exponentialRampToValueAtTime(550, t + stepDur * 0.9);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(vel * 0.36, t + 0.006);
        env.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 0.95);
        lp.connect(env);
        env.connect(destination);

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(stepFreq, t);
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + stepDur);
      }
      break;
    }

    case 'sampler': {
      // Mallet/marimba resonant harmonic sampler
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(vel * 0.48, startTime + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.25, safeDur + 0.35));
      env.connect(destination);

      const f1 = ctx.createOscillator();
      f1.type = 'sine';
      f1.frequency.setValueAtTime(freq, startTime);
      const f2 = ctx.createOscillator();
      f2.type = 'sine';
      f2.frequency.setValueAtTime(freq * 4, startTime);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.26, startTime);
      g2.gain.exponentialRampToValueAtTime(0.001, startTime + 0.09);

      f1.connect(env);
      f2.connect(g2);
      g2.connect(env);
      f1.start(startTime);
      f2.start(startTime);
      f1.stop(startTime + Math.max(0.3, safeDur + 0.4));
      f2.stop(startTime + 0.12);
      break;
    }

    case 'drum_sampler': {
      const pc = ((midi % 12) + 12) % 12;
      if (pc === 0 || pc === 1) {
        // Kick
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, startTime);
        osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.11);
        const env = ctx.createGain();
        env.gain.setValueAtTime(vel * 0.9, startTime);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.36);
        osc.connect(env);
        env.connect(destination);
        osc.start(startTime);
        osc.stop(startTime + 0.38);
      } else if (pc === 2 || pc === 3) {
        // Snare
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(210, startTime);
        osc.frequency.exponentialRampToValueAtTime(125, startTime + 0.09);
        const env = ctx.createGain();
        env.gain.setValueAtTime(vel * 0.55, startTime);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.16);
        osc.connect(env);
        env.connect(destination);
        osc.start(startTime);
        osc.stop(startTime + 0.18);
        scheduleNoiseBurst(ctx, destination, startTime, 0.2, 'highpass', 1400, 0.8, vel * 0.55);
      } else if (pc === 4) {
        // Clap
        scheduleNoiseBurst(ctx, destination, startTime, 0.04, 'bandpass', 1400, 1.2, vel * 0.55);
        scheduleNoiseBurst(ctx, destination, startTime + 0.015, 0.04, 'bandpass', 1500, 1.2, vel * 0.5);
        scheduleNoiseBurst(ctx, destination, startTime + 0.03, 0.16, 'bandpass', 1350, 1.0, vel * 0.5);
      } else if (pc === 5 || pc === 6) {
        // Closed Hi-Hat
        scheduleNoiseBurst(ctx, destination, startTime, 0.065, 'highpass', 6800, 1.2, vel * 0.42);
      } else if (pc === 7 || pc === 8) {
        // Toms
        const base = pc === 7 ? 110 : 155;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * 1.4, startTime);
        osc.frequency.exponentialRampToValueAtTime(base, startTime + 0.12);
        const env = ctx.createGain();
        env.gain.setValueAtTime(vel * 0.72, startTime);
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.28);
        osc.connect(env);
        env.connect(destination);
        osc.start(startTime);
        osc.stop(startTime + 0.3);
      } else if (pc === 9 || pc === 10) {
        // Open Hi-Hat
        scheduleNoiseBurst(ctx, destination, startTime, 0.35, 'highpass', 6200, 1.1, vel * 0.42);
      } else {
        // Crash/Ride
        scheduleNoiseBurst(ctx, destination, startTime, 0.95, 'highpass', 4600, 0.7, vel * 0.45);
      }
      break;
    }
  }
}

function scheduleBarFadeAutomation(
  gainParam: AudioParam,
  barFades: BarFade[],
  beatsPerBar: number,
  bpm: number,
  windowStartBeat: number,
  windowEndBeat: number,
  baseStartTime: number,
  baseMasterVolume: number,
): void {
  const secPerBeat = 60 / bpm;
  gainParam.setValueAtTime(baseMasterVolume, baseStartTime);

  for (const bf of barFades) {
    const barStartBeat = (bf.bar - 1) * beatsPerBar;
    const barEndBeat = barStartBeat + beatsPerBar;
    if (barEndBeat <= windowStartBeat || barStartBeat >= windowEndBeat) continue;

    if (bf.fadeIn && bf.fadeInBeats > 0) {
      const fadeEndBeat = Math.min(barEndBeat, barStartBeat + bf.fadeInBeats);
      const t0 = baseStartTime + (barStartBeat - windowStartBeat) * secPerBeat;
      const t1 = baseStartTime + (fadeEndBeat - windowStartBeat) * secPerBeat;
      if (t1 > baseStartTime && t0 >= baseStartTime - 0.001) {
        const safeT0 = Math.max(baseStartTime, t0);
        gainParam.setValueAtTime(0.001, safeT0);
        gainParam.linearRampToValueAtTime(baseMasterVolume, Math.max(safeT0 + 0.01, t1));
      }
    }

    if (bf.fadeOut && bf.fadeOutBeats > 0) {
      const fadeStartBeat = Math.max(barStartBeat, barEndBeat - bf.fadeOutBeats);
      const t0 = baseStartTime + (fadeStartBeat - windowStartBeat) * secPerBeat;
      const t1 = baseStartTime + (barEndBeat - windowStartBeat) * secPerBeat;
      if (t1 > baseStartTime) {
        const safeT0 = Math.max(baseStartTime, t0);
        gainParam.setValueAtTime(baseMasterVolume, safeT0);
        gainParam.linearRampToValueAtTime(0.001, Math.max(safeT0 + 0.01, t1));
        gainParam.setValueAtTime(baseMasterVolume, Math.max(safeT0 + 0.02, t1 + 0.005));
      }
    }
  }
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private isPlaying = false;
  private isPausedForExport = false;
  private schedulerTimer: number | null = null;
  private rafId: number | null = null;

  private projectSnapshot: ProjectData | null = null;
  private loopEnabled = false;
  private currentBeat = 0;
  private lastAnchorTime = 0;
  private lastAnchorBeat = 0;
  private scheduledUntilBeat = 0;
  private scheduledNoteIds = new Set<string>();

  private activeSessionMaster: GainNode | null = null;
  private activeLayerNodes = new Map<string, { gain: GainNode; effect: EffectChainResult }>();
  private activeGraphCleanups: Array<() => void> = [];
  private activeLayerInputs = new Map<string, AudioNode>();
  private onBeatUpdate: ((beat: number) => void) | null = null;
  private onPlaybackStop: ((resetBeat: number) => void) | null = null;

  private async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    try {
      await Tone.start();
    } catch {
      // Tone context unlock best-effort
    }
    return this.ctx;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public updateLiveProject(project: ProjectData, loop: boolean): void {
    if (
      this.isPlaying &&
      this.ctx &&
      this.projectSnapshot &&
      this.projectSnapshot.bpm !== project.bpm
    ) {
      const now = this.ctx.currentTime;
      const elapsed = Math.max(0, now - this.lastAnchorTime);
      const prevSecPerBeat = 60 / this.projectSnapshot.bpm;
      this.lastAnchorBeat = this.lastAnchorBeat + elapsed / prevSecPerBeat;
      this.lastAnchorTime = now;
    }

    this.projectSnapshot = project;
    this.loopEnabled = loop;
    if (this.activeSessionMaster && this.ctx) {
      this.activeSessionMaster.gain.setTargetAtTime(project.masterVolume, this.ctx.currentTime, 0.02);
    }
    for (const layer of project.layers) {
      const node = this.activeLayerNodes.get(layer.id);
      if (node && this.ctx) {
        const targetGain = layer.muted ? 0 : layer.volume;
        node.gain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.02);
      }
    }
  }

  public async auditionNote(
    midi: number,
    layer: Layer,
    masterVolume: number,
    durationSec = 0.45,
    projectOverride?: ProjectData,
  ): Promise<void> {
    if (this.isPausedForExport) return;
    const ctx = await this.ensureContext();
    const now = ctx.currentTime + 0.005;

    const master = ctx.createGain();
    master.gain.value = masterVolume;
    master.connect(ctx.destination);

    const graphProj = projectOverride ?? this.projectSnapshot;
    if (graphProj?.toneGraph && graphProj.toneGraph.nodes.length > 0) {
      const built = this.buildGraphOnContext(
        ctx,
        graphProj,
        master,
        true,
        now,
        now + durationSec + 0.4,
      );
      const targetInput = built.layerInputs.get(layer.id);
      if (targetInput) {
        scheduleInstrumentNote(ctx, targetInput, layer.instrumentId, midi, now, durationSec, 0.85);
        window.setTimeout(() => {
          built.cleanup();
          master.disconnect();
        }, (durationSec + 2.2) * 1000);
        return;
      }
      built.cleanup();
    }

    const layerGain = ctx.createGain();
    layerGain.gain.value = layer.muted ? 0 : layer.volume;
    layerGain.connect(master);

    const eff =
      layer.effectId === 'custom' && layer.effectEnabled && layer.customEffectId
        ? buildCustomEffectChain(
            ctx,
            graphProj?.customEffects?.find((c) => c.id === layer.customEffectId),
            true,
            graphProj?.customEffects ?? [],
            true,
            now,
            now + durationSec + 0.4,
          )
        : buildEffectChain(
            ctx,
            layer.effectId,
            layer.effectEnabled,
            layer.effectParams[layer.effectId],
          );
    eff.output.connect(layerGain);

    scheduleInstrumentNote(ctx, eff.input, layer.instrumentId, midi, now, durationSec, 0.85);

    window.setTimeout(() => {
      eff.cleanup();
      master.disconnect();
    }, (durationSec + 2.2) * 1000);
  }

  public async auditionToneMix(
    midi: number,
    instrumentId: InstrumentId,
    customFx: CustomToneEffect | undefined,
    project: ProjectData,
    durationSec = 0.65,
  ): Promise<void> {
    if (this.isPausedForExport) return;
    const ctx = await this.ensureContext();
    const now = ctx.currentTime + 0.005;

    const master = ctx.createGain();
    master.gain.value = project.masterVolume;
    master.connect(ctx.destination);

    const eff = buildCustomEffectChain(
      ctx,
      customFx,
      true,
      project.customEffects ?? [],
      true,
      now,
      now + durationSec + 0.35,
    );
    eff.output.connect(master);

    scheduleInstrumentNote(ctx, eff.input, instrumentId, midi, now, durationSec, 0.85);

    window.setTimeout(() => {
      eff.cleanup();
      master.disconnect();
    }, (durationSec + 2.2) * 1000);
  }

  public async startPlayback(
    project: ProjectData,
    startBeat: number,
    loop: boolean,
    onBeat: (beat: number) => void,
    onEnded: (returnBeat: number) => void,
  ): Promise<void> {
    if (this.isPausedForExport) return;
    this.stopPlayback();

    const ctx = await this.ensureContext();
    this.projectSnapshot = project;
    this.loopEnabled = loop;
    this.onBeatUpdate = onBeat;
    this.onPlaybackStop = onEnded;

    this.isPlaying = true;
    this.currentBeat = startBeat;
    this.lastAnchorBeat = startBeat;
    this.lastAnchorTime = ctx.currentTime + 0.04;
    this.scheduledUntilBeat = startBeat;
    this.scheduledNoteIds.clear();

    this.rebuildSessionGraph(ctx, project);

    // Pre-schedule initial window immediately
    this.scheduleWindow();

    this.schedulerTimer = window.setInterval(() => {
      this.scheduleWindow();
    }, 25);

    const tickRaf = () => {
      if (!this.isPlaying || !this.ctx || !this.projectSnapshot) return;
      const proj = this.projectSnapshot;
      const elapsed = Math.max(0, this.ctx.currentTime - this.lastAnchorTime);
      const secPerBeat = 60 / proj.bpm;
      let beatNow = this.lastAnchorBeat + elapsed / secPerBeat;

      const totalBeats = proj.bars * proj.beatsPerBar;
      const rangeStart = proj.isolation.enabled ? Math.min(proj.isolation.pointABeat, proj.isolation.pointBBeat) : 0;
      const rangeEnd = proj.isolation.enabled ? Math.max(proj.isolation.pointABeat, proj.isolation.pointBBeat) : totalBeats;

      if (beatNow >= rangeEnd) {
        if (this.loopEnabled && rangeEnd > rangeStart) {
          const span = rangeEnd - rangeStart;
          const overshoot = (beatNow - rangeStart) % span;
          beatNow = rangeStart + overshoot;
          this.lastAnchorBeat = beatNow;
          this.lastAnchorTime = this.ctx.currentTime;
          this.scheduledUntilBeat = beatNow;
          this.scheduledNoteIds.clear();
          this.scheduleWindow();
        } else {
          const returnBeat = proj.isolation.enabled ? rangeStart : startBeat;
          this.stopPlayback();
          this.onPlaybackStop?.(returnBeat);
          return;
        }
      }

      this.currentBeat = beatNow;
      this.onBeatUpdate?.(beatNow);
      this.rafId = window.requestAnimationFrame(tickRaf);
    };

    this.rafId = window.requestAnimationFrame(tickRaf);
  }

  public jumpPlaybackToBeat(beat: number): void {
    if (!this.isPlaying || !this.ctx || !this.projectSnapshot) return;
    this.lastAnchorBeat = beat;
    this.lastAnchorTime = this.ctx.currentTime + 0.02;
    this.scheduledUntilBeat = beat;
    this.scheduledNoteIds.clear();
    this.currentBeat = beat;
    this.rebuildSessionGraph(this.ctx, this.projectSnapshot);
    this.scheduleWindow();
    this.onBeatUpdate?.(beat);
  }

  public stopPlayback(): void {
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.teardownSessionGraph();
    this.scheduledNoteIds.clear();
  }

  private buildGraphOnContext(
    ctx: BaseAudioContext,
    project: ProjectData,
    masterGain: GainNode,
    startOscillators: boolean,
    oscStartTime = 0,
    oscStopTime?: number,
  ): { layerInputs: Map<string, AudioNode>; cleanup: () => void } {
    const graph = project.toneGraph;
    const layerInputs = new Map<string, AudioNode>();
    const cleanups: Array<() => void> = [];
    const layerMap = new Map(project.layers.map((l) => [l.id, l]));

    if (!graph || graph.nodes.length === 0) {
      return { layerInputs, cleanup: () => {} };
    }

    const audioNodes = new Map<string, { input: AudioNode; output: AudioNode }>();
    const customEffects = project.customEffects ?? [];

    for (const node of graph.nodes) {
      if (node.type === 'master') {
        audioNodes.set(node.id, { input: masterGain, output: masterGain });
      } else if (node.type === 'layerSource') {
        const layer = node.layerId ? layerMap.get(node.layerId) : undefined;
        const g = ctx.createGain();
        g.gain.value =
          !node.enabled || !layer || layer.muted ? 0 : layer.volume;

        let entryNode: AudioNode = g;
        if (layer && layer.effectEnabled) {
          if (layer.effectId === 'custom' && layer.customEffectId) {
            const customFx = customEffects.find((c) => c.id === layer.customEffectId);
            if (customFx) {
              const builtCustom = buildCustomEffectChain(
                ctx,
                customFx,
                true,
                customEffects,
                startOscillators,
                oscStartTime,
                oscStopTime,
              );
              builtCustom.output.connect(g);
              cleanups.push(builtCustom.cleanup);
              entryNode = builtCustom.input;
            }
          } else if (layer.effectId !== 'none') {
            const hasMatchingGraphEffect = graph.edges.some((e) => {
              if (e.fromNodeId !== node.id) return false;
              const target = graph.nodes.find((tn) => tn.id === e.toNodeId);
              return target?.type === 'effect' && target.effectId === layer.effectId;
            });
            if (!hasMatchingGraphEffect) {
              const eff = buildEffectChain(
                ctx,
                layer.effectId,
                true,
                layer.effectParams[layer.effectId],
              );
              eff.output.connect(g);
              cleanups.push(eff.cleanup);
              entryNode = eff.input;
            }
          }
        }

        audioNodes.set(node.id, { input: entryNode, output: g });

        if (node.layerId) {
          const existing = layerInputs.get(node.layerId);
          if (!existing) {
            layerInputs.set(node.layerId, entryNode);
          } else {
            const splitter = ctx.createGain();
            splitter.connect(existing);
            splitter.connect(entryNode);
            layerInputs.set(node.layerId, splitter);
          }
        }
      } else if (node.type === 'effect') {
        if (!node.enabled) {
          const pass = ctx.createGain();
          audioNodes.set(node.id, { input: pass, output: pass });
        } else {
          const eff = buildEffectChain(
            ctx,
            node.effectId ?? 'none',
            true,
            node.effectParams,
          );
          audioNodes.set(node.id, { input: eff.input, output: eff.output });
          cleanups.push(eff.cleanup);
        }
      } else if (node.type === 'customEffect') {
        const customFx = customEffects.find((c) => c.id === node.customEffectId);
        const eff = buildCustomEffectChain(
          ctx,
          customFx,
          node.enabled,
          customEffects,
          startOscillators,
          oscStartTime,
          oscStopTime,
        );
        audioNodes.set(node.id, { input: eff.input, output: eff.output });
        cleanups.push(eff.cleanup);
      } else if (node.type === 'gain') {
        const g = ctx.createGain();
        g.gain.value = node.enabled ? (node.gain ?? 1) : 0;
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-1, Math.min(1, node.pan ?? 0));
        g.connect(pan);
        audioNodes.set(node.id, { input: g, output: pan });
      } else if (node.type === 'oscillator') {
        const g = ctx.createGain();
        g.gain.value = node.enabled ? (node.gain ?? 0.12) : 0;
        if (startOscillators && node.enabled) {
          const osc = ctx.createOscillator();
          osc.type = node.waveform ?? 'sine';
          osc.frequency.value = Math.max(20, Math.min(12000, node.frequency ?? 220));
          osc.connect(g);
          osc.start(oscStartTime);
          if (oscStopTime !== undefined) {
            osc.stop(oscStopTime);
          }
          cleanups.push(() => {
            try {
              osc.stop();
              osc.disconnect();
            } catch {
              // ignore
            }
          });
        }
        audioNodes.set(node.id, { input: g, output: g });
      }
    }

    // Wire non-cyclic edges
    const appliedEdges: Array<{ fromNodeId: string; toNodeId: string }> = [];
    for (const edge of graph.edges) {
      const src = audioNodes.get(edge.fromNodeId);
      const dst = audioNodes.get(edge.toNodeId);
      if (!src || !dst) continue;
      if (wouldCreateCycle(appliedEdges.map((e, i) => ({ ...e, id: String(i) })), edge.fromNodeId, edge.toNodeId)) {
        continue;
      }
      src.output.connect(dst.input);
      appliedEdges.push({ fromNodeId: edge.fromNodeId, toNodeId: edge.toNodeId });
    }

    return {
      layerInputs,
      cleanup: () => {
        for (const fn of cleanups) fn();
        for (const pair of audioNodes.values()) {
          if (pair.output === masterGain) continue;
          try {
            pair.output.disconnect();
          } catch {
            // ignore
          }
        }
      },
    };
  }

  private rebuildSessionGraph(ctx: AudioContext, project: ProjectData): void {
    this.teardownSessionGraph();
    const master = ctx.createGain();
    master.gain.value = project.masterVolume;
    master.connect(ctx.destination);
    this.activeSessionMaster = master;

    if (project.toneGraph && project.toneGraph.nodes.length > 0) {
      const built = this.buildGraphOnContext(ctx, project, master, true, ctx.currentTime + 0.02);
      this.activeLayerInputs = built.layerInputs;
      this.activeGraphCleanups.push(built.cleanup);
      return;
    }

    for (const layer of project.layers) {
      const lg = ctx.createGain();
      lg.gain.value = layer.muted ? 0 : layer.volume;
      lg.connect(master);
      const eff =
        layer.effectId === 'custom' && layer.effectEnabled && layer.customEffectId
          ? buildCustomEffectChain(
              ctx,
              project.customEffects?.find((c) => c.id === layer.customEffectId),
              true,
              project.customEffects ?? [],
              true,
              ctx.currentTime + 0.02,
            )
          : buildEffectChain(
              ctx,
              layer.effectId,
              layer.effectEnabled,
              layer.effectParams[layer.effectId],
            );
      eff.output.connect(lg);
      this.activeLayerNodes.set(layer.id, { gain: lg, effect: eff });
      this.activeLayerInputs.set(layer.id, eff.input);
    }
  }

  private teardownSessionGraph(): void {
    for (const fn of this.activeGraphCleanups) {
      fn();
    }
    this.activeGraphCleanups = [];
    this.activeLayerInputs.clear();

    for (const { effect, gain } of this.activeLayerNodes.values()) {
      effect.cleanup();
      try {
        gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeLayerNodes.clear();
    if (this.activeSessionMaster) {
      try {
        this.activeSessionMaster.disconnect();
      } catch {
        // ignore
      }
      this.activeSessionMaster = null;
    }
  }

  private getFadeMultiplierAtBeat(beat: number, proj: ProjectData): number {
    if (!proj.barFades.length) return 1;
    const barIdx = Math.floor(beat / proj.beatsPerBar) + 1;
    const bf = proj.barFades.find((b) => b.bar === barIdx);
    if (!bf) return 1;
    const beatInBar = beat - (barIdx - 1) * proj.beatsPerBar;
    let mult = 1;
    if (bf.fadeIn && bf.fadeInBeats > 0 && beatInBar < bf.fadeInBeats) {
      mult *= Math.max(0.02, beatInBar / bf.fadeInBeats);
    }
    if (bf.fadeOut && bf.fadeOutBeats > 0 && beatInBar > proj.beatsPerBar - bf.fadeOutBeats) {
      const rem = proj.beatsPerBar - beatInBar;
      mult *= Math.max(0.02, rem / bf.fadeOutBeats);
    }
    return mult;
  }

  private scheduleWindow(): void {
    if (!this.isPlaying || !this.ctx || !this.projectSnapshot) return;
    const proj = this.projectSnapshot;
    const secPerBeat = 60 / proj.bpm;
    const lookaheadBeats = 0.25 / secPerBeat;
    const elapsed = Math.max(0, this.ctx.currentTime - this.lastAnchorTime);
    const currentBeat = this.lastAnchorBeat + elapsed / secPerBeat;

    const totalBeats = proj.bars * proj.beatsPerBar;
    const rangeStart = proj.isolation.enabled ? Math.min(proj.isolation.pointABeat, proj.isolation.pointBBeat) : 0;
    const rangeEnd = proj.isolation.enabled ? Math.max(proj.isolation.pointABeat, proj.isolation.pointBBeat) : totalBeats;

    const windowStart = Math.max(rangeStart, this.scheduledUntilBeat);
    const windowEnd = Math.min(rangeEnd, currentBeat + lookaheadBeats);

    if (windowEnd <= windowStart) return;

    const layerMap = new Map(proj.layers.map((l) => [l.id, l]));

    for (const note of proj.notes) {
      if (note.startBeat >= windowStart - 0.0001 && note.startBeat < windowEnd) {
        const token = `${note.id}_${Math.round(windowStart * 100)}`;
        if (this.scheduledNoteIds.has(note.id)) continue;
        const layer = layerMap.get(note.layerId) ?? proj.layers[0];
        if (!layer || layer.muted) continue;

        let targetInput = this.activeLayerInputs.get(layer.id);
        if (!targetInput) {
          this.rebuildSessionGraph(this.ctx, proj);
          targetInput = this.activeLayerInputs.get(layer.id);
        }
        if (!targetInput) continue;

        const noteStartTime = this.lastAnchorTime + (note.startBeat - this.lastAnchorBeat) * secPerBeat;
        if (noteStartTime < this.ctx.currentTime - 0.05) continue;

        const maxNoteEndBeat = Math.min(note.startBeat + note.duration, rangeEnd);
        const durSec = Math.max(0.04, (maxNoteEndBeat - note.startBeat) * secPerBeat);
        const fadeMult = this.getFadeMultiplierAtBeat(note.startBeat, proj);

        scheduleInstrumentNote(
          this.ctx,
          targetInput,
          layer.instrumentId,
          note.midi,
          Math.max(this.ctx.currentTime, noteStartTime),
          durSec,
          note.velocity * fadeMult,
        );
        this.scheduledNoteIds.add(note.id);
        void token;
      }
    }

    this.scheduledUntilBeat = windowEnd;
  }

  public async renderWav(
    project: ProjectData,
    onProgress: (percent: number) => void,
  ): Promise<Blob> {
    this.isPausedForExport = true;
    this.stopPlayback();
    onProgress(10);

    try {
      const sampleRate = 44100;
      const secPerBeat = 60 / project.bpm;
      const totalBeats = project.bars * project.beatsPerBar;
      const rangeStart = project.isolation.enabled
        ? Math.min(project.isolation.pointABeat, project.isolation.pointBBeat)
        : 0;
      const rangeEnd = project.isolation.enabled
        ? Math.max(project.isolation.pointABeat, project.isolation.pointBBeat)
        : totalBeats;

      const tailSeconds = 1.8;
      const activeBeats = Math.max(1, rangeEnd - rangeStart);
      const durationSec = activeBeats * secPerBeat + tailSeconds;
      const totalSamples = Math.ceil(durationSec * sampleRate);

      const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);
      const masterGain = offlineCtx.createGain();
      masterGain.connect(offlineCtx.destination);

      scheduleBarFadeAutomation(
        masterGain.gain,
        project.barFades,
        project.beatsPerBar,
        project.bpm,
        rangeStart,
        rangeEnd,
        0,
        project.masterVolume,
      );

      onProgress(30);

      const offlineLayerInputs = new Map<string, AudioNode>();
      let graphCleanup: (() => void) | null = null;
      const layerChains = new Map<string, { gain: GainNode; effect: EffectChainResult }>();

      if (project.toneGraph && project.toneGraph.nodes.length > 0) {
        const built = this.buildGraphOnContext(
          offlineCtx,
          project,
          masterGain,
          true,
          0,
          activeBeats * secPerBeat,
        );
        built.layerInputs.forEach((node, lid) => offlineLayerInputs.set(lid, node));
        graphCleanup = built.cleanup;
      } else {
        for (const layer of project.layers) {
          const lg = offlineCtx.createGain();
          lg.gain.value = layer.muted ? 0 : layer.volume;
          lg.connect(masterGain);
          const eff =
            layer.effectId === 'custom' && layer.effectEnabled && layer.customEffectId
              ? buildCustomEffectChain(
                  offlineCtx,
                  project.customEffects?.find((c) => c.id === layer.customEffectId),
                  true,
                  project.customEffects ?? [],
                  true,
                  0,
                  activeBeats * secPerBeat,
                )
              : buildEffectChain(
                  offlineCtx,
                  layer.effectId,
                  layer.effectEnabled,
                  layer.effectParams[layer.effectId],
                );
          eff.output.connect(lg);
          layerChains.set(layer.id, { gain: lg, effect: eff });
          offlineLayerInputs.set(layer.id, eff.input);
        }
      }

      const layerMap = new Map(project.layers.map((l) => [l.id, l]));
      const filteredNotes = project.notes.filter(
        (n) => n.startBeat >= rangeStart - 0.0001 && n.startBeat < rangeEnd,
      );

      for (let i = 0; i < filteredNotes.length; i++) {
        const note = filteredNotes[i];
        const layer = layerMap.get(note.layerId) ?? project.layers[0];
        if (!layer || layer.muted) continue;
        const targetInput = offlineLayerInputs.get(layer.id);
        if (!targetInput) continue;

        const startSec = (note.startBeat - rangeStart) * secPerBeat;
        const clampedEndBeat = Math.min(note.startBeat + note.duration, rangeEnd);
        const durSec = Math.max(0.04, (clampedEndBeat - note.startBeat) * secPerBeat);

        scheduleInstrumentNote(
          offlineCtx,
          targetInput,
          layer.instrumentId,
          note.midi,
          startSec,
          durSec,
          note.velocity,
        );
      }

      onProgress(60);
      const renderedBuffer = await offlineCtx.startRendering();
      onProgress(85);

      if (graphCleanup) graphCleanup();
      for (const { effect } of layerChains.values()) {
        effect.cleanup();
      }

      const blob = encodeWavFromAudioBuffer(renderedBuffer);
      onProgress(100);
      return blob;
    } finally {
      this.isPausedForExport = false;
    }
  }
}

export const audioEngine = new StudioAudioEngine();
