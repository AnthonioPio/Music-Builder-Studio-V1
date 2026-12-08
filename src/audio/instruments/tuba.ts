import type { InstrumentModule } from './types';

const tuba: InstrumentModule = {
  id: 'tuba',
  name: 'Tuba',
  category: 'Wind & Brass',
  description: 'Foundational orchestral tuba with deep brass authority.',
  order: 14.5,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.3;
    lp.frequency.setValueAtTime(220, startTime);
    lp.frequency.linearRampToValueAtTime(980 * velocity + 240, startTime + 0.065);
    lp.frequency.exponentialRampToValueAtTime(520, startTime + Math.min(0.45, durationSec));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.52, startTime + 0.055);
    env.gain.setValueAtTime(velocity * 0.44, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.22);

    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(lp);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.26);
  },
};

export default tuba;
