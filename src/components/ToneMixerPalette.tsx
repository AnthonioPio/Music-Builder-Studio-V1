import React, { useState } from 'react';
import { EFFECTS, getInstrumentDefinition } from '../constants/audioCatalog';
import type {
  CustomToneEffect,
  EffectId,
  Layer,
  ToneGraphNodeType,
} from '../types/music';
import { SvgClose, SvgEffects, SvgInstrument, SvgMixerView, SvgPlus } from './Icons';

export interface PaletteSpawnPayload {
  type: ToneGraphNodeType;
  layerId?: string;
  effectId?: EffectId;
  customEffectId?: string;
  label: string;
}

interface ToneMixerPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  layers: Layer[];
  customEffects: CustomToneEffect[];
  onSpawnNode: (payload: PaletteSpawnPayload) => void;
}

export const ToneMixerPalette: React.FC<ToneMixerPaletteProps> = ({
  isOpen,
  onClose,
  layers,
  customEffects,
  onSpawnNode,
}) => {
  const [search, setSearch] = useState('');

  if (!isOpen) return null;

  const query = search.trim().toLowerCase();
  const filteredEffects = EFFECTS.filter(
    (e) =>
      !query ||
      e.name.toLowerCase().includes(query) ||
      e.description.toLowerCase().includes(query),
  );

  const filteredCustomEffects = customEffects.filter(
    (c) =>
      !query ||
      c.name.toLowerCase().includes(query) ||
      (c.description ?? '').toLowerCase().includes(query),
  );

  const handleDragStart = (
    e: React.DragEvent<HTMLButtonElement>,
    payload: PaletteSpawnPayload,
  ) => {
    e.dataTransfer.setData('application/x-tone-node', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <>
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-30 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Node Palette"
        className="fixed left-0 top-[97px] bottom-0 w-[84vw] max-w-[290px] lg:static lg:w-[260px] shrink-0 bg-[#131722] border-r border-white/[0.08] flex flex-col z-40 shadow-2xl lg:shadow-none"
      >
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2">
            <SvgMixerView className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-semibold text-slate-100">Node Palette</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Node Palette"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            <SvgClose className="w-4 h-4" />
          </button>
        </div>

        <div className="p-2.5 border-b border-white/[0.06] shrink-0">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter nodes..."
            aria-label="Filter palette nodes"
            className="w-full h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-5">
          {/* Layer Sources */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
              <SvgInstrument className="w-3.5 h-3.5 text-amber-400" />
              <span>Layer Sources</span>
            </div>
            <div className="space-y-1.5">
              {layers
                .filter((l) => !query || l.name.toLowerCase().includes(query))
                .map((layer) => {
                  const payload: PaletteSpawnPayload = {
                    type: 'layerSource',
                    layerId: layer.id,
                    label: layer.name,
                  };
                  return (
                    <button
                      key={layer.id}
                      type="button"
                      draggable
                      onDragStart={(e) => handleDragStart(e, payload)}
                      onClick={() => onSpawnNode(payload)}
                      className="w-full min-h-[42px] px-2.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.07] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: layer.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-200 truncate">
                            {layer.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {getInstrumentDefinition(layer.instrumentId).name}
                          </div>
                        </div>
                      </div>
                      <SvgPlus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
            </div>
          </section>

          {/* Mix & Generators */}
          {(!query ||
            'gain bus mixer'.includes(query) ||
            'tone oscillator'.includes(query)) && (
            <section className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-400">
                Mix &amp; Generators
              </div>
              <div className="space-y-1.5">
                {(!query || 'gain bus mixer'.includes(query)) && (
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) =>
                      handleDragStart(e, { type: 'gain', label: 'Gain / Bus' })
                    }
                    onClick={() => onSpawnNode({ type: 'gain', label: 'Gain / Bus' })}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.07] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div>
                      <div className="text-xs font-medium text-emerald-300">Gain / Bus Mixer</div>
                      <div className="text-[10px] text-slate-400">Level, pan &amp; multi-input sum</div>
                    </div>
                    <SvgPlus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                )}

                {(!query || 'tone oscillator'.includes(query)) && (
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) =>
                      handleDragStart(e, { type: 'oscillator', label: 'Tone Oscillator' })
                    }
                    onClick={() =>
                      onSpawnNode({ type: 'oscillator', label: 'Tone Oscillator' })
                    }
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.07] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div>
                      <div className="text-xs font-medium text-violet-300">Tone Oscillator</div>
                      <div className="text-[10px] text-slate-400">Continuous synth harmonic tone</div>
                    </div>
                    <SvgPlus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Custom Tone Effects */}
          {filteredCustomEffects.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                <SvgEffects className="w-3.5 h-3.5 text-amber-400" />
                <span>Custom Effects ({filteredCustomEffects.length})</span>
              </div>
              <div className="space-y-1.5">
                {filteredCustomEffects.map((cfx) => {
                  const payload: PaletteSpawnPayload = {
                    type: 'customEffect',
                    customEffectId: cfx.id,
                    label: cfx.name,
                  };
                  return (
                    <button
                      key={cfx.id}
                      type="button"
                      draggable
                      onDragStart={(e) => handleDragStart(e, payload)}
                      onClick={() => onSpawnNode(payload)}
                      className="w-full min-h-[42px] px-2.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-amber-500/25 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-amber-200 truncate">
                          {cfx.name}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {cfx.description || `${cfx.nodes.length} mixed nodes`}
                        </div>
                      </div>
                      <SvgPlus className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Audio Effects (All 20) */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
              <SvgEffects className="w-3.5 h-3.5 text-sky-400" />
              <span>Effect Nodes ({filteredEffects.length})</span>
            </div>
            <div className="space-y-1.5">
              {filteredEffects.map((eff) => {
                const payload: PaletteSpawnPayload = {
                  type: 'effect',
                  effectId: eff.id,
                  label: eff.name,
                };
                return (
                  <button
                    key={eff.id}
                    type="button"
                    draggable
                    onDragStart={(e) => handleDragStart(e, payload)}
                    onClick={() => onSpawnNode(payload)}
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.07] text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-sky-200 truncate">{eff.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{eff.description}</div>
                    </div>
                    <SvgPlus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </aside>
    </>
  );
};
