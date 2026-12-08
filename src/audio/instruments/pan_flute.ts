import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const panFlute: InstrumentModule = {
  id: 'pan_flute',
  name: 'Pan Flute',
  category: 'Wind & Brass',
  description: 'Breathy cane panpipes with soft wind chiff.',
  order: 11.3,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const attack = Math.min(durationSec * 0.35, 0.085);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.4, startTime + attack);
    env.gain.setValueAtTime(velocity * 0.34, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.2);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(env);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.24);

    scheduleNoiseBurst(ctx, env, startTime, Math.min(0.22, durationSec + 0.08), 'bandpass', Math.min(3400, freq * 1.4), 2.0, velocity * 0.12);
  },
};

export default panFlute;
