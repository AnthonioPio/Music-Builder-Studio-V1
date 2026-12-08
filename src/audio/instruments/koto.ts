import type { InstrumentModule } from './types';

const koto: InstrumentModule = {
  id: 'koto',
  name: 'Koto',
  category: 'Strings',
  description: 'Traditional Japanese plucked silk-string zither.',
  order: 10.3,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(6000, freq * 6), startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.5), startTime + 0.38);
    lp.Q.value = 1.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.44, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(1.1, durationSec + 0.5));

    lp.connect(env);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(freq * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.32, startTime);
    g2.gain.exponentialRampToValueAtTime(0.02, startTime + 0.18);

    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    o1.start(startTime);
    o2.start(startTime);
    const stopT = startTime + Math.min(1.15, durationSec + 0.55);
    o1.stop(stopT);
    o2.stop(stopT);
  },
};

export default koto;
