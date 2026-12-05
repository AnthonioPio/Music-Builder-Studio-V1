import { scheduleNoiseBurst } from '../shared/audioUtils';
import type { InstrumentModule } from './types';

const drumSampler: InstrumentModule = {
  id: 'drum_sampler',
  name: 'Drum Sampler',
  category: 'Electronic Instruments',
  description: 'Percussion kit mapped chromatically across keys.',
  order: 23,
  scheduleNote: ({ ctx, destination, midi, startTime, velocity }) => {
    const pc = ((midi % 12) + 12) % 12;
    if (pc === 0 || pc === 1) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, startTime);
      osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.11);
      const env = ctx.createGain();
      env.gain.setValueAtTime(velocity * 0.9, startTime);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.36);
      osc.connect(env);
      env.connect(destination);
      osc.start(startTime);
      osc.stop(startTime + 0.38);
    } else if (pc === 2 || pc === 3) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, startTime);
      osc.frequency.exponentialRampToValueAtTime(125, startTime + 0.09);
      const env = ctx.createGain();
      env.gain.setValueAtTime(velocity * 0.55, startTime);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.16);
      osc.connect(env);
      env.connect(destination);
      osc.start(startTime);
      osc.stop(startTime + 0.18);
      scheduleNoiseBurst(ctx, destination, startTime, 0.2, 'highpass', 1400, 0.8, velocity * 0.55);
    } else if (pc === 4) {
      scheduleNoiseBurst(ctx, destination, startTime, 0.04, 'bandpass', 1400, 1.2, velocity * 0.55);
      scheduleNoiseBurst(ctx, destination, startTime + 0.015, 0.04, 'bandpass', 1500, 1.2, velocity * 0.5);
      scheduleNoiseBurst(ctx, destination, startTime + 0.03, 0.16, 'bandpass', 1350, 1.0, velocity * 0.5);
    } else if (pc === 5 || pc === 6) {
      scheduleNoiseBurst(ctx, destination, startTime, 0.065, 'highpass', 6800, 1.2, velocity * 0.42);
    } else if (pc === 7 || pc === 8) {
      const base = pc === 7 ? 110 : 155;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * 1.4, startTime);
      osc.frequency.exponentialRampToValueAtTime(base, startTime + 0.12);
      const env = ctx.createGain();
      env.gain.setValueAtTime(velocity * 0.72, startTime);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.28);
      osc.connect(env);
      env.connect(destination);
      osc.start(startTime);
      osc.stop(startTime + 0.3);
    } else if (pc === 9 || pc === 10) {
      scheduleNoiseBurst(ctx, destination, startTime, 0.35, 'highpass', 6200, 1.1, velocity * 0.42);
    } else {
      scheduleNoiseBurst(ctx, destination, startTime, 0.95, 'highpass', 4600, 0.7, velocity * 0.45);
    }
  },
};

export default drumSampler;
