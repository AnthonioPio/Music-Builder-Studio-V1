import type { EffectModule } from './types';

const phaserEffect: EffectModule = {
  id: 'phaser',
  name: 'Phaser',
  description: 'Cascaded all-pass notch sweep animation.',
  order: 11,
  params: [
    { key: 'rate', label: 'LFO Rate', type: 'slider', min: 0.1, max: 6, step: 0.1, unit: 'Hz', defaultValue: 0.8 },
    { key: 'baseFreq', label: 'Center Freq', type: 'slider', min: 200, max: 3500, step: 25, unit: 'Hz', defaultValue: 900 },
    { key: 'q', label: 'Notch Q', type: 'slider', min: 0.5, max: 10, step: 0.2, unit: 'Q', defaultValue: 3.5 },
    { key: 'stages4', label: '4-Stage Sweep', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const rate = num('rate', 0.8);
    const baseFreq = num('baseFreq', 900);
    const q = num('q', 3.5);
    const stages4 = bool('stages4', true);
    const count = stages4 ? 4 : 2;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = rate;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = baseFreq * 0.65;
    lfo.connect(lfoGain);
    lfo.start();

    let prev: AudioNode = input;
    for (let i = 0; i < count; i++) {
      const ap = ctx.createBiquadFilter();
      ap.type = 'allpass';
      ap.frequency.value = baseFreq;
      ap.Q.value = q;
      lfoGain.connect(ap.frequency);
      prev.connect(ap);
      prev = ap;
    }

    const dry = ctx.createGain();
    dry.gain.value = 0.65;
    const wet = ctx.createGain();
    wet.gain.value = 0.65;
    input.connect(dry);
    dry.connect(output);
    prev.connect(wet);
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

export default phaserEffect;
