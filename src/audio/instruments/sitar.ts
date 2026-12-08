import type { InstrumentModule } from './types';

const sitar: InstrumentModule = {
  id: 'sitar',
  name: 'Sitar',
  category: 'Strings',
  description: 'Resonant plucked sitar with characteristic jawari buzz harmonics.',
  order: 10.2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.min(4800, freq * 4.2), startTime);
    bp.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 2.1), startTime + 0.45);
    bp.Q.value = 2.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.42, startTime + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(1.4, durationSec + 0.65));

    bp.connect(env);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq * 0.992, startTime);
    o1.frequency.linearRampToValueAtTime(freq, startTime + 0.045);

    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.setValueAtTime(freq * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;

    o1.connect(bp);
    o2.connect(g2);
    g2.connect(bp);
    o1.start(startTime);
    o2.start(startTime);
    const stopT = startTime + Math.min(1.45, durationSec + 0.7);
    o1.stop(stopT);
    o2.stop(stopT);
  },
};

export default sitar;
