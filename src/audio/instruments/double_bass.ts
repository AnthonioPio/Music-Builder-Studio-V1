import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const doubleBass: InstrumentModule = {
  id: 'double_bass',
  name: 'Double Bass',
  category: 'Strings',
  description: 'Deep orchestral contrabass with bowed low-end resonance.',
  order: 9.2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.max(260, freq * 3.2), startTime);
    lp.Q.value = 1.1;

    const attack = Math.min(durationSec * 0.35, 0.14);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.5, startTime + attack);
    env.gain.setValueAtTime(velocity * 0.44, startTime + Math.max(attack, durationSec));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.3);

    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, startTime);
    const sg = ctx.createGain();
    sg.gain.value = 0.45;

    osc.connect(lp);
    sub.connect(sg);
    sg.connect(lp);
    osc.start(startTime);
    sub.start(startTime);
    osc.stop(startTime + durationSec + 0.34);
    sub.stop(startTime + durationSec + 0.34);

    scheduleNoiseBurst(ctx, lp, startTime, Math.min(0.16, durationSec), 'bandpass', 520, 1.4, velocity * 0.06);
  },
};

export default doubleBass;
