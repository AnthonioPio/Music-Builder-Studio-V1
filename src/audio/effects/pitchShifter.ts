import type { EffectModule } from './types';

const pitchShifterEffect: EffectModule = {
  id: 'pitchShifter',
  name: 'Pitch Shifter',
  description: 'Harmonic interval pitch-shift & octave blend.',
  order: 17,
  params: [
    { key: 'semitones', label: 'Semitones', type: 'slider', min: -12, max: 12, step: 1, unit: 'st', defaultValue: 7 },
    { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.45 },
    { key: 'preserveDry', label: 'Blend Dry', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const semitones = num('semitones', 7);
    const mix = num('mix', 0.45);
    const preserveDry = bool('preserveDry', true);

    const dry = ctx.createGain();
    dry.gain.value = preserveDry ? 1 - mix * 0.4 : 0;
    const wet = ctx.createGain();
    wet.gain.value = mix;

    const delayA = ctx.createDelay(0.1);
    delayA.delayTime.value = 0.025;
    const ratio = Math.pow(2, semitones / 12);
    const lfo = ctx.createOscillator();
    lfo.type = 'sawtooth';
    lfo.frequency.value = Math.max(0.5, Math.abs(1 - ratio) * 18);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = semitones >= 0 ? -0.012 : 0.012;

    lfo.connect(lfoGain);
    lfoGain.connect(delayA.delayTime);
    lfo.start();

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = Math.max(200, Math.min(8000, 1200 * ratio));
    formant.Q.value = 0.6;

    input.connect(dry);
    dry.connect(output);
    input.connect(delayA);
    delayA.connect(formant);
    formant.connect(wet);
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

export default pitchShifterEffect;
