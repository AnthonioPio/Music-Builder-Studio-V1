import type { InstrumentModule } from './types';

const accordion: InstrumentModule = {
  id: 'accordion',
  name: 'Accordion',
  category: 'Keyboard',
  description: 'Musette-tuned bellows free-reed accordion.',
  order: 4.3,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, startTime);
    bp.Q.value = 0.7;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.36, startTime + 0.025);
    env.gain.setValueAtTime(velocity * 0.34, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.14);

    bp.connect(env);
    env.connect(destination);

    for (const det of [-8, 0, 8]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime(det, startTime);
      osc.connect(bp);
      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.18);
    }
  },
};

export default accordion;
