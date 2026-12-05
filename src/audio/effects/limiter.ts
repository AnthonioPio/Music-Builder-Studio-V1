import type { EffectModule } from './types';

const limiterEffect: EffectModule = {
  id: 'limiter',
  name: 'Limiter',
  description: 'Brickwall peak limiter preventing digital clipping.',
  order: 7,
  params: [
    { key: 'ceiling', label: 'Ceiling', type: 'slider', min: -18, max: -0.1, step: 0.1, unit: 'dB', defaultValue: -1 },
    { key: 'release', label: 'Release', type: 'slider', min: 0.01, max: 0.5, step: 0.01, unit: 's', defaultValue: 0.08 },
    { key: 'lookahead', label: 'Fast Attack', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = num('ceiling', -1);
    comp.ratio.value = 20;
    comp.knee.value = 0;
    comp.attack.value = bool('lookahead', true) ? 0.001 : 0.006;
    comp.release.value = num('release', 0.08);
    input.connect(comp);
    comp.connect(output);

    return { input, output, cleanup: () => {} };
  },
};

export default limiterEffect;
