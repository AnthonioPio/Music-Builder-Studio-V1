import { makeDistortionCurve } from '../shared/audioUtils';
import type { EffectModule } from './types';

const saturationEffect: EffectModule = {
  id: 'saturation',
  name: 'Saturation',
  description: 'Warm analog tape harmonic saturation.',
  order: 5,
  params: [
    { key: 'drive', label: 'Tape Drive', type: 'slider', min: 0, max: 100, step: 1, unit: '%', defaultValue: 35 },
    { key: 'tone', label: 'Warm Tone', type: 'slider', min: 1500, max: 14000, step: 100, unit: 'Hz', defaultValue: 7500 },
    { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.7 },
    { key: 'softClip', label: 'Soft Clip', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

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

    return { input, output, cleanup: () => {} };
  },
};

export default saturationEffect;
