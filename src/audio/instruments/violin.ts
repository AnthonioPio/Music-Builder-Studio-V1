import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const violin: InstrumentModule = {
  id: 'violin',
  name: 'Violin',
  category: 'Strings',
  description: 'Bowed solo violin with expressive vibrato.',
  order: 8,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1250, startTime);
    formant.Q.value = 0.75;

    const warm = ctx.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.setValueAtTime(4800, startTime);

    const attack = Math.min(durationSec * 0.4, 0.1);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.38, startTime + attack);
    env.gain.setValueAtTime(velocity * 0.35, startTime + Math.max(attack, durationSec));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.28);

    formant.connect(warm);
    warm.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);

    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.value = 5.8;
    const vibG = ctx.createGain();
    vibG.gain.setValueAtTime(0, startTime);
    vibG.gain.linearRampToValueAtTime(freq * 0.009, startTime + attack + 0.15);
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    osc.connect(formant);
    osc.start(startTime);
    vib.start(startTime);
    osc.stop(startTime + durationSec + 0.32);
    vib.stop(startTime + durationSec + 0.32);

    scheduleNoiseBurst(ctx, warm, startTime, Math.min(0.18, durationSec), 'bandpass', 2800, 2.0, velocity * 0.06);
  },
};

export default violin;
