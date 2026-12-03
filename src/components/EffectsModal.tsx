import React, { useState } from 'react';
import { EFFECTS, getEffectDefinition } from '../constants/audioCatalog';
import type { CustomToneEffect, EffectId, Layer } from '../types/music';
import { SvgCheck, SvgClear, SvgClose, SvgEffects, SvgPlay } from './Icons';

interface EffectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  layers: Layer[];
  customEffects: CustomToneEffect[];
  targetLayerId: string;
  onSelectTargetLayer: (id: string) => void;
  onUpdateLayerEffect: (
    layerId: string,
    effectId: EffectId,
    enabled: boolean,
    paramKey?: string,
    paramValue?: number | boolean,
  ) => void;
  onApplyCustomEffectToLayer: (customEffectId: string, layerId: string, enabled?: boolean) => void;
  onDeleteCustomEffect: (customEffectId: string) => void;
  onAuditionNote: (midi: number, layerId: string) => void;
}

export const EffectsModal: React.FC<EffectsModalProps> = ({
  isOpen,
  onClose,
  layers,
  customEffects,
  targetLayerId,
  onSelectTargetLayer,
  onUpdateLayerEffect,
  onApplyCustomEffectToLayer,
  onDeleteCustomEffect,
  onAuditionNote,
}) => {
  const [selectedEffectPreview, setSelectedEffectPreview] = useState<EffectId | null>(null);
  const [selectedCustomPreviewId, setSelectedCustomPreviewId] = useState<string | null>(null);

  if (!isOpen) return null;

  const layer = layers.find((l) => l.id === targetLayerId) ?? layers[0];
  if (!layer) return null;

  const activeEffectId = selectedEffectPreview ?? layer.effectId;
  const activeCustomId =
    activeEffectId === 'custom'
      ? selectedCustomPreviewId ?? layer.customEffectId ?? customEffects[0]?.id
      : undefined;
  const activeCustomDef = activeCustomId
    ? customEffects.find((c) => c.id === activeCustomId)
    : undefined;
  const activeDef = getEffectDefinition(activeEffectId);
  const currentParams = layer.effectParams[activeEffectId] ?? {};

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Audio Effects Rack"
    >
      <div className="w-full max-w-4xl max-h-[88dvh] bg-[#131722] border border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5">
            <SvgEffects className="w-5 h-5 text-sky-400" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              Tone &amp; Effects Rack
            </h2>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <select
              value={layer.id}
              onChange={(e) => {
                onSelectTargetLayer(e.target.value);
                setSelectedEffectPreview(null);
                setSelectedCustomPreviewId(null);
              }}
              aria-label="Target Layer"
              className="h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-200 focus:outline-none"
            >
              {layers.map((l) => (
                <option key={l.id} value={l.id}>
                  Layer: {l.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onAuditionNote(60, layer.id)}
              className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <SvgPlay className="w-3.5 h-3.5" />
              <span>Test Tone</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Effects Rack"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <SvgClose className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Custom Effects + 20 Built-in Effects + Parameter Controls */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Effects List */}
          <div className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-white/[0.08] overflow-y-auto studio-scroll p-2.5 space-y-3 max-h-[34vh] md:max-h-none">
            {customEffects.length > 0 && (
              <div className="space-y-1.5">
                <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Custom Tone Effects
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-1 gap-1.5">
                  {customEffects.map((cfx) => {
                    const isLayerActive =
                      layer.effectId === 'custom' && layer.customEffectId === cfx.id;
                    const isSelected =
                      activeEffectId === 'custom' && activeCustomId === cfx.id;
                    return (
                      <button
                        key={cfx.id}
                        type="button"
                        onClick={() => {
                          setSelectedEffectPreview('custom');
                          setSelectedCustomPreviewId(cfx.id);
                          onApplyCustomEffectToLayer(cfx.id, layer.id, true);
                        }}
                        className={`min-h-[40px] px-3 py-2 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500/20 border border-amber-400/50 text-amber-200'
                            : 'bg-[#0B0E14] border border-amber-500/20 text-slate-200 hover:bg-[#1A202E]'
                        }`}
                      >
                        <span className="truncate">{cfx.name}</span>
                        {isLayerActive && (
                          <SvgCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {customEffects.length > 0 && (
                <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Built-in Effects
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-1 gap-1.5">
                {EFFECTS.map((eff) => {
                  const isLayerActive = layer.effectId === eff.id;
                  const isSelected = activeEffectId === eff.id;
                  return (
                    <button
                      key={eff.id}
                      type="button"
                      onClick={() => {
                        setSelectedEffectPreview(eff.id);
                        setSelectedCustomPreviewId(null);
                        onUpdateLayerEffect(layer.id, eff.id, true);
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-sky-500/20 border border-sky-400/50 text-sky-200'
                          : 'bg-[#0B0E14] border border-white/[0.06] text-slate-300 hover:bg-[#1A202E]'
                      }`}
                    >
                      <span className="truncate">{eff.name}</span>
                      {isLayerActive && <SvgCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Effect Parameter Panel */}
          <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-5 space-y-5">
            {activeEffectId === 'custom' && activeCustomDef ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/[0.08]">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-amber-200">
                      {activeCustomDef.name}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {activeCustomDef.description ||
                        `${activeCustomDef.nodes.length} mixed nodes from Tone Mixer`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={
                          layer.effectId === 'custom' &&
                          layer.customEffectId === activeCustomDef.id
                            ? layer.effectEnabled
                            : false
                        }
                        onChange={(e) =>
                          onApplyCustomEffectToLayer(
                            activeCustomDef.id,
                            layer.id,
                            e.target.checked,
                          )
                        }
                        className="w-4 h-4 accent-amber-400 cursor-pointer"
                      />
                      <span className="text-xs font-medium text-slate-200">
                        Effect Enabled
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCustomEffect(activeCustomDef.id);
                        setSelectedEffectPreview(null);
                        setSelectedCustomPreviewId(null);
                      }}
                      className="h-9 px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <SvgClear className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                <div className="bg-[#0B0E14] rounded-xl p-4 border border-white/[0.07] space-y-3">
                  <div className="text-xs font-semibold text-slate-200">
                    Signal Chain ({activeCustomDef.nodes.length} nodes ·{' '}
                    {activeCustomDef.edges.length} connections)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeCustomDef.nodes.map((node) => (
                      <div
                        key={node.id}
                        className="px-2.5 py-1.5 rounded-lg bg-[#131722] border border-white/[0.08] text-xs text-slate-200"
                      >
                        {node.label}
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-slate-400">
                    To tweak or remix this custom tone, open Tone Mixer and click Remix in the Inspector.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/[0.08]">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-slate-100">{activeDef.name}</h3>
                    <p className="text-xs text-slate-400">{activeDef.description}</p>
                  </div>

                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={layer.effectId === activeDef.id ? layer.effectEnabled : false}
                      onChange={(e) =>
                        onUpdateLayerEffect(layer.id, activeDef.id, e.target.checked)
                      }
                      className="w-4 h-4 accent-sky-400 cursor-pointer"
                    />
                    <span className="text-xs font-medium text-slate-200">Effect Enabled</span>
                  </label>
                </div>

                <div className="space-y-4">
                  {activeDef.params.map((param) => {
                    const rawVal = currentParams[param.key] ?? param.defaultValue;

                    if (param.type === 'checkbox') {
                      return (
                        <label
                          key={param.key}
                          className="flex items-center justify-between p-3 rounded-xl bg-[#0B0E14] border border-white/[0.07] cursor-pointer"
                        >
                          <span className="text-xs font-medium text-slate-200">{param.label}</span>
                          <input
                            type="checkbox"
                            checked={Boolean(rawVal)}
                            onChange={(e) =>
                              onUpdateLayerEffect(
                                layer.id,
                                activeDef.id,
                                layer.effectEnabled,
                                param.key,
                                e.target.checked,
                              )
                            }
                            className="w-4 h-4 accent-amber-500 cursor-pointer"
                          />
                        </label>
                      );
                    }

                    const numVal = typeof rawVal === 'number' ? rawVal : Number(param.defaultValue);
                    const min = param.min ?? 0;
                    const max = param.max ?? 100;
                    const step = param.step ?? 1;

                    return (
                      <div
                        key={param.key}
                        className="p-3 rounded-xl bg-[#0B0E14] border border-white/[0.07] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-200">{param.label}</span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={min}
                              max={max}
                              step={step}
                              value={Number(numVal.toFixed(4))}
                              onChange={(e) => {
                                const v = parseFloat(e.target.value);
                                if (!Number.isNaN(v)) {
                                  onUpdateLayerEffect(
                                    layer.id,
                                    activeDef.id,
                                    layer.effectEnabled,
                                    param.key,
                                    Math.max(min, Math.min(max, v)),
                                  );
                                }
                              }}
                              className="w-20 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.1] text-xs font-mono-tabular text-right text-amber-300 focus:outline-none"
                            />
                            {param.unit && (
                              <span className="text-[11px] font-mono-tabular text-slate-400 w-7">
                                {param.unit}
                              </span>
                            )}
                          </div>
                        </div>

                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={step}
                          value={numVal}
                          onChange={(e) =>
                            onUpdateLayerEffect(
                              layer.id,
                              activeDef.id,
                              layer.effectEnabled,
                              param.key,
                              parseFloat(e.target.value),
                            )
                          }
                          aria-label={param.label}
                          className="studio-slider w-full"
                        />
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
