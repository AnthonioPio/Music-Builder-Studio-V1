import { midiToFreq } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const arpeggiator: InstrumentModule = {
  id: 'arpeggiator',
  name: 'Arpeggiator',
  category: 'Electronic Instruments',
  description: 'Stepped harmonic arpeggiator pattern generator.',
  order: 21,
  scheduleNote: ({ ctx, destination, midi, referencePitchHz = 440, startTime, durationSec, velocity }) => {
    const stepDur = Math.max(0.075, Math.min(0.16, durationSec / 4));
    const steps = Math.max(1, Math.floor(durationSec / stepDur));
    const intervals = [0, 4, 7, 12];
    for (let i = 0; i < steps; i++) {
      const t = startTime + i * stepDur;
      const stepMidi = midi + intervals[i % intervals.length];
      const stepFreq = midiToFreq(stepMidi, referencePitchHz);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3800, t);
      lp.frequency.exponentialRampToValueAtTime(550, t + stepDur * 0.9);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(velocity * 0.36, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 0.95);
      lp.connect(env);
      env.connect(destination);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(stepFreq, t);
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + stepDur);
    }
  },
};

export default arpeggiator;
