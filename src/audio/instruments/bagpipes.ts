import type { InstrumentModule } from './types';

const bagpipes: InstrumentModule = {
  id: 'bagpipes',
  name: 'Bagpipes',
  category: 'Wind & Brass',
  description: 'Highland chanter reed voice over resonant fifth drone.',
  order: 16.3,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1750, startTime);
    bp.Q.value = 1.4;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.32, startTime + 0.02);
    env.gain.setValueAtTime(velocity * 0.32, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.12);

    bp.connect(env);
    env.connect(destination);

    const chanter = ctx.createOscillator();
    chanter.type = 'sawtooth';
    chanter.frequency.setValueAtTime(freq, startTime);

    const drone = ctx.createOscillator();
    drone.type = 'sawtooth';
    drone.frequency.setValueAtTime(freq * 0.5, startTime);
    const dg = ctx.createGain();
    dg.gain.value = 0.28;

    chanter.connect(bp);
    drone.connect(dg);
    dg.connect(bp);
    chanter.start(startTime);
    drone.start(startTime);
    const end = startTime + durationSec + 0.16;
    chanter.stop(end);
    drone.stop(end);
  },
};

export default bagpipes;
