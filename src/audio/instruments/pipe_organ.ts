import type { InstrumentModule } from './types';

const pipeOrgan: InstrumentModule = {
  id: 'pipe_organ',
  name: 'Pipe Organ',
  category: 'Keyboard',
  description: 'Grand cathedral pipe organ with layered principal and octave ranks.',
  order: 4.2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.36, startTime + 0.03);
    env.gain.setValueAtTime(velocity * 0.36, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.22);

    lp.connect(env);
    env.connect(destination);

    const ranks = [
      { mult: 0.5, g: 0.35, type: 'triangle' as OscillatorType },
      { mult: 1.0, g: 0.5, type: 'sawtooth' as OscillatorType },
      { mult: 2.0, g: 0.28, type: 'triangle' as OscillatorType },
      { mult: 4.0, g: 0.14, type: 'sine' as OscillatorType },
    ];
    for (const r of ranks) {
      const osc = ctx.createOscillator();
      osc.type = r.type;
      osc.frequency.setValueAtTime(freq * r.mult, startTime);
      const rg = ctx.createGain();
      rg.gain.value = r.g;
      osc.connect(rg);
      rg.connect(lp);
      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.26);
    }
  },
};

export default pipeOrgan;
