import React from 'react';
import { INSTRUMENT_CATEGORIES, INSTRUMENTS } from '../constants/audioCatalog';
import type { InstrumentId, Layer } from '../types/music';
import { SvgCheck, SvgClose, SvgInstrument, SvgPlay } from './Icons';

interface InstrumentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  layers: Layer[];
  targetLayerId: string;
  onSelectTargetLayer: (id: string) => void;
  onSelectInstrument: (layerId: string, instrumentId: InstrumentId) => void;
  onAuditionNote: (midi: number, layerId: string) => void;
}

export const InstrumentsModal: React.FC<InstrumentsModalProps> = ({
  isOpen,
  onClose,
  layers,
  targetLayerId,
  onSelectTargetLayer,
  onSelectInstrument,
  onAuditionNote,
}) => {
  if (!isOpen) return null;

  const layer = layers.find((l) => l.id === targetLayerId) ?? layers[0];
  if (!layer) return null;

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

        {/* Categorized Instrument Grid */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-5 space-y-6">
          {INSTRUMENT_CATEGORIES.map((category) => {
            const items = INSTRUMENTS.filter((i) => i.category === category);
            return (
              <section key={category} className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-300 tracking-wide">
                  {category}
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
                          window.setTimeout(() => onAuditionNote(60, layer.id), 25);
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
