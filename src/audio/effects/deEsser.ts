import type { EffectModule } from './types';

const deEsserEffect: EffectModule = {
  id: 'deEsser',
  name: 'De-esser',
  description: 'Targeted sibilance & harshness attenuation (4–9 kHz).',
  order: 15,
  params: [
    { key: 'freq', label: 'Target Freq', type: 'slider', min: 3000, max: 10000, step: 100, unit: 'Hz', defaultValue: 6200 },
    { key: 'reduction', label: 'Reduction', type: 'slider', min: 0, max: 18, step: 0.5, unit: 'dB', defaultValue: 6 },
    { key: 'wideband', label: 'Smooth Shelf', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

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

    return { input, output, cleanup: () => {} };
  },
};

export default deEsserEffect;
