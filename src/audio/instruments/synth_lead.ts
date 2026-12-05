import type { InstrumentModule } from './types';

const synthLead: InstrumentModule = {
  id: 'synth_lead',
  name: 'Synth Lead',
  category: 'Electronic Instruments',
  description: 'Focused unison mono/poly lead synthesizer.',
  order: 17,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(6500, startTime);
    lp.Q.value = 2.5;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.38, startTime + 0.01);
    env.gain.setValueAtTime(velocity * 0.34, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.14);
    lp.connect(env);
    env.connect(destination);

    for (const det of [-10, 0, 10]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime(det, startTime);
      osc.connect(lp);
      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.18);
    }
  },
};

export default synthLead;
