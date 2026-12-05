import type { InstrumentModule } from './types';

const synthPad: InstrumentModule = {
  id: 'synth_pad',
  name: 'Synth Pad',
  category: 'Electronic Instruments',
  description: 'Lush evolving atmospheric pad with slow swell.',
  order: 18,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(750, startTime);
    lp.frequency.linearRampToValueAtTime(2600, startTime + Math.min(0.5, durationSec));
    lp.Q.value = 1.2;

    const attack = Math.min(0.28, durationSec * 0.5);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.3, startTime + attack);
    env.gain.setValueAtTime(velocity * 0.28, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.65);

    lp.connect(env);
    env.connect(destination);

    for (const det of [-12, 0, 12]) {
      const osc = ctx.createOscillator();
      osc.type = det === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime(det, startTime);
      osc.connect(lp);
      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.7);
    }
  },
};

export default synthPad;
