import type { InstrumentModule } from './types';

const kalimba: InstrumentModule = {
  id: 'kalimba',
  name: 'Kalimba',
  category: 'Percussion',
  description: 'Intimate thumb piano tines with woody resonator pluck.',
  order: 32,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const tail = Math.min(0.95, durationSec + 0.45);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.48, startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + tail);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 6.2, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.18, startTime);
    g2.gain.exponentialRampToValueAtTime(0.001, startTime + 0.05);

    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    o1.start(startTime);
    o2.start(startTime);
    o1.stop(startTime + tail + 0.05);
    o2.stop(startTime + 0.07);
  },
};

export default kalimba;
