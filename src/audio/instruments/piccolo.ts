import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const piccolo: InstrumentModule = {
  id: 'piccolo',
  name: 'Piccolo',
  category: 'Wind & Brass',
  description: 'Bright high-register orchestral piccolo flute.',
  order: 11.1,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const attack = Math.min(durationSec * 0.3, 0.055);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.36, startTime + attack);
    env.gain.setValueAtTime(velocity * 0.32, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.14);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const vib = ctx.createOscillator();
    vib.frequency.value = 5.6;
    const vibG = ctx.createGain();
    vibG.gain.value = freq * 0.006;
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    osc.connect(env);
    osc.start(startTime);
    vib.start(startTime);
    const end = startTime + durationSec + 0.18;
    osc.stop(end);
    vib.stop(end);

    scheduleNoiseBurst(ctx, env, startTime, 0.055, 'bandpass', Math.min(6000, freq * 1.6), 2.8, velocity * 0.09);
  },
};

export default piccolo;
