import type { InstrumentModule } from './types';

const pluckSynth: InstrumentModule = {
  id: 'pluck_synth',
  name: 'Pluck Synth',
  category: 'Electronic Instruments',
  description: 'Snappy transient lowpass-plucked electronic voice.',
  order: 20,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2.0;
    lp.frequency.setValueAtTime(6500, startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(250, freq * 1.4), startTime + 0.22);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.45, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(durationSec + 0.25, 0.55));
    lp.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(lp);
    osc.start(startTime);
    osc.stop(startTime + Math.min(durationSec + 0.3, 0.6));
  },
};

export default pluckSynth;
