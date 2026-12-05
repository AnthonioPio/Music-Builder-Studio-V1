import type { InstrumentModule } from './types';

const bassGuitar: InstrumentModule = {
  id: 'bass_guitar',
  name: 'Bass Guitar',
  category: 'Strings',
  description: 'Fingerstyle electric bass with deep low-end punch.',
  order: 7,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400 * velocity + 240, startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 2.2), startTime + 0.18);
    lp.Q.value = 1.4;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.6, startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(velocity * 0.32, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.16);

    lp.connect(env);
    env.connect(destination);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, startTime);
    const pluck = ctx.createOscillator();
    pluck.type = 'triangle';
    pluck.frequency.setValueAtTime(freq * 2, startTime);
    const pg = ctx.createGain();
    pg.gain.value = 0.25;

    sub.connect(lp);
    pluck.connect(pg);
    pg.connect(lp);
    sub.start(startTime);
    pluck.start(startTime);
    sub.stop(startTime + durationSec + 0.2);
    pluck.stop(startTime + durationSec + 0.2);
  },
};

export default bassGuitar;
