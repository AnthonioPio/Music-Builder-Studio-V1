import type { InstrumentModule } from './types';

const englishHorn: InstrumentModule = {
  id: 'english_horn',
  name: 'English Horn',
  category: 'Wind & Brass',
  description: 'Mellow alto double-reed cor anglais with poignant vocal formant.',
  order: 16.1,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(1050, startTime);
    formant.Q.value = 1.5;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.4, startTime + 0.065);
    env.gain.setValueAtTime(velocity * 0.36, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.16);

    formant.connect(lp);
    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(formant);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.2);
  },
};

export default englishHorn;
