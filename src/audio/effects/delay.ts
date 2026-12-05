import type { EffectModule } from './types';

const delayEffect: EffectModule = {
  id: 'delay',
  name: 'Delay',
  description: 'Echo delay line with feedback and tone damping.',
  order: 4,
  params: [
    { key: 'time', label: 'Delay Time', type: 'slider', min: 0.05, max: 1.2, step: 0.01, unit: 's', defaultValue: 0.32 },
    { key: 'feedback', label: 'Feedback', type: 'slider', min: 0, max: 0.85, step: 0.01, unit: 'x', defaultValue: 0.38 },
    { key: 'mix', label: 'Wet Mix', type: 'slider', min: 0, max: 1, step: 0.01, unit: '%', defaultValue: 0.3 },
    { key: 'pingPong', label: 'Damped Tone', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const time = num('time', 0.32);
    const feedbackVal = num('feedback', 0.38);
    const mix = num('mix', 0.3);
    const damped = bool('pingPong', true);

    const dry = ctx.createGain();
    dry.gain.value = 1;
    const wet = ctx.createGain();
    wet.gain.value = mix;

    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.value = time;

    const fb = ctx.createGain();
    fb.gain.value = feedbackVal;

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = damped ? 3200 : 16000;

    input.connect(dry);
    dry.connect(output);

    input.connect(delayNode);
    delayNode.connect(tone);
    tone.connect(fb);
    fb.connect(delayNode);
    tone.connect(wet);
    wet.connect(output);

    return { input, output, cleanup: () => {} };
  },
};

export default delayEffect;
