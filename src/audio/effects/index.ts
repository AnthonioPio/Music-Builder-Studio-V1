import type { EffectDefinition, EffectId, EffectParamValues } from '../../types/music';
import type { EffectChainResult, EffectModule } from './types';

const rawModules = import.meta.glob<{ default?: EffectModule }>(
  ['./*.ts', '!./index.ts', '!./types.ts'],
  { eager: true },
);

const effectModules: EffectModule[] = Object.values(rawModules)
  .map((mod) => mod.default)
  .filter((mod): mod is EffectModule => Boolean(mod && mod.id && mod.buildChain))
  .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));

const effectMap = new Map<string, EffectModule>(
  effectModules.map((eff) => [eff.id, eff]),
);

export const EFFECTS: EffectDefinition[] = effectModules.map(
  ({ id, name, description, params }) => ({
    id,
    name,
    description,
    params,
  }),
);

export function getEffectDefinition(id: EffectId): EffectDefinition {
  if (id === 'custom') {
    return {
      id: 'custom',
      name: 'Custom Tone Effect',
      description: 'User-mixed tone processor saved from Tone Mixer.',
      params: [],
    };
  }
  return effectMap.get(id) ?? EFFECTS[0];
}

export function buildEffectChain(
  ctx: BaseAudioContext,
  effectId: EffectId,
  enabled: boolean,
  params: EffectParamValues | undefined,
): EffectChainResult {
  const p = params ?? {};
  const num = (k: string, def: number): number => {
    const v = p[k];
    return typeof v === 'number' && !Number.isNaN(v) ? v : def;
  };
  const bool = (k: string, def: boolean): boolean => {
    const v = p[k];
    return typeof v === 'boolean' ? v : def;
  };

  if (!enabled || effectId === 'none') {
    const input = ctx.createGain();
    const output = ctx.createGain();
    input.gain.value = effectId === 'none' ? num('outputGain', 1) : 1;
    input.connect(output);
    return { input, output, cleanup: () => {} };
  }

  const mod = effectMap.get(effectId);
  if (!mod) {
    const input = ctx.createGain();
    const output = ctx.createGain();
    input.connect(output);
    return { input, output, cleanup: () => {} };
  }

  return mod.buildChain({ ctx, num, bool });
}
