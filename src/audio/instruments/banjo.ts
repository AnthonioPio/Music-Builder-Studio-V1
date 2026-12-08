import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const banjo: InstrumentModule = {
  id: 'banjo',
  name: 'Banjo',
  category: 'Strings',
  description: 'Crisp twangy resonator banjo pluck.',
  order: 10.1,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.min(5200, freq * 3.8), startTime);
    bp.Q.value = 1.5;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.46, startTime + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.85, durationSec + 0.35));

    bp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(bp);
    osc.start(startTime);
    osc.stop(startTime + Math.min(0.9, durationSec + 0.4));

    scheduleNoiseBurst(ctx, env, startTime, 0.014, 'bandpass', 2600, 1.8, velocity * 0.16);
  },
};

export default banjo;
