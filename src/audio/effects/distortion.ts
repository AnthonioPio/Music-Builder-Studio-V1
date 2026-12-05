import { makeDistortionCurve } from '../shared/audioUtils';
import type { EffectModule } from './types';

const distortionEffect: EffectModule = {
  id: 'distortion',
  name: 'Distortion',
  description: 'Aggressive overdrive wave-shaping with tone control.',
  order: 6,
  params: [
    { key: 'drive', label: 'Overdrive', type: 'slider', min: 1, max: 100, step: 1, unit: '%', defaultValue: 55 },
    { key: 'tone', label: 'Filter Cutoff', type: 'slider', min: 800, max: 10000, step: 100, unit: 'Hz', defaultValue: 4200 },
    { key: 'level', label: 'Output Level', type: 'slider', min: 0.1, max: 1, step: 0.05, unit: 'x', defaultValue: 0.65 },
    { key: 'hardClip', label: 'Asymmetric Clip', type: 'checkbox', defaultValue: false },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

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

    return { input, output, cleanup: () => {} };
  },
};

export default distortionEffect;
