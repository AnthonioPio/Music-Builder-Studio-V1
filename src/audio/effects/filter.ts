import type { EffectModule } from './types';

const filterEffect: EffectModule = {
  id: 'filter',
  name: 'Filter',
  description: 'Resonant multi-mode frequency filter.',
  order: 16,
  params: [
    { key: 'cutoff', label: 'Cutoff Freq', type: 'slider', min: 80, max: 16000, step: 20, unit: 'Hz', defaultValue: 2600 },
    { key: 'resonance', label: 'Resonance Q', type: 'slider', min: 0.2, max: 16, step: 0.2, unit: 'Q', defaultValue: 2.2 },
    { key: 'highpass', label: 'Highpass Mode', type: 'checkbox', defaultValue: false },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const cutoff = num('cutoff', 2600);
    const resonance = num('resonance', 2.2);
    const hp = bool('highpass', false);

    const filter = ctx.createBiquadFilter();
    filter.type = hp ? 'highpass' : 'lowpass';
    filter.frequency.value = cutoff;
    filter.Q.value = resonance;

    input.connect(filter);
    filter.connect(output);

    return { input, output, cleanup: () => {} };
  },
};

export default filterEffect;
