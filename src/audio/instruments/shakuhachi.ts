import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const shakuhachi: InstrumentModule = {
  id: 'shakuhachi',
  name: 'Shakuhachi',
  category: 'Wind & Brass',
  description: 'Expressive bamboo end-blown flute with airy pitch inflection.',
  order: 11.5,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.4, startTime + 0.09);
    env.gain.setValueAtTime(velocity * 0.34, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.22);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.96, startTime);
    osc.frequency.linearRampToValueAtTime(freq, startTime + 0.075);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(2800, freq * 2.5), startTime);

    osc.connect(lp);
    lp.connect(env);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.26);

    scheduleNoiseBurst(ctx, env, startTime, Math.min(0.28, durationSec + 0.1), 'bandpass', Math.min(2600, freq * 1.5), 1.8, velocity * 0.13);
  },
};

export default shakuhachi;
