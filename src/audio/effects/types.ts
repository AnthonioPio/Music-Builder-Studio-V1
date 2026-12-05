import type { EffectDefinition } from '../../types/music';

export interface EffectChainResult {
  input: AudioNode;
  output: AudioNode;
  cleanup: () => void;
}

export interface EffectBuildContext {
  ctx: BaseAudioContext;
  num: (key: string, fallback: number) => number;
  bool: (key: string, fallback: boolean) => boolean;
}

export interface EffectModule extends EffectDefinition {
  order?: number;
  buildChain: (context: EffectBuildContext) => EffectChainResult;
}
