import type { InstrumentModule } from './types';

const bassoon: InstrumentModule = {
  id: 'bassoon',
  name: 'Bassoon',
  category: 'Wind & Brass',
  description: 'Warm tenor-bass double-reed woodwind with woody core.',
  order: 16.2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(520, startTime);
    formant.Q.value = 1.25;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.44, startTime + 0.06);
    env.gain.setValueAtTime(velocity * 0.38, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.18);

    formant.connect(lp);
    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(formant);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.22);
  },
};

export default bassoon;
