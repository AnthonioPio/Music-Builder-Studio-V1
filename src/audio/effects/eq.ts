import type { EffectModule } from './types';

const eqEffect: EffectModule = {
  id: 'eq',
  name: 'EQ',
  description: 'Three-band parametric equalizer for low, mid, and air shaping.',
  order: 1,
  params: [
    { key: 'lowGain', label: 'Low Gain', type: 'slider', min: -18, max: 18, step: 0.5, unit: 'dB', defaultValue: 2 },
    { key: 'midFreq', label: 'Mid Freq', type: 'slider', min: 250, max: 4000, step: 10, unit: 'Hz', defaultValue: 1000 },
    { key: 'midGain', label: 'Mid Gain', type: 'slider', min: -18, max: 18, step: 0.5, unit: 'dB', defaultValue: 0 },
    { key: 'highGain', label: 'High Gain', type: 'slider', min: -18, max: 18, step: 0.5, unit: 'dB', defaultValue: 2.5 },
    { key: 'warmth', label: 'Warm Curve', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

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

    return { input, output, cleanup: () => {} };
  },
};

export default eqEffect;
