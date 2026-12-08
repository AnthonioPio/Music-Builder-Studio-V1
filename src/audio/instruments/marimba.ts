import type { InstrumentModule } from './types';

const marimba: InstrumentModule = {
  id: 'marimba',
  name: 'Marimba',
  category: 'Percussion',
  description: 'Warm rosewood resonator bars with mellow wooden sustain.',
  order: 27,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.52, startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.85, durationSec + 0.35));
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 4, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.18, startTime);
    g2.gain.exponentialRampToValueAtTime(0.003, startTime + 0.07);

    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    o1.start(startTime);
    o2.start(startTime);
    o1.stop(startTime + Math.min(0.9, durationSec + 0.4));
    o2.stop(startTime + 0.1);
  },
};

export default marimba;
