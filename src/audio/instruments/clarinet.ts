import type { InstrumentModule } from './types';

const clarinet: InstrumentModule = {
  id: 'clarinet',
  name: 'Clarinet',
  category: 'Wind & Brass',
  description: 'Woodwind clarinet emphasizing hollow odd harmonics.',
  order: 15,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1100, startTime);
    formant.Q.value = 0.9;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2600, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.4, startTime + 0.055);
    env.gain.setValueAtTime(velocity * 0.36, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.15);

    formant.connect(lp);
    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, startTime);

    const vib = ctx.createOscillator();
    vib.frequency.value = 5.2;
    const vibG = ctx.createGain();
    vibG.gain.value = freq * 0.006;
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    osc.connect(formant);
    osc.start(startTime);
    vib.start(startTime);
    osc.stop(startTime + durationSec + 0.2);
    vib.stop(startTime + durationSec + 0.2);
  },
};

export default clarinet;
