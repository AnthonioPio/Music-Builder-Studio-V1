import { makeBitcrusherCurve } from '../shared/audioUtils';
import type { EffectModule } from './types';

const bitcrusherEffect: EffectModule = {
  id: 'bitcrusher',
  name: 'Bitcrusher',
  description: 'Lo-fi digital bit-depth & resolution reduction.',
  order: 19,
  params: [
    { key: 'bits', label: 'Bit Depth', type: 'slider', min: 2, max: 16, step: 1, unit: 'bit', defaultValue: 6 },
    { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.65 },
    { key: 'antiAlias', label: 'Warm Lowpass', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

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

    return { input, output, cleanup: () => {} };
  },
};

export default bitcrusherEffect;
