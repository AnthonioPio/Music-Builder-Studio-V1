import React, { useCallback, useEffect, useState } from 'react';
import { sampleEngine } from '../audio/samples/sampleEngine';
import { getAllSampledInstrumentIds, type SoundEngineMode } from '../audio/samples/soundfontMap';
import { EFFECTS, INSTRUMENT_CATEGORIES, INSTRUMENTS } from '../constants/audioCatalog';
import type { CustomToneEffect, EffectId, InstrumentId, Layer } from '../types/music';
import { SvgCheck, SvgClose, SvgEffects, SvgInstrument, SvgPlay } from './Icons';

interface InstrumentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  layers: Layer[];
  customEffects: CustomToneEffect[];
  targetLayerId: string;
  onSelectTargetLayer: (id: string) => void;
  onSelectInstrument: (layerId: string, instrumentId: InstrumentId) => void;
  onUpdateLayerEffect: (layerId: string, effectId: EffectId, enabled: boolean) => void;
  onApplyCustomEffectToLayer: (customEffectId: string, layerId: string, enabled?: boolean) => void;
  onAuditionNote: (midi: number, layerId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export const InstrumentsModal: React.FC<InstrumentsModalProps> = ({
  isOpen,
  onClose,
  layers,
  customEffects,
  targetLayerId,
  onSelectTargetLayer,
  onSelectInstrument,
  onUpdateLayerEffect,
  onApplyCustomEffectToLayer,
  onAuditionNote,
}) => {
  const [soundMode, setSoundMode] = useState<SoundEngineMode>(() => sampleEngine.getMode());
  const [cacheBytes, setCacheBytes] = useState(0);
  const [cachedCount, setCachedCount] = useState(0);
  const [cachingProgress, setCachingProgress] = useState<{ done: number; total: number } | null>(
    null,
  );

  const refreshCacheSummary = useCallback(async () => {
    const summary = await sampleEngine.getCacheSummary();
    setCacheBytes(summary.totalBytes);
    setCachedCount(summary.instrumentCount);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setSoundMode(sampleEngine.getMode());
    void refreshCacheSummary();
    return sampleEngine.subscribeMode((next) => {
      setSoundMode(next);
    });
  }, [isOpen, refreshCacheSummary]);

  if (!isOpen) return null;

  const layer = layers.find((l) => l.id === targetLayerId) ?? layers[0];
  if (!layer) return null;

  const effectSelectValue =
    layer.effectId === 'custom' && layer.customEffectId
      ? `custom:${layer.customEffectId}`
      : layer.effectId;

  const handleCacheAll = async () => {
    if (cachingProgress || soundMode === 'synth') return;
    setCachingProgress({ done: 0, total: getAllSampledInstrumentIds().length });
    try {
      await sampleEngine.cacheAllInstruments(soundMode, (done, total) => {
        setCachingProgress({ done, total });
      });
    } finally {
      setCachingProgress(null);
      await refreshCacheSummary();
    }
  };

  const handleClearCache = async () => {
    if (cachingProgress) return;
    await sampleEngine.clearCache();
    await refreshCacheSummary();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Instruments Rack"
    >
      <div className="w-full max-w-4xl max-h-[88dvh] bg-[#131722] border border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2.5">
            <SvgInstrument className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              Instruments Library
            </h2>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <select
              value={layer.id}
              onChange={(e) => onSelectTargetLayer(e.target.value)}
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
              <span>Preview</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Instruments Library"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <SvgClose className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sound Source & On-Device Cache Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0E131D] border-b border-white/[0.08] shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-300">Sound Engine:</span>
            <select
              value={soundMode}
              onChange={(e) => {
                const next = e.target.value as SoundEngineMode;
                sampleEngine.setMode(next);
                setSoundMode(next);
                window.setTimeout(() => {
                  onAuditionNote(60, layer.id);
                  void refreshCacheSummary();
                }, 40);
              }}
              aria-label="Sound Engine Source"
              className="h-8 px-2.5 rounded-lg bg-[#131722] border border-white/[0.1] text-xs text-slate-100 focus:outline-none"
            >
              <option value="StudioReal">Real Studio Recordings (Salamander &amp; Orchestra)</option>
              <option value="FluidR3_GM">Orchestral SoundFont (FluidR3)</option>
              <option value="MusyngKite">GM SoundFont (MusyngKite)</option>
              <option value="synth">Built-in Synth (Oscillator)</option>
            </select>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {soundMode !== 'synth' && (
              <button
                type="button"
                disabled={Boolean(cachingProgress)}
                onClick={() => void handleCacheAll()}
                className="h-8 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.1] text-xs font-medium text-amber-300 disabled:opacity-60 cursor-pointer"
                title="Download and save all acoustic instrument samples into browser storage on your device for instant offline playback"
              >
                {cachingProgress
                  ? `Caching ${cachingProgress.done}/${cachingProgress.total}...`
                  : 'Save All Offline'}
              </button>
            )}

            {cachedCount > 0 && (
              <button
                type="button"
                disabled={Boolean(cachingProgress)}
                onClick={() => void handleClearCache()}
                className="h-8 px-2.5 rounded-lg bg-[#1A202E] hover:bg-rose-500/20 border border-white/[0.1] hover:border-rose-500/40 text-xs font-medium text-slate-300 hover:text-rose-300 disabled:opacity-60 cursor-pointer"
                title={`Remove ${cachedCount} cached instrument packs (${formatBytes(cacheBytes)}) from this device`}
              >
                Clear Cache ({formatBytes(cacheBytes)})
              </button>
            )}
          </div>
        </div>

        {/* Attached Tone Effect Bar (Custom & Built-in Effects) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0B0E14]/70 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <SvgEffects className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="font-medium">Attached Tone Effect:</span>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <select
              value={effectSelectValue}
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith('custom:')) {
                  const cfxId = val.slice(7);
                  onApplyCustomEffectToLayer(cfxId, layer.id, true);
                } else {
                  onUpdateLayerEffect(layer.id, val as EffectId, true);
                }
                window.setTimeout(() => onAuditionNote(60, layer.id), 25);
              }}
              aria-label="Instrument Tone Effect"
              className="h-9 px-2.5 rounded-lg bg-[#131722] border border-white/[0.1] text-xs text-slate-100 min-w-[190px] max-w-[260px]"
            >
              {customEffects.length > 0 && (
                <optgroup label="Custom Tone Effects (Tone Mixer)">
                  {customEffects.map((cfx) => (
                    <option key={cfx.id} value={`custom:${cfx.id}`}>
                      Custom: {cfx.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Built-in Effects">
                {EFFECTS.map((eff) => (
                  <option key={eff.id} value={eff.id}>
                    {eff.name}
                  </option>
                ))}
              </optgroup>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={layer.effectEnabled}
                onChange={(e) => {
                  if (layer.effectId === 'custom' && layer.customEffectId) {
                    onApplyCustomEffectToLayer(
                      layer.customEffectId,
                      layer.id,
                      e.target.checked,
                    );
                  } else {
                    onUpdateLayerEffect(layer.id, layer.effectId, e.target.checked);
                  }
                }}
                className="w-4 h-4 accent-amber-500 cursor-pointer"
              />
              <span>On</span>
            </label>
          </div>
        </div>

        {/* Categorized Instrument Grid */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-5 space-y-6">
          {INSTRUMENT_CATEGORIES.map((category) => {
            const items = INSTRUMENTS.filter((i) => i.category === category);
            return (
              <section key={category} className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-300 tracking-wide">
                  {category}{' '}
                  <span className="text-slate-500 font-normal">({items.length})</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {items.map((inst) => {
                    const isActive = layer.instrumentId === inst.id;
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        onClick={() => {
                          onSelectInstrument(layer.id, inst.id);
                          window.setTimeout(() => {
                            onAuditionNote(60, layer.id);
                            void refreshCacheSummary();
                          }, 25);
                        }}
                        className={`p-3 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                          isActive
                            ? 'bg-amber-500/15 border-amber-500/60 text-amber-100'
                            : 'bg-[#0B0E14] border-white/[0.07] text-slate-200 hover:bg-[#1A202E]'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="text-xs font-semibold">{inst.name}</div>
                          <div className="text-[11px] text-slate-400 leading-snug">
                            {inst.description}
                          </div>
                        </div>
                        {isActive && (
                          <SvgCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
