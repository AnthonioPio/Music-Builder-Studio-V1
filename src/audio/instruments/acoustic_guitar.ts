import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const acousticGuitar: InstrumentModule = {
  id: 'acoustic_guitar',
  name: 'Acoustic Guitar',
  category: 'Strings',
  description: 'Steel-string acoustic pluck with wooden body resonance.',
  order: 5,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const body = ctx.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.setValueAtTime(4800 * velocity + 800, startTime);
    body.frequency.exponentialRampToValueAtTime(
      Math.max(350, freq * 1.8),
      startTime + Math.min(1.1, durationSec + 0.3),
    );
    body.Q.value = 1.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.44, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(velocity * 0.1, startTime + Math.min(durationSec + 0.2, 1.3));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.55);

    body.connect(env);
    env.connect(destination);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;

    osc1.connect(body);
    osc2.connect(g2);
    g2.connect(body);
    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + durationSec + 0.6);
    osc2.stop(startTime + durationSec + 0.6);
    scheduleNoiseBurst(ctx, body, startTime, 0.015, 'bandpass', 1800, 1.5, velocity * 0.2);
  },
};

export default acousticGuitar;
