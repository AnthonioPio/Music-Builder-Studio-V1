import type { InstrumentModule } from './types';

const xylophone: InstrumentModule = {
  id: 'xylophone',
  name: 'Xylophone',
  category: 'Percussion',
  description: 'Bright hardwood mallet bars with crisp percussive transient.',
  order: 26,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.5, startTime + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.5, durationSec + 0.22));
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 3, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.32, startTime);
    g2.gain.exponentialRampToValueAtTime(0.005, startTime + 0.065);

    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    o1.start(startTime);
    o2.start(startTime);
    o1.stop(startTime + Math.min(0.55, durationSec + 0.25));
    o2.stop(startTime + 0.09);
  },
};

export default xylophone;
