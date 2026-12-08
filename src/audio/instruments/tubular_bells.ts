import type { InstrumentModule } from './types';

const tubularBells: InstrumentModule = {
  id: 'tubular_bells',
  name: 'Tubular Bells',
  category: 'Percussion',
  description: 'Cathedral orchestral chimes with metallic partial sustain.',
  order: 30,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const tail = Math.max(1.0, durationSec + 1.1);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.44, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + tail);
    env.connect(destination);

    const ratios = [1, 2.0, 2.76, 4.07];
    ratios.forEach((r, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * r, startTime);
      const pg = ctx.createGain();
      pg.gain.value = 0.55 / (idx + 1);
      osc.connect(pg);
      pg.connect(env);
      osc.start(startTime);
      osc.stop(startTime + tail + 0.05);
    });
  },
};

export default tubularBells;
