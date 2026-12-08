import type { InstrumentModule } from './types';

const frenchHorn: InstrumentModule = {
  id: 'french_horn',
  name: 'French Horn',
  category: 'Wind & Brass',
  description: 'Noble orchestral French horn with warm rounded brass bloom.',
  order: 13.5,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(420, startTime);
    lp.frequency.linearRampToValueAtTime(1950 * velocity + 450, startTime + 0.07);
    lp.frequency.exponentialRampToValueAtTime(1100, startTime + Math.min(0.45, durationSec));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.44, startTime + 0.06);
    env.gain.setValueAtTime(velocity * 0.38, startTime + durationSec);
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

export default frenchHorn;
