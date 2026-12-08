import type { InstrumentModule } from './types';

const steelpan: InstrumentModule = {
  id: 'steelpan',
  name: 'Steelpan',
  category: 'Percussion',
  description: 'Caribbean tuned steel drum with bright octave shimmer.',
  order: 31,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const tail = Math.min(1.0, durationSec + 0.45);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.45, startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + tail);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.42;

    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    o1.start(startTime);
    o2.start(startTime);
    o1.stop(startTime + tail + 0.05);
    o2.stop(startTime + tail + 0.05);
  },
};

export default steelpan;
