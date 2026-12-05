import type { InstrumentModule } from './types';

const synthBass: InstrumentModule = {
  id: 'synth_bass',
  name: 'Synth Bass',
  category: 'Electronic Instruments',
  description: 'Punchy resonant analog sub-bass synthesizer.',
  order: 19,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 5.0;
    lp.frequency.setValueAtTime(2400 * velocity + 280, startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(110, freq * 1.6), startTime + 0.16);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.52, startTime + 0.005);
    env.gain.setValueAtTime(velocity * 0.42, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.1);
    lp.connect(env);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.setValueAtTime(freq * 0.5, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.4;

    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    o1.start(startTime);
    o2.start(startTime);
    o1.stop(startTime + durationSec + 0.12);
    o2.stop(startTime + durationSec + 0.12);
  },
};

export default synthBass;
