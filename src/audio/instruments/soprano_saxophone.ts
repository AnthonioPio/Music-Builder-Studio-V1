import type { InstrumentModule } from './types';

const sopranoSaxophone: InstrumentModule = {
  id: 'soprano_saxophone',
  name: 'Soprano Saxophone',
  category: 'Wind & Brass',
  description: 'Focused lyrical straight soprano saxophone.',
  order: 12.1,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1250, startTime);
    formant.Q.value = 1.0;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4200, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.38, startTime + 0.045);
    env.gain.setValueAtTime(velocity * 0.34, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.15);

    formant.connect(lp);
    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(formant);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.19);
  },
};

export default sopranoSaxophone;
