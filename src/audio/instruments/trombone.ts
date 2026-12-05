import type { InstrumentModule } from './types';

const trombone: InstrumentModule = {
  id: 'trombone',
  name: 'Trombone',
  category: 'Wind & Brass',
  description: 'Rich tenor trombone with smooth brass resonance.',
  order: 14,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.8;
    lp.frequency.setValueAtTime(400, startTime);
    lp.frequency.linearRampToValueAtTime(2100 * velocity + 600, startTime + 0.045);
    lp.frequency.exponentialRampToValueAtTime(1200, startTime + Math.min(0.4, durationSec));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.42, startTime + 0.032);
    env.gain.setValueAtTime(velocity * 0.36, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.14);

    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq * 0.985, startTime);
    osc.frequency.linearRampToValueAtTime(freq, startTime + 0.025);
    osc.connect(lp);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.18);
  },
};

export default trombone;
