import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const organ: InstrumentModule = {
  id: 'organ',
  name: 'Organ',
  category: 'Keyboard',
  description: 'Tonewheel drawbar organ with harmonic stops.',
  order: 4,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.35, startTime + 0.008);
    env.gain.setValueAtTime(velocity * 0.35, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.06);
    env.connect(destination);

    const drawbars = [
      { mult: 0.5, g: 0.3 },
      { mult: 1, g: 0.55 },
      { mult: 1.5, g: 0.22 },
      { mult: 2, g: 0.35 },
      { mult: 3, g: 0.14 },
      { mult: 4, g: 0.18 },
    ];
    for (const d of drawbars) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * d.mult, startTime);
      const dg = ctx.createGain();
      dg.gain.value = d.g;
      osc.connect(dg);
      dg.connect(env);
      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.09);
    }
    scheduleNoiseBurst(ctx, env, startTime, 0.012, 'highpass', 2200, 1.0, velocity * 0.15);
  },
};

export default organ;
