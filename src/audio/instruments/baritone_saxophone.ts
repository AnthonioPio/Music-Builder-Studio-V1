import type { InstrumentModule } from './types';

const baritoneSaxophone: InstrumentModule = {
  id: 'baritone_saxophone',
  name: 'Baritone Saxophone',
  category: 'Wind & Brass',
  description: 'Deep bold baritone saxophone with resonant low reed growl.',
  order: 12.3,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(460, startTime);
    formant.Q.value = 0.85;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2100, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.46, startTime + 0.065);
    env.gain.setValueAtTime(velocity * 0.4, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.2);

    formant.connect(lp);
    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(formant);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.24);
  },
};

export default baritoneSaxophone;
