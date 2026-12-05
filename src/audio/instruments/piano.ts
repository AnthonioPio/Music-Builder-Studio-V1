import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const piano: InstrumentModule = {
  id: 'piano',
  name: 'Piano',
  category: 'Keyboard',
  description: 'Acoustic concert grand piano with warm hammer partials.',
  order: 1,
  scheduleNote: ({ ctx, destination, midi, freq, startTime, durationSec, velocity }) => {
    const brightness = 900 + velocity * 4800 + Math.min(3500, freq * 3.5);
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(brightness, startTime);
    bodyFilter.frequency.exponentialRampToValueAtTime(
      Math.max(420, freq * 2.1),
      startTime + Math.min(2.4, durationSec + 0.45),
    );
    bodyFilter.Q.value = 0.7;

    const env = ctx.createGain();
    const release = Math.max(0.32, Math.min(1.6, 1.4 - (midi - 24) / 85));
    const decayTarget = Math.max(0.04, velocity * 0.18);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.48, startTime + 0.005);
    env.gain.exponentialRampToValueAtTime(decayTarget, startTime + Math.min(durationSec, 1.8));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + release);

    bodyFilter.connect(env);
    env.connect(destination);

    const partials: Array<{ mult: number; type: OscillatorType; gain: number }> = [
      { mult: 1.0, type: 'triangle', gain: 0.72 },
      { mult: 2.0007, type: 'sine', gain: 0.34 },
      { mult: 3.0022, type: 'sine', gain: 0.16 },
      { mult: 4.0045, type: 'sine', gain: 0.07 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = p.type;
      osc.frequency.setValueAtTime(freq * p.mult, startTime);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(p.gain, startTime);
      osc.connect(pg);
      pg.connect(bodyFilter);
      osc.start(startTime);
      osc.stop(startTime + durationSec + release + 0.05);
    }

    scheduleNoiseBurst(
      ctx,
      bodyFilter,
      startTime,
      0.025,
      'bandpass',
      Math.min(3500, freq * 2.2),
      1.4,
      velocity * 0.14,
    );
  },
};

export default piano;
