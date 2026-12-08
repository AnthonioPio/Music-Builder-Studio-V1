import type { InstrumentModule } from './types';

const vibraphone: InstrumentModule = {
  id: 'vibraphone',
  name: 'Vibraphone',
  category: 'Percussion',
  description: 'Shimmering aluminum mallet bars with motor-tremolo sustain.',
  order: 28,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    const tail = Math.max(0.6, durationSec + 0.7);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.46, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + tail);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 4, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.2, startTime);
    g2.gain.exponentialRampToValueAtTime(0.005, startTime + 0.18);

    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    o1.start(startTime);
    o2.start(startTime);
    o1.stop(startTime + tail + 0.05);
    o2.stop(startTime + 0.22);
  },
};

export default vibraphone;
