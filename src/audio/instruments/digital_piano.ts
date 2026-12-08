import type { InstrumentModule } from './types';

const digitalPiano: InstrumentModule = {
  id: 'digital_piano',
  name: 'Digital Piano',
  category: 'Keyboard',
  description: 'Crisp FM digital stage piano with glassy attack.',
  order: 2.2,
  scheduleNote: ({ ctx, destination, freq, startTime, durationSec, velocity }) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity * 0.44, startTime + 0.004);
    env.gain.exponentialRampToValueAtTime(velocity * 0.14, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.42);
    env.connect(destination);

    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 14, startTime);
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * 1.8 * velocity, startTime);
    modGain.gain.exponentialRampToValueAtTime(0.4, startTime + 0.09);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);

    carrier.start(startTime);
    mod.start(startTime);
    const stopT = startTime + durationSec + 0.48;
    carrier.stop(stopT);
    mod.stop(stopT);
  },
};

export default digitalPiano;
