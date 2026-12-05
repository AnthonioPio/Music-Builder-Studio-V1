import type { EffectModule } from './types';

const transientShaperEffect: EffectModule = {
  id: 'transientShaper',
  name: 'Transient Shaper',
  description: 'Sculpts note attack snap and sustain body.',
  order: 18,
  params: [
    { key: 'attack', label: 'Attack Snap', type: 'slider', min: -12, max: 12, step: 0.5, unit: 'dB', defaultValue: 4 },
    { key: 'sustain', label: 'Body Presence', type: 'slider', min: -12, max: 12, step: 0.5, unit: 'dB', defaultValue: 0 },
    { key: 'punchy', label: 'Fast Transient', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const attackDb = num('attack', 4);
    const sustainDb = num('sustain', 0);
    const punchy = bool('punchy', true);

    const attackShelf = ctx.createBiquadFilter();
    attackShelf.type = 'highshelf';
    attackShelf.frequency.value = punchy ? 2600 : 1800;
    attackShelf.gain.value = attackDb * 0.7;

    const bodyPeak = ctx.createBiquadFilter();
    bodyPeak.type = 'lowshelf';
    bodyPeak.frequency.value = 320;
    bodyPeak.gain.value = sustainDb * 0.65;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = attackDb > 0 ? 2.5 : 4.5;
    comp.attack.value = attackDb > 0 ? 0.025 : 0.002;
    comp.release.value = 0.12;

    input.connect(attackShelf);
    attackShelf.connect(bodyPeak);
    bodyPeak.connect(comp);
    comp.connect(output);

    return { input, output, cleanup: () => {} };
  },
};

export default transientShaperEffect;
