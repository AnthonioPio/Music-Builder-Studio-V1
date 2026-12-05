import type { InstrumentModule } from './types';

const synthesizer: InstrumentModule = {
  id: 'synthesizer',
  name: 'Synthesizer',
  category: 'Keyboard',
  description: 'Analog polyphonic dual-oscillator keyboard synth.',
  order: 3,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(4500 * velocity + 400, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(300, freq * 2),
      startTime + Math.min(0.6, durationSec),
    );

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.36, startTime + 0.015);
    env.gain.setValueAtTime(velocity * 0.3, startTime + Math.max(0.02, durationSec - 0.02));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.22);

    filter.connect(env);
    env.connect(destination);

    for (const detune of [-7, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime(detune, startTime);
      osc.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.26);
    }
  },
};

export default synthesizer;
