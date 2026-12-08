import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const timpani: InstrumentModule = {
  id: 'timpani',
  name: 'Timpani',
  category: 'Percussion',
  description: 'Orchestral pitched kettle drum with deep resonant boom.',
  order: 25,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const pitch = Math.min(260, Math.max(45, freq));
    const decay = Math.max(0.55, Math.min(1.6, durationSec + 0.45));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.65, startTime + 0.007);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + decay);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch * 1.18, startTime);
    osc.frequency.exponentialRampToValueAtTime(pitch, startTime + 0.07);

    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(pitch * 1.5, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.28, startTime);
    g2.gain.exponentialRampToValueAtTime(0.01, startTime + 0.18);

    osc.connect(env);
    o2.connect(g2);
    g2.connect(env);
    osc.start(startTime);
    o2.start(startTime);
    osc.stop(startTime + decay + 0.05);
    o2.stop(startTime + decay + 0.05);

    scheduleNoiseBurst(ctx, env, startTime, 0.03, 'lowpass', 500, 1.0, velocity * 0.2);
  },
};

export default timpani;
