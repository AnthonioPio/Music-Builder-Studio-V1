import type { InstrumentModule } from './types';

const sampler: InstrumentModule = {
  id: 'sampler',
  name: 'Sampler',
  category: 'Electronic Instruments',
  description: 'Multi-harmonic pitched mallet and acoustic sampler.',
  order: 22,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.48, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.25, durationSec + 0.35));
    env.connect(destination);

    const f1 = ctx.createOscillator();
    f1.type = 'sine';
    f1.frequency.setValueAtTime(freq, startTime);
    const f2 = ctx.createOscillator();
    f2.type = 'sine';
    f2.frequency.setValueAtTime(freq * 4, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.26, startTime);
    g2.gain.exponentialRampToValueAtTime(0.001, startTime + 0.09);

    f1.connect(env);
    f2.connect(g2);
    g2.connect(env);
    f1.start(startTime);
    f2.start(startTime);
    f1.stop(startTime + Math.max(0.3, durationSec + 0.4));
    f2.stop(startTime + 0.12);
  },
};

export default sampler;
