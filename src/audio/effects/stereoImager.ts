import type { EffectModule } from './types';

const stereoImagerEffect: EffectModule = {
  id: 'stereoImager',
  name: 'Stereo Imager',
  description: 'Mid/Side stereo width and pan balance processor.',
  order: 14,
  params: [
    { key: 'width', label: 'Stereo Width', type: 'slider', min: 0, max: 2, step: 0.05, unit: 'x', defaultValue: 1.35 },
    { key: 'pan', label: 'Pan Balance', type: 'slider', min: -1, max: 1, step: 0.05, unit: '', defaultValue: 0 },
    { key: 'monoBass', label: 'Focus Center', type: 'checkbox', defaultValue: true },
  ],
  buildChain: ({ ctx, num, bool }) => {
    const input = ctx.createGain();
    const output = ctx.createGain();

    const width = num('width', 1.35);
    const panVal = num('pan', 0);
    const monoBass = bool('monoBass', true);

    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, panVal));

    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);

    const midGainL = ctx.createGain();
    const midGainR = ctx.createGain();
    const sideGainL = ctx.createGain();
    const sideGainR = ctx.createGain();

    const midCoeff = monoBass ? 0.6 : 0.5;
    const sideCoeff = 0.5 * width;

    midGainL.gain.value = midCoeff;
    midGainR.gain.value = midCoeff;
    sideGainL.gain.value = sideCoeff;
    sideGainR.gain.value = -sideCoeff;

    input.connect(panner);
    panner.connect(splitter);

    splitter.connect(midGainL, 0);
    splitter.connect(midGainL, 1);
    splitter.connect(midGainR, 0);
    splitter.connect(midGainR, 1);

    splitter.connect(sideGainL, 0);
    const invR = ctx.createGain();
    invR.gain.value = -1;
    splitter.connect(invR, 1);
    invR.connect(sideGainL);

    sideGainL.connect(sideGainR);
    const invSideR = ctx.createGain();
    invSideR.gain.value = -1;
    sideGainL.connect(invSideR);

    midGainL.connect(merger, 0, 0);
    sideGainL.connect(merger, 0, 0);
    midGainR.connect(merger, 0, 1);
    invSideR.connect(merger, 0, 1);

    merger.connect(output);

    return { input, output, cleanup: () => {} };
  },
};

export default stereoImagerEffect;
