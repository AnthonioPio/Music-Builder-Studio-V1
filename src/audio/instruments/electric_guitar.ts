import type { InstrumentModule } from './types';

const electricGuitar: InstrumentModule = {
  id: 'electric_guitar',
  name: 'Electric Guitar',
  category: 'Strings',
  description: 'Clean magnetic pickup electric guitar tone.',
  order: 6,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const pickup = ctx.createBiquadFilter();
    pickup.type = 'bandpass';
    pickup.frequency.setValueAtTime(Math.min(3600, Math.max(600, freq * 3)), startTime);
    pickup.Q.value = 0.85;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.42, startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(velocity * 0.18, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.35);

    pickup.connect(env);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(pickup);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.4);
  },
};

export default electricGuitar;
