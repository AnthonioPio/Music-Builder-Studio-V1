import type { EffectModule } from './types';

const chorusEffect: EffectModule = {
  id: 'chorus',
  name: 'Chorus',
  description: 'Detuned multi-voice stereo modulation for lush width.',
  order: 9,
  params: [
    { key: 'rate', label: 'LFO Rate', type: 'slider', min: 0.1, max: 8, step: 0.1, unit: 'Hz', defaultValue: 1.4 },
    { key: 'depth', label: 'Depth', type: 'slider', min: 0, max: 0.02, step: 0.0005, unit: 's', defaultValue: 0.006 },
    { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.45 },
    { key: 'stereo', label: 'Stereo Spread', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const rate = num('rate', 1.4);
    const depth = num('depth', 0.006);
    const mix = num('mix', 0.45);
    const stereo = bool('stereo', true);

    const dry = ctx.createGain();
    dry.gain.value = 1 - mix * 0.35;
    const wet = ctx.createGain();
    wet.gain.value = mix;

    const delayL = ctx.createDelay(0.08);
    delayL.delayTime.value = 0.022;
    const delayR = ctx.createDelay(0.08);
    delayR.delayTime.value = stereo ? 0.029 : 0.022;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = rate;
    const lfoGainL = ctx.createGain();
    lfoGainL.gain.value = depth;
    const lfoGainR = ctx.createGain();
    lfoGainR.gain.value = stereo ? -depth : depth;

    lfo.connect(lfoGainL);
    lfo.connect(lfoGainR);
    lfoGainL.connect(delayL.delayTime);
    lfoGainR.connect(delayR.delayTime);
    lfo.start();

    input.connect(dry);
    dry.connect(output);
    input.connect(delayL);
    input.connect(delayR);
    delayL.connect(wet);
    delayR.connect(wet);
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

export default chorusEffect;
