import { getReverbImpulse } from '../shared/audioUtils';
import type { EffectModule } from './types';

const reverbEffect: EffectModule = {
  id: 'reverb',
  name: 'Reverb',
  description: 'Concert hall acoustic space impulse convolution.',
  order: 3,
  params: [
    { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.35 },
    { key: 'decay', label: 'Decay Time', type: 'slider', min: 0.3, max: 6, step: 0.1, unit: 's', defaultValue: 2.2 },
    { key: 'damp', label: 'High Damp', type: 'slider', min: 800, max: 12000, step: 100, unit: 'Hz', defaultValue: 5500 },
    { key: 'preDelay', label: 'Pre-Delay', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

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

    return { input, output, cleanup: () => {} };
  },
};

export default reverbEffect;
