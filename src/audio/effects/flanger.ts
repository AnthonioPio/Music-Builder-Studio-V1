import type { EffectModule } from './types';

const flangerEffect: EffectModule = {
  id: 'flanger',
  name: 'Flanger',
  description: 'Sweeping comb-filter jet resonance modulation.',
  order: 10,
  params: [
    { key: 'rate', label: 'Sweep Rate', type: 'slider', min: 0.05, max: 5, step: 0.05, unit: 'Hz', defaultValue: 0.45 },
    { key: 'depth', label: 'Sweep Depth', type: 'slider', min: 0.0005, max: 0.01, step: 0.0005, unit: 's', defaultValue: 0.003 },
    { key: 'feedback', label: 'Resonance', type: 'slider', min: 0, max: 0.85, step: 0.01, unit: 'x', defaultValue: 0.55 },
    { key: 'invert', label: 'Invert Phase', type: 'checkbox', defaultValue: false },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const rate = num('rate', 0.45);
    const depth = num('depth', 0.003);
    const feedbackVal = num('feedback', 0.55);
    const invert = bool('invert', false);

    const delay = ctx.createDelay(0.05);
    delay.delayTime.value = 0.005;

    const fb = ctx.createGain();
    fb.gain.value = invert ? -feedbackVal : feedbackVal;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = rate;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = depth;
    lfo.connect(lfoGain);
    lfoGain.connect(delay.delayTime);
    lfo.start();

    const dry = ctx.createGain();
    dry.gain.value = 0.7;
    const wet = ctx.createGain();
    wet.gain.value = 0.7;

    input.connect(dry);
    dry.connect(output);
    input.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(output);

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

export default flangerEffect;
