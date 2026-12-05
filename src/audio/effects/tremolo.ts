import type { EffectModule } from './types';

const tremoloEffect: EffectModule = {
  id: 'tremolo',
  name: 'Tremolo',
  description: 'Rhythmic cyclic amplitude modulation.',
  order: 12,
  params: [
    { key: 'rate', label: 'Rate', type: 'slider', min: 0.5, max: 16, step: 0.25, unit: 'Hz', defaultValue: 5.5 },
    { key: 'depth', label: 'Depth', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.65 },
    { key: 'smooth', label: 'Sine Shape', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const rate = num('rate', 5.5);
    const depth = num('depth', 0.65);
    const smooth = bool('smooth', true);

    const modGain = ctx.createGain();
    modGain.gain.value = 1 - depth * 0.5;

    const lfo = ctx.createOscillator();
    lfo.type = smooth ? 'sine' : 'triangle';
    lfo.frequency.value = rate;

    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = depth * 0.5;

    lfo.connect(lfoDepth);
    lfoDepth.connect(modGain.gain);
    lfo.start();

    input.connect(modGain);
    modGain.connect(output);

    return {
      input,
      output,
      cleanup: () => {
        try {
          lfo.stop();
          lfo.disconnect();
        } catch {
          // ignore
        }
      },
    };
  },
};

export default tremoloEffect;
