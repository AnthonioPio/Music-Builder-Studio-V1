import React, { useState } from 'react';
import {
  EFFECTS,
  INSTRUMENTS,
  getEffectDefinition,
} from '../constants/audioCatalog';
import type {
  CustomToneEffect,
  EffectId,
  InstrumentId,
  Layer,
  OscillatorWave,
  ToneGraphEdge,
  ToneGraphNode,
} from '../types/music';
import { getDefaultEffectParams, wouldCreateCycle } from '../utils/toneGraph';
import { SvgCheck, SvgClear, SvgClose, SvgPlay, SvgPlus } from './Icons';

interface ToneMixerInspectorProps {
  isOpen: boolean;
  onClose: () => void;
  nodes: ToneGraphNode[];
  edges: ToneGraphEdge[];
  layers: Layer[];
  customEffects: CustomToneEffect[];
  masterVolume: number;
  selectedNodeIds: Set<string>;
  selectedEdgeId: string | null;
  onUpdateNode: (id: string, patch: Partial<ToneGraphNode>) => void;
  onDeleteNode: (id: string) => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onChangeMasterVolume: (vol: number) => void;
  onAddEdge: (fromNodeId: string, toNodeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onAuditionLayer: (layerId: string) => void;
  onPreviewMix: (instrumentId: InstrumentId) => void;
  onSaveCustomEffect: (name: string, useSelectionOnly: boolean) => boolean;
  onApplyCustomEffectToLayer: (customEffectId: string, layerId: string) => void;
  onLoadCustomEffectToGraph: (customEffectId: string) => void;
  onDeleteCustomEffect: (customEffectId: string) => void;
  onResetGraph: () => void;
  onClearEffectCanvas: () => void;
}

export const ToneMixerInspector: React.FC<ToneMixerInspectorProps> = ({
  isOpen,
  onClose,
  nodes,
  edges,
  layers,
  customEffects,
  masterVolume,
  selectedNodeIds,
  selectedEdgeId,
  onUpdateNode,
  onDeleteNode,
  onUpdateLayer,
  onChangeMasterVolume,
  onAddEdge,
  onDeleteEdge,
  onAuditionLayer,
  onPreviewMix,
  onSaveCustomEffect,
  onApplyCustomEffectToLayer,
  onLoadCustomEffectToGraph,
  onDeleteCustomEffect,
  onResetGraph,
  onClearEffectCanvas,
}) => {
  const [connectTargetId, setConnectTargetId] = useState<string>('');
  const [previewInstrumentId, setPreviewInstrumentId] = useState<InstrumentId>(
    layers[0]?.instrumentId ?? 'piano',
  );
  const [customEffectName, setCustomEffectName] = useState<string>('');
  const [useSelectionOnly, setUseSelectionOnly] = useState<boolean>(false);
  const [applyTargetLayerId, setApplyTargetLayerId] = useState<string>(
    layers[0]?.id ?? '',
  );
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const selectedNodes = nodes.filter((n) => selectedNodeIds.has(n.id));
  const selectedProcessingCount = selectedNodes.filter(
    (n) => n.type !== 'layerSource' && n.type !== 'master',
  ).length;
  const totalProcessingCount = nodes.filter(
    (n) => n.type !== 'layerSource' && n.type !== 'master',
  ).length;

  const primaryNode = selectedNodes[0] ?? null;
  const selectedEdge = edges.find((e) => e.id === selectedEdgeId) ?? null;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const layerMap = new Map(layers.map((l) => [l.id, l]));

  const incomingEdges = primaryNode
    ? edges.filter((e) => e.toNodeId === primaryNode.id)
    : [];
  const outgoingEdges = primaryNode
    ? edges.filter((e) => e.fromNodeId === primaryNode.id)
    : [];

  const validOutputTargets = primaryNode
    ? nodes.filter((target) => {
        if (target.id === primaryNode.id) return false;
        if (target.type === 'layerSource' || target.type === 'oscillator') return false;
        if (edges.some((e) => e.fromNodeId === primaryNode.id && e.toNodeId === target.id)) {
          return false;
        }
        return !wouldCreateCycle(edges, primaryNode.id, target.id);
      })
    : [];

  const safeApplyLayerId = layers.some((l) => l.id === applyTargetLayerId)
    ? applyTargetLayerId
    : layers[0]?.id ?? '';

  const handleSaveSubmit = () => {
    const fallbackName = `Custom Tone ${customEffects.length + 1}`;
    const ok = onSaveCustomEffect(
      customEffectName.trim() || fallbackName,
      useSelectionOnly && selectedProcessingCount > 0,
    );
    if (ok) {
      setCustomEffectName('');
      setSaveFeedback('Saved! Apply it below or from Instruments / Effects.');
      window.setTimeout(() => setSaveFeedback(null), 3200);
    } else {
      setSaveFeedback('Add at least one effect, gain, or oscillator node to save.');
      window.setTimeout(() => setSaveFeedback(null), 3200);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-30 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Tone Mixer Inspector"
        className="fixed right-0 top-[97px] bottom-0 w-[88vw] max-w-[340px] lg:static lg:w-[320px] xl:w-[340px] shrink-0 bg-[#131722] border-l border-white/[0.08] flex flex-col z-40 shadow-2xl lg:shadow-none"
      >
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/[0.08] shrink-0">
          <h2 className="text-xs font-semibold text-slate-100">
            {primaryNode
              ? 'Node Inspector'
              : selectedEdge
                ? 'Cable Inspector'
                : 'Tone Mix & Custom FX'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Inspector"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            <SvgClose className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
          {/* Save Mixed Tone as Custom Effect (always reachable) */}
          <section className="bg-[#0B0E14] rounded-xl p-3.5 border border-amber-500/25 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-amber-300">
                Save Mix as Custom Effect
              </span>
              <span className="text-[11px] font-mono-tabular text-slate-400">
                {totalProcessingCount} fx node{totalProcessingCount === 1 ? '' : 's'}
              </span>
            </div>

            {/* Preview Mix on Any Instrument */}
            <div className="flex items-center gap-1.5">
              <select
                value={previewInstrumentId}
                onChange={(e) => setPreviewInstrumentId(e.target.value as InstrumentId)}
                aria-label="Preview Instrument"
                className="flex-1 min-w-0 h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100"
              >
                {INSTRUMENTS.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    Test: {inst.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onPreviewMix(previewInstrumentId)}
                className="h-9 px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.1] text-amber-300 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <SvgPlay className="w-3.5 h-3.5" />
                <span>Preview</span>
              </button>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={customEffectName}
                onChange={(e) => setCustomEffectName(e.target.value)}
                placeholder={`Effect name (e.g. Custom Tone ${customEffects.length + 1})`}
                aria-label="Custom Effect Name"
                className="w-full h-9 px-2.5 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />

              {selectedProcessingCount > 0 && (
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useSelectionOnly}
                    onChange={(e) => setUseSelectionOnly(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 cursor-pointer"
                  />
                  <span>
                    Save only selected nodes ({selectedProcessingCount})
                  </span>
                </label>
              )}

              <button
                type="button"
                onClick={handleSaveSubmit}
                disabled={totalProcessingCount === 0}
                className="w-full h-9 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <SvgCheck className="w-3.5 h-3.5" />
                <span>Save as Custom Effect</span>
              </button>

              {saveFeedback && (
                <div className="text-[11px] text-emerald-300 leading-snug">
                  {saveFeedback}
                </div>
              )}
            </div>
          </section>

          {/* Selected Cable Inspector */}
          {!primaryNode && selectedEdge && (
            <div className="bg-[#0B0E14] rounded-xl p-3.5 border border-white/[0.08] space-y-3">
              <div className="text-xs font-semibold text-slate-200">Patch Cable</div>
              <div className="text-xs text-slate-300 space-y-1">
                <div>
                  <span className="text-slate-500">From: </span>
                  <span className="font-medium text-amber-300">
                    {nodeMap.get(selectedEdge.fromNodeId)?.label ?? 'Unknown'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">To: </span>
                  <span className="font-medium text-sky-300">
                    {nodeMap.get(selectedEdge.toNodeId)?.label ?? 'Unknown'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDeleteEdge(selectedEdge.id)}
                className="w-full h-9 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <SvgClear className="w-3.5 h-3.5" />
                <span>Disconnect Cable</span>
              </button>
            </div>
          )}

          {/* Empty Selection Overview & Saved Custom Effects Library */}
          {!primaryNode && !selectedEdge && (
            <div className="space-y-4">
              {customEffects.length > 0 && (
                <section className="bg-[#0B0E14] rounded-xl p-3.5 border border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">
                      Saved Custom Effects ({customEffects.length})
                    </span>
                    <select
                      value={safeApplyLayerId}
                      onChange={(e) => setApplyTargetLayerId(e.target.value)}
                      aria-label="Target Layer for Custom Effect"
                      className="h-7 px-2 rounded bg-[#1A202E] border border-white/[0.08] text-[11px] text-slate-200 max-w-[130px]"
                    >
                      {layers.map((l) => (
                        <option key={l.id} value={l.id}>
                          To: {l.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    {customEffects.map((cfx) => {
                      const targetLayer = layers.find((l) => l.id === safeApplyLayerId);
                      const isApplied =
                        targetLayer?.effectId === 'custom' &&
                        targetLayer?.customEffectId === cfx.id;
                      return (
                        <div
                          key={cfx.id}
                          className="p-2.5 rounded-lg bg-[#131722] border border-white/[0.07] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-amber-200 truncate">
                                {cfx.name}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {cfx.description || `${cfx.nodes.length} nodes`}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onDeleteCustomEffect(cfx.id)}
                              title="Delete custom effect"
                              aria-label={`Delete ${cfx.name}`}
                              className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 shrink-0 cursor-pointer"
                            >
                              <SvgClear className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (safeApplyLayerId) {
                                  onApplyCustomEffectToLayer(cfx.id, safeApplyLayerId);
                                }
                              }}
                              className={`flex-1 h-8 px-2 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                                isApplied
                                  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                                  : 'bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/30 text-sky-200'
                              }`}
                            >
                              {isApplied ? 'Applied to Layer' : 'Apply to Layer'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onLoadCustomEffectToGraph(cfx.id)}
                              className="h-8 px-2.5 rounded-md bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-[11px] text-slate-200 cursor-pointer"
                            >
                              Remix
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <div className="bg-[#0B0E14] rounded-xl p-3.5 border border-white/[0.07] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">Master Volume</span>
                  <span className="font-mono-tabular text-amber-300">
                    {Math.round(masterVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.01}
                  value={masterVolume}
                  onChange={(e) => onChangeMasterVolume(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onClearEffectCanvas}
                  className="w-full h-9 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-slate-200 cursor-pointer"
                >
                  New Blank Effect Canvas
                </button>
                <button
                  type="button"
                  onClick={onResetGraph}
                  className="w-full h-9 rounded-lg bg-[#0B0E14] hover:bg-[#1A202E] border border-white/[0.08] text-xs font-medium text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Reset Default Layer Routing
                </button>
              </div>
            </div>
          )}

          {/* Selected Node Inspector */}
          {primaryNode && (
            <>
              <section className="bg-[#0B0E14] rounded-xl p-3 border border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={primaryNode.label}
                    onChange={(e) =>
                      onUpdateNode(primaryNode.id, { label: e.target.value })
                    }
                    aria-label="Node Label"
                    className="flex-1 min-w-0 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs font-semibold text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                  {primaryNode.type !== 'master' && (
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={primaryNode.enabled}
                        onChange={(e) =>
                          onUpdateNode(primaryNode.id, { enabled: e.target.checked })
                        }
                        className="w-4 h-4 accent-amber-500 cursor-pointer"
                      />
                      <span>Active</span>
                    </label>
                  )}
                </div>

                {/* Custom Effect Node Info */}
                {primaryNode.type === 'customEffect' && (() => {
                  const cfx = customEffects.find((c) => c.id === primaryNode.customEffectId);
                  return (
                    <div className="space-y-2 pt-2 border-t border-white/[0.06] text-xs">
                      <div className="text-slate-400">
                        {cfx
                          ? cfx.description || `${cfx.nodes.length} mixed tone nodes`
                          : 'Custom effect preset'}
                      </div>
                      {cfx && (
                        <button
                          type="button"
                          onClick={() => onLoadCustomEffectToGraph(cfx.id)}
                          className="w-full h-8 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-amber-300 cursor-pointer"
                        >
                          Unpack Nodes to Remix
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Layer Source Controls */}
                {primaryNode.type === 'layerSource' && (() => {
                  const layer = primaryNode.layerId
                    ? layerMap.get(primaryNode.layerId)
                    : undefined;
                  return (
                    <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                      <label className="space-y-1 block">
                        <span className="text-[11px] text-slate-400">Linked Layer</span>
                        <select
                          value={primaryNode.layerId ?? ''}
                          onChange={(e) => {
                            const nextLayer = layerMap.get(e.target.value);
                            onUpdateNode(primaryNode.id, {
                              layerId: e.target.value,
                              label: nextLayer?.name ?? primaryNode.label,
                            });
                          }}
                          className="w-full h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100"
                        >
                          {layers.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      {layer && (
                        <>
                          <label className="space-y-1 block">
                            <span className="text-[11px] text-slate-400">Instrument</span>
                            <select
                              value={layer.instrumentId}
                              onChange={(e) =>
                                onUpdateLayer(layer.id, {
                                  instrumentId: e.target.value as Layer['instrumentId'],
                                })
                              }
                              className="w-full h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100"
                            >
                              {INSTRUMENTS.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                  {inst.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-slate-400">Layer Volume</span>
                              <span className="font-mono-tabular text-amber-300">
                                {Math.round(layer.volume * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={1.2}
                              step={0.01}
                              value={layer.volume}
                              onChange={(e) =>
                                onUpdateLayer(layer.id, { volume: parseFloat(e.target.value) })
                              }
                              className="studio-slider w-full"
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onAuditionLayer(layer.id)}
                              className="flex-1 h-9 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <SvgPlay className="w-3.5 h-3.5" />
                              <span>Test Tone</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateLayer(layer.id, { muted: !layer.muted })
                              }
                              className={`h-9 px-3 rounded-lg border text-xs font-medium cursor-pointer ${
                                layer.muted
                                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                                  : 'bg-[#1A202E] border-white/[0.08] text-slate-200'
                              }`}
                            >
                              {layer.muted ? 'Muted' : 'Mute'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}

                {/* Effect Node Controls */}
                {primaryNode.type === 'effect' && (() => {
                  const effId: EffectId = primaryNode.effectId ?? 'none';
                  const def = getEffectDefinition(effId);
                  const params = primaryNode.effectParams ?? getDefaultEffectParams(effId);

                  return (
                    <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                      <label className="space-y-1 block">
                        <span className="text-[11px] text-slate-400">Effect Type</span>
                        <select
                          value={effId}
                          onChange={(e) => {
                            const nextId = e.target.value as EffectId;
                            onUpdateNode(primaryNode.id, {
                              effectId: nextId,
                              label: getEffectDefinition(nextId).name,
                              effectParams: getDefaultEffectParams(nextId),
                            });
                          }}
                          className="w-full h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100"
                        >
                          {EFFECTS.map((ef) => (
                            <option key={ef.id} value={ef.id}>
                              {ef.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="space-y-2.5">
                        {def.params.map((param) => {
                          const raw = params[param.key] ?? param.defaultValue;
                          if (param.type === 'checkbox') {
                            return (
                              <label
                                key={param.key}
                                className="flex items-center justify-between py-1 text-xs text-slate-200 cursor-pointer"
                              >
                                <span>{param.label}</span>
                                <input
                                  type="checkbox"
                                  checked={Boolean(raw)}
                                  onChange={(e) =>
                                    onUpdateNode(primaryNode.id, {
                                      effectParams: {
                                        ...params,
                                        [param.key]: e.target.checked,
                                      },
                                    })
                                  }
                                  className="w-4 h-4 accent-amber-500 cursor-pointer"
                                />
                              </label>
                            );
                          }

                          const val = typeof raw === 'number' ? raw : Number(param.defaultValue);
                          const min = param.min ?? 0;
                          const max = param.max ?? 100;
                          const step = param.step ?? 1;

                          return (
                            <div key={param.key} className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-slate-400">{param.label}</span>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={min}
                                    max={max}
                                    step={step}
                                    value={Number(val.toFixed(4))}
                                    onChange={(e) => {
                                      const v = parseFloat(e.target.value);
                                      if (!Number.isNaN(v)) {
                                        onUpdateNode(primaryNode.id, {
                                          effectParams: {
                                            ...params,
                                            [param.key]: Math.max(min, Math.min(max, v)),
                                          },
                                        });
                                      }
                                    }}
                                    className="w-16 h-7 px-1.5 rounded bg-[#1A202E] border border-white/[0.08] text-[11px] font-mono-tabular text-right text-amber-300"
                                  />
                                  {param.unit && (
                                    <span className="text-[10px] text-slate-500 w-5">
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
                                value={val}
                                onChange={(e) =>
                                  onUpdateNode(primaryNode.id, {
                                    effectParams: {
                                      ...params,
                                      [param.key]: parseFloat(e.target.value),
                                    },
                                  })
                                }
                                className="studio-slider w-full"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Gain / Bus Mixer Controls */}
                {primaryNode.type === 'gain' && (
                  <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Bus Gain</span>
                        <span className="font-mono-tabular text-emerald-300">
                          {Math.round((primaryNode.gain ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.01}
                        value={primaryNode.gain ?? 1}
                        onChange={(e) =>
                          onUpdateNode(primaryNode.id, {
                            gain: parseFloat(e.target.value),
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Stereo Pan</span>
                        <span className="font-mono-tabular text-slate-200">
                          {(primaryNode.pan ?? 0).toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={primaryNode.pan ?? 0}
                        onChange={(e) =>
                          onUpdateNode(primaryNode.id, {
                            pan: parseFloat(e.target.value),
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                  </div>
                )}

                {/* Oscillator Controls */}
                {primaryNode.type === 'oscillator' && (
                  <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                    <label className="space-y-1 block">
                      <span className="text-[11px] text-slate-400">Waveform</span>
                      <select
                        value={primaryNode.waveform ?? 'sine'}
                        onChange={(e) =>
                          onUpdateNode(primaryNode.id, {
                            waveform: e.target.value as OscillatorWave,
                          })
                        }
                        className="w-full h-9 px-2 rounded-lg bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100"
                      >
                        <option value="sine">Sine</option>
                        <option value="triangle">Triangle</option>
                        <option value="sawtooth">Sawtooth</option>
                        <option value="square">Square</option>
                      </select>
                    </label>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Frequency (Hz)</span>
                        <input
                          type="number"
                          min={20}
                          max={2000}
                          step={1}
                          value={primaryNode.frequency ?? 220}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isNaN(v)) {
                              onUpdateNode(primaryNode.id, {
                                frequency: Math.max(20, Math.min(2000, v)),
                              });
                            }
                          }}
                          className="w-16 h-7 px-1.5 rounded bg-[#1A202E] border border-white/[0.08] text-[11px] font-mono-tabular text-right text-amber-300"
                        />
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={2000}
                        step={1}
                        value={primaryNode.frequency ?? 220}
                        onChange={(e) =>
                          onUpdateNode(primaryNode.id, {
                            frequency: parseFloat(e.target.value),
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">Output Level</span>
                        <span className="font-mono-tabular text-violet-300">
                          {Math.round((primaryNode.gain ?? 0.12) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.6}
                        step={0.01}
                        value={primaryNode.gain ?? 0.12}
                        onChange={(e) =>
                          onUpdateNode(primaryNode.id, {
                            gain: parseFloat(e.target.value),
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                  </div>
                )}

                {/* Master Output Controls */}
                {primaryNode.type === 'master' && (
                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400">Master Volume</span>
                      <span className="font-mono-tabular text-amber-300">
                        {Math.round(masterVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.01}
                      value={masterVolume}
                      onChange={(e) => onChangeMasterVolume(parseFloat(e.target.value))}
                      className="studio-slider w-full"
                    />
                  </div>
                )}
              </section>

              {/* Node Connections (Touch-Friendly Patching) */}
              <section className="bg-[#0B0E14] rounded-xl p-3 border border-white/[0.08] space-y-3">
                <div className="text-xs font-semibold text-slate-200">Connections</div>

                {primaryNode.type !== 'master' && validOutputTargets.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={
                        validOutputTargets.some((t) => t.id === connectTargetId)
                          ? connectTargetId
                          : validOutputTargets[0]?.id ?? ''
                      }
                      onChange={(e) => setConnectTargetId(e.target.value)}
                      aria-label="Connect output to node"
                      className="flex-1 min-w-0 h-8 px-2 rounded-md bg-[#1A202E] border border-white/[0.08] text-xs text-slate-100"
                    >
                      {validOutputTargets.map((t) => (
                        <option key={t.id} value={t.id}>
                          To: {t.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const dst = validOutputTargets.some((t) => t.id === connectTargetId)
                          ? connectTargetId
                          : validOutputTargets[0]?.id;
                        if (dst) onAddEdge(primaryNode.id, dst);
                      }}
                      className="h-8 px-2.5 rounded-md bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <SvgPlus className="w-3.5 h-3.5" />
                      <span>Wire</span>
                    </button>
                  </div>
                )}

                {incomingEdges.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-400">Incoming</div>
                    {incomingEdges.map((e) => (
                      <div
                        key={e.id}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#131722] text-xs"
                      >
                        <span className="truncate text-slate-200">
                          ← {nodeMap.get(e.fromNodeId)?.label ?? 'Node'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteEdge(e.id)}
                          className="text-rose-300 hover:text-rose-200 text-[11px] cursor-pointer shrink-0"
                        >
                          Unwire
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {outgoingEdges.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-400">Outgoing</div>
                    {outgoingEdges.map((e) => (
                      <div
                        key={e.id}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#131722] text-xs"
                      >
                        <span className="truncate text-slate-200">
                          → {nodeMap.get(e.toNodeId)?.label ?? 'Node'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteEdge(e.id)}
                          className="text-rose-300 hover:text-rose-200 text-[11px] cursor-pointer shrink-0"
                        >
                          Unwire
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {primaryNode.type !== 'master' && (
                  <button
                    type="button"
                    onClick={() => onDeleteNode(primaryNode.id)}
                    className="w-full h-9 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <SvgClear className="w-3.5 h-3.5" />
                    <span>Delete Node</span>
                  </button>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
    </>
  );
};
