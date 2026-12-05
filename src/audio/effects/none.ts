import type { EffectModule } from './types';

const noneEffect: EffectModule = {
  id: 'none',
  name: 'No Effect',
  description: 'Pure uncolored signal path (grand piano natural response).',
  order: 0,
  params: [
    { key: 'bypass', label: 'Pure Direct Signal', type: 'checkbox', defaultValue: true },
    { key: 'outputGain', label: 'Output Gain', type: 'slider', min: 0.2, max: 1.5, step: 0.05, unit: 'x', defaultValue: 1 },
  ],
  buildChain: ({ ctx, num }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();
    input.gain.value = num('outputGain', 1);
    input.connect(output);
    return { input, output, cleanup: () => {} };
  },
};

export default noneEffect;
