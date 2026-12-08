import type { InstrumentModule } from './types';

const ocarina: InstrumentModule = {
  id: 'ocarina',
  name: 'Ocarina',
  category: 'Wind & Brass',
  description: 'Warm ceramic vessel flute with pure rounded tone.',
  order: 11.4,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.4, startTime + 0.05);
    env.gain.setValueAtTime(velocity * 0.36, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.16);
    env.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const vib = ctx.createOscillator();
    vib.frequency.value = 4.6;
    const vibG = ctx.createGain();
    vibG.gain.value = freq * 0.005;
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    osc.connect(env);
    osc.start(startTime);
    vib.start(startTime);
    const end = startTime + durationSec + 0.2;
    osc.stop(end);
    vib.stop(end);
  },
};

export default ocarina;
