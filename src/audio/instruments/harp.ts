import type { InstrumentModule } from './types';

const harp: InstrumentModule = {
  id: 'harp',
  name: 'Harp',
  category: 'Strings',
  description: 'Concert pedal harp with delicate shimmering decay.',
  order: 10,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.45, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(velocity * 0.12, startTime + durationSec + 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.9);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.32, startTime);
    g2.gain.exponentialRampToValueAtTime(0.02, startTime + 0.35);

    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    o1.start(startTime);
    o2.start(startTime);
    o1.stop(startTime + durationSec + 0.95);
    o2.stop(startTime + durationSec + 0.95);
  },
};

export default harp;
