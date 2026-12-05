import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const flute: InstrumentModule = {
  id: 'flute',
  name: 'Flute',
  category: 'Wind & Brass',
  description: 'Concert silver flute with airy chiff transient.',
  order: 11,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const attack = Math.min(durationSec * 0.35, 0.075);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.42, startTime + attack);
    env.gain.setValueAtTime(velocity * 0.38, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.16);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const air = ctx.createOscillator();
    air.type = 'triangle';
    air.frequency.setValueAtTime(freq * 2, startTime);
    const airG = ctx.createGain();
    airG.gain.value = 0.09;

    const vib = ctx.createOscillator();
    vib.frequency.value = 5.0;
    const vibG = ctx.createGain();
    vibG.gain.value = freq * 0.007;
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    osc.connect(env);
    air.connect(airG);
    airG.connect(env);
    osc.start(startTime);
    air.start(startTime);
    vib.start(startTime);
    const end = startTime + durationSec + 0.2;
    osc.stop(end);
    air.stop(end);
    vib.stop(end);

    scheduleNoiseBurst(ctx, env, startTime, 0.08, 'bandpass', Math.min(4000, freq * 1.8), 2.5, velocity * 0.11);
  },
};

export default flute;
