import type { EffectModule } from './types';

const vibratoEffect: EffectModule = {
  id: 'vibrato',
  name: 'Vibrato',
  description: 'Expressive pitch modulation via modulated delay.',
  order: 13,
  params: [
    { key: 'rate', label: 'Rate', type: 'slider', min: 1, max: 12, step: 0.2, unit: 'Hz', defaultValue: 5.2 },
    { key: 'depth', label: 'Pitch Depth', type: 'slider', min: 0.0002, max: 0.006, step: 0.0002, unit: 's', defaultValue: 0.0018 },
    { key: 'gentle', label: 'Smooth Onset', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const rate = num('rate', 5.2);
    const depth = num('depth', 0.0018);
    const gentle = bool('gentle', true);

    const delay = ctx.createDelay(0.04);
    delay.delayTime.value = 0.008;

    const lfo = ctx.createOscillator();
    lfo.type = gentle ? 'sine' : 'triangle';
    lfo.frequency.value = rate;

    const lfoGain = ctx.createGain();
    lfoGain.gain.value = depth;

    lfo.connect(lfoGain);
    lfoGain.connect(delay.delayTime);
    lfo.start();

    input.connect(delay);
    delay.connect(output);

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

export default vibratoEffect;
