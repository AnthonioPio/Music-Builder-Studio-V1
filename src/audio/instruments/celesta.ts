import type { InstrumentModule } from './types';

const celesta: InstrumentModule = {
  id: 'celesta',
  name: 'Celesta',
  category: 'Keyboard',
  description: 'Delicate orchestral bell-keyboard with crystalline chime.',
  order: 4.4,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const tail = Math.max(0.45, Math.min(1.1, durationSec + 0.5));
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.42, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + tail);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.24, startTime);
    g2.gain.exponentialRampToValueAtTime(0.01, startTime + 0.2);

    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    o1.start(startTime);
    o2.start(startTime);
    o1.stop(startTime + tail + 0.05);
    o2.stop(startTime + 0.25);
  },
};

export default celesta;
