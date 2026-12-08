import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const recorder: InstrumentModule = {
  id: 'recorder',
  name: 'Recorder',
  category: 'Wind & Brass',
  description: 'Pure fipple woodwind recorder with gentle breath attack.',
  order: 11.2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.38, startTime + 0.045);
    env.gain.setValueAtTime(velocity * 0.34, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.14);
    env.connect(destination);

    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, startTime);
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(freq * 3, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.055;

    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    o1.start(startTime);
    o2.start(startTime);
    const end = startTime + durationSec + 0.18;
    o1.stop(end);
    o2.stop(end);

    scheduleNoiseBurst(ctx, env, startTime, 0.05, 'bandpass', Math.min(3200, freq * 1.5), 2.2, velocity * 0.08);
  },
};

export default recorder;
