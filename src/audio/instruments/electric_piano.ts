import type { InstrumentModule } from './types';

const electricPiano: InstrumentModule = {
  id: 'electric_piano',
  name: 'Electric Piano',
  category: 'Keyboard',
  description: 'Classic tine FM electric piano with bell overtone.',
  order: 2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.45, startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(velocity * 0.16, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.45);
    env.connect(destination);

    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 7, startTime);
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * 1.4 * velocity, startTime);
    modGain.gain.exponentialRampToValueAtTime(0.5, startTime + 0.14);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq, startTime);
    const subGain = ctx.createGain();
    subGain.gain.value = 0.25;

    carrier.connect(env);
    sub.connect(subGain);
    subGain.connect(env);

    carrier.start(startTime);
    mod.start(startTime);
    sub.start(startTime);
    const stopT = startTime + durationSec + 0.5;
    carrier.stop(stopT);
    mod.stop(stopT);
    sub.stop(stopT);
  },
};

export default electricPiano;
