import type { EffectModule } from './types';

const compressorEffect: EffectModule = {
  id: 'compressor',
  name: 'Compressor',
  description: 'Dynamic range control with threshold, ratio, and envelope.',
  order: 2,
  params: [
    { key: 'threshold', label: 'Threshold', type: 'slider', min: -60, max: 0, step: 1, unit: 'dB', defaultValue: -20 },
    { key: 'ratio', label: 'Ratio', type: 'slider', min: 1, max: 20, step: 0.5, unit: ':1', defaultValue: 4 },
    { key: 'attack', label: 'Attack', type: 'slider', min: 0.001, max: 0.2, step: 0.001, unit: 's', defaultValue: 0.01 },
    { key: 'release', label: 'Release', type: 'slider', min: 0.02, max: 1, step: 0.01, unit: 's', defaultValue: 0.25 },
    { key: 'makeup', label: 'Auto Makeup', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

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

    return { input, output, cleanup: () => {} };
  },
};

export default compressorEffect;
