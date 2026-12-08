import type { InstrumentModule } from './types';

const tenorSaxophone: InstrumentModule = {
  id: 'tenor_saxophone',
  name: 'Tenor Saxophone',
  category: 'Wind & Brass',
  description: 'Smoky soulful tenor saxophone with rich reed warmth.',
  order: 12.2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(680, startTime);
    formant.Q.value = 0.85;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2800, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.42, startTime + 0.06);
    env.gain.setValueAtTime(velocity * 0.37, startTime + durationSec);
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

export default tenorSaxophone;
