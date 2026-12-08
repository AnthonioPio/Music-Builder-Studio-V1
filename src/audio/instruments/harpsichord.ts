import type { InstrumentModule } from './types';

const harpsichord: InstrumentModule = {
  id: 'harpsichord',
  name: 'Harpsichord',
  category: 'Keyboard',
  description: 'Baroque plucked keyboard with crisp metallic string shimmer.',
  order: 4.1,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(Math.min(450, freq * 0.8), startTime);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(6800, startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(900, freq * 2.5), startTime + 0.35);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.38, startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.85, durationSec + 0.25));

    hp.connect(lp);
    lp.connect(env);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.setValueAtTime(freq * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.28;

    o1.connect(hp);
    o2.connect(g2);
    g2.connect(hp);
    o1.start(startTime);
    o2.start(startTime);
    const stopT = startTime + Math.min(0.9, durationSec + 0.3);
    o1.stop(stopT);
    o2.stop(stopT);
  },
};

export default harpsichord;
