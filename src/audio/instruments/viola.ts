import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const viola: InstrumentModule = {
  id: 'viola',
  name: 'Viola',
  category: 'Strings',
  description: 'Rich alto bowed viola with warm woody midrange.',
  order: 8.2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(820, startTime);
    formant.Q.value = 0.8;

    const warm = ctx.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.setValueAtTime(3600, startTime);

    const attack = Math.min(durationSec * 0.4, 0.12);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.38, startTime + attack);
    env.gain.setValueAtTime(velocity * 0.34, startTime + Math.max(attack, durationSec));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.28);

    formant.connect(warm);
    warm.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);

    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.value = 5.3;
    const vibG = ctx.createGain();
    vibG.gain.setValueAtTime(0, startTime);
    vibG.gain.linearRampToValueAtTime(freq * 0.0085, startTime + attack + 0.15);
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    osc.connect(formant);
    osc.start(startTime);
    vib.start(startTime);
    osc.stop(startTime + durationSec + 0.32);
    vib.stop(startTime + durationSec + 0.32);

    scheduleNoiseBurst(ctx, warm, startTime, Math.min(0.18, durationSec), 'bandpass', 1800, 1.8, velocity * 0.055);
  },
};

export default viola;
