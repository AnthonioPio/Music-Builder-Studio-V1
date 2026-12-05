import type { EffectModule } from './types';

const gateEffect: EffectModule = {
  id: 'gate',
  name: 'Gate',
  description: 'Dynamic noise gate attenuating signals below threshold.',
  order: 8,
  params: [
    { key: 'threshold', label: 'Threshold', type: 'slider', min: -70, max: -5, step: 1, unit: 'dB', defaultValue: -42 },
    { key: 'tightness', label: 'Tightness', type: 'slider', min: 0, max: 1, step: 0.05, unit: 'x', defaultValue: 0.6 },
    { key: 'softKnee', label: 'Smooth Release', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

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

    return { input, output, cleanup: () => {} };
  },
};

export default gateEffect;
