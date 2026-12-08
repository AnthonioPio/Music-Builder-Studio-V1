import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  getInstrumentDefinition,
  normalizeHexColor,
} from '../constants/audioCatalog';
import type {
  Layer,
  LayerVolumePoint,
  ProjectData,
  Section,
  SectionVolumePoint,
} from '../types/music';
import { getProjectViewMemory, setProjectViewMemory } from '../utils/viewMemory';
import {
  SvgCheck,
  SvgChevronDown,
  SvgLock,
  SvgMute,
  SvgPlus,
  SvgUnlock,
  SvgVolume,
  SvgVolumeMixerView,
} from './Icons';
import { type GraphEnvelopePoint, VolumeEnvelopeGraph } from './VolumeEnvelopeGraph';

export type VolumeSubView = 'overview' | 'layerGraph' | 'sectionGraph';

interface VolumeMixerViewProps {
  project: ProjectData;
  activeLayerId: string;
  rulerBeat: number;
  playheadBeat: number;
  isPlaying: boolean;
  onChangeMasterVolume: (vol: number) => void;
  onToggleMasterVolumeLock: () => void;
  onToggleMasterMute: () => void;
  onUpdateLayer: (id: string, patch: Partial<Layer>) => void;
  onUpdateSection: (id: string, patch: Partial<Section>) => void;
  onAddSection: (barFrom?: number, barTo?: number) => void;
}

export const VolumeMixerView: React.FC<VolumeMixerViewProps> = ({
  project,
  activeLayerId,
  rulerBeat,
  playheadBeat,
  isPlaying,
  onChangeMasterVolume,
  onToggleMasterVolumeLock,
  onToggleMasterMute,
  onUpdateLayer,
  onUpdateSection,
  onAddSection,
}) => {
  const savedMemory = useMemo(() => getProjectViewMemory(project.id).volume, [project.id]);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const scrollTopRef = useRef<number>(savedMemory?.scrollTop ?? 0);
  const restoredScrollRef = useRef<boolean>(false);

  const [subView, setSubView] = useState<VolumeSubView>(
    () => savedMemory?.subView ?? 'overview',
  );
  const [selectedLayerId, setSelectedLayerId] = useState<string>(
    () => savedMemory?.selectedLayerId || activeLayerId || project.layers[0]?.id || '',
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    () => savedMemory?.selectedSectionId || project.sections[0]?.id || '',
  );
  const [layerMenuOpen, setLayerMenuOpen] = useState<boolean>(false);
  const [sectionMenuOpen, setSectionMenuOpen] = useState<boolean>(false);

  const layerMenuRef = useRef<HTMLDivElement | null>(null);
  const sectionMenuRef = useRef<HTMLDivElement | null>(null);

  const persistVolumeMemory = useCallback(
    (scrollTopVal: number) => {
      setProjectViewMemory(project.id, 'volume', {
        scrollTop: scrollTopVal,
        subView,
        selectedLayerId,
        selectedSectionId,
      });
    },
    [project.id, selectedLayerId, selectedSectionId, subView],
  );

  useLayoutEffect(() => {
    const el = scrollWrapRef.current;
    if (el && savedMemory && savedMemory.scrollTop > 0) {
      el.scrollTop = savedMemory.scrollTop;
    }
    restoredScrollRef.current = true;
  }, [savedMemory]);

  useEffect(() => {
    persistVolumeMemory(scrollTopRef.current);
  }, [persistVolumeMemory]);

  useEffect(() => {
    return () => {
      persistVolumeMemory(scrollTopRef.current);
    };
  }, [persistVolumeMemory]);

  useEffect(() => {
    setLayerMenuOpen(false);
    setSectionMenuOpen(false);
  }, [subView]);

  useEffect(() => {
    if (!layerMenuOpen && !sectionMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (layerMenuOpen && layerMenuRef.current && !layerMenuRef.current.contains(target)) {
        setLayerMenuOpen(false);
      }
      if (sectionMenuOpen && sectionMenuRef.current && !sectionMenuRef.current.contains(target)) {
        setSectionMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLayerMenuOpen(false);
        setSectionMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [layerMenuOpen, sectionMenuOpen]);

  useEffect(() => {
    if (!project.layers.some((l) => l.id === selectedLayerId)) {
      setSelectedLayerId(project.layers[0]?.id ?? '');
    }
  }, [project.layers, selectedLayerId]);

  useEffect(() => {
    if (!project.sections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(project.sections[0]?.id ?? '');
    }
  }, [project.sections, selectedSectionId]);

  const totalBeats = Math.max(1, project.bars * project.beatsPerBar);
  const activePlayBeat = isPlaying ? playheadBeat : rulerBeat;

  const selectedLayer =
    project.layers.find((l) => l.id === selectedLayerId) ?? project.layers[0] ?? null;
  const selectedSection =
    project.sections.find((s) => s.id === selectedSectionId) ?? project.sections[0] ?? null;

  const layerBackdropNotes = useMemo(() => {
    if (!selectedLayer) return [];
    return project.notes
      .filter((n) => n.layerId === selectedLayer.id)
      .map((n) => ({ startBeat: n.startBeat, duration: n.duration, midi: n.midi }));
  }, [project.notes, selectedLayer]);

  const sectionSpanBeats = selectedSection
    ? Math.max(
        project.beatsPerBar,
        (selectedSection.barTo - selectedSection.barFrom + 1) * project.beatsPerBar,
      )
    : project.beatsPerBar;

  const sectionStartBeat = selectedSection
    ? (selectedSection.barFrom - 1) * project.beatsPerBar
    : 0;

  const sectionBackdropNotes = useMemo(() => {
    if (!selectedSection) return [];
    const endBeat = selectedSection.barTo * project.beatsPerBar;
    return project.notes
      .filter((n) => n.startBeat + n.duration >= sectionStartBeat && n.startBeat <= endBeat)
      .map((n) => ({
        startBeat: n.startBeat - sectionStartBeat,
        duration: n.duration,
        midi: n.midi,
      }));
  }, [project.beatsPerBar, project.notes, selectedSection, sectionStartBeat]);

  const layerGraphPoints: GraphEnvelopePoint[] = useMemo(() => {
    if (!selectedLayer?.volumeEnvelope) return [];
    return selectedLayer.volumeEnvelope.map((p) => ({
      id: p.id,
      x: Math.max(0, Math.min(totalBeats, p.beat)),
      volume: p.volume,
    }));
  }, [selectedLayer, totalBeats]);

  const sectionGraphPoints: GraphEnvelopePoint[] = useMemo(() => {
    if (!selectedSection?.volumeEnvelope) return [];
    return selectedSection.volumeEnvelope.map((p) => ({
      id: p.id,
      x: Math.max(0, Math.min(1, p.progress)) * sectionSpanBeats,
      volume: p.volume,
    }));
  }, [selectedSection, sectionSpanBeats]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0B0E14] overflow-hidden">
      {/* Volume Mixer Sub-View Bar */}
      <div className="shrink-0 bg-[#131722] border-b border-white/[0.08] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SvgVolumeMixerView className="w-4 h-4 text-amber-400 shrink-0" />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-100">
            Volume Mixer
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Volume Mixer Sub Views"
          className="flex items-center gap-1 bg-[#0B0E14] p-1 rounded-lg border border-white/[0.08] overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'overview'}
            onClick={() => setSubView('overview')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              subView === 'overview'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            All Volumes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'layerGraph'}
            onClick={() => setSubView('layerGraph')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              subView === 'layerGraph'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            Layer Volume Graph
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'sectionGraph'}
            onClick={() => setSubView('sectionGraph')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              subView === 'sectionGraph'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            Section Volume Graph
          </button>
        </div>
      </div>

      {/* Scrollable Sub-View Content */}
      <div
        ref={scrollWrapRef}
        onScroll={(e) => {
          if (!restoredScrollRef.current) return;
          const top = e.currentTarget.scrollTop;
          scrollTopRef.current = top;
          persistVolumeMemory(top);
        }}
        className="flex-1 min-h-0 overflow-y-auto studio-scroll p-3 sm:p-5"
      >
        <div className="max-w-6xl mx-auto space-y-5">
          {subView === 'overview' && (
            <>
              {/* Master Volume Card */}
              <section className="bg-[#131722] rounded-2xl border border-white/[0.08] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-slate-100">Master Volume</h3>
                      {project.masterVolumeLocked && (
                        <SvgLock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-400">
                      Controls overall output level across all layers, sections, and WAV export.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-mono-tabular font-bold text-amber-300">
                      {project.masterMuted ? 'Muted' : `${Math.round(project.masterVolume * 100)}%`}
                    </span>
                    <button
                      type="button"
                      onClick={onToggleMasterMute}
                      aria-pressed={Boolean(project.masterMuted)}
                      title={project.masterMuted ? 'Unmute master output' : 'Mute master output'}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                        project.masterMuted
                          ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                          : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      {project.masterMuted ? (
                        <SvgMute className="w-3.5 h-3.5" />
                      ) : (
                        <SvgVolume className="w-3.5 h-3.5" />
                      )}
                      <span>{project.masterMuted ? 'Muted' : 'Mute'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleMasterVolumeLock}
                      aria-pressed={Boolean(project.masterVolumeLocked)}
                      title={
                        project.masterVolumeLocked
                          ? 'Unlock master volume'
                          : 'Lock master volume (mute remains active)'
                      }
                      aria-label={
                        project.masterVolumeLocked
                          ? 'Unlock master volume'
                          : 'Lock master volume'
                      }
                      className={`h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                        project.masterVolumeLocked
                          ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                          : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      {project.masterVolumeLocked ? (
                        <SvgLock className="w-3.5 h-3.5" />
                      ) : (
                        <SvgUnlock className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(project.masterVolumeLocked)}
                      onClick={() => onChangeMasterVolume(0.85)}
                      className="h-8 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs text-slate-300 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                    >
                      Reset 85%
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    disabled={Boolean(project.masterVolumeLocked)}
                    min={0}
                    max={1.2}
                    step={0.01}
                    value={project.masterVolume}
                    onChange={(e) => onChangeMasterVolume(parseFloat(e.target.value))}
                    aria-label="Master Volume"
                    className="studio-slider flex-1 disabled:opacity-45"
                  />
                  <input
                    type="number"
                    disabled={Boolean(project.masterVolumeLocked)}
                    min={0}
                    max={120}
                    step={1}
                    value={Math.round(project.masterVolume * 100)}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (!Number.isNaN(v)) {
                        onChangeMasterVolume(Math.max(0, Math.min(120, v)) / 100);
                      }
                    }}
                    aria-label="Master Volume Percentage"
                    className="w-16 h-9 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-right text-amber-300 disabled:opacity-45"
                  />
                </div>
              </section>

              {/* Layers Volume + Quick Graph Access */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Layer Volumes ({project.layers.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSubView('layerGraph')}
                    className="text-xs font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    Open Layer Volume Graph →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {project.layers.map((layer) => {
                    const isVolLocked = Boolean(layer.locked || layer.volumeLocked);
                    const isMuted = Boolean(layer.muted);
                    const instName = getInstrumentDefinition(layer.instrumentId).name;
                    const envCount = layer.volumeEnvelope?.length ?? 0;

                    return (
                      <div
                        key={layer.id}
                        className="bg-[#131722] rounded-xl border border-white/[0.08] p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: layer.color }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-slate-100 truncate">
                                  {layer.name}
                                </span>
                                {isVolLocked && (
                                  <SvgLock className="w-3 h-3 text-amber-400 shrink-0" />
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {instName}
                                {envCount > 0 ? ` · ${envCount} graph pts` : ' · Flat curve'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onUpdateLayer(layer.id, { muted: !isMuted })}
                              className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                                isMuted
                                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                                  : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                              }`}
                            >
                              {isMuted ? (
                                <SvgMute className="w-3.5 h-3.5" />
                              ) : (
                                <SvgVolume className="w-3.5 h-3.5" />
                              )}
                              <span>{isMuted ? 'Muted' : 'Mute'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(layer.locked)}
                              onClick={() =>
                                onUpdateLayer(layer.id, { volumeLocked: !layer.volumeLocked })
                              }
                              aria-pressed={isVolLocked}
                              title={
                                layer.locked
                                  ? 'Layer is locked in Layers & Sections'
                                  : layer.volumeLocked
                                    ? `Unlock ${layer.name} volume`
                                    : `Lock ${layer.name} volume (mute remains active)`
                              }
                              aria-label={
                                isVolLocked
                                  ? `Unlock ${layer.name} volume`
                                  : `Lock ${layer.name} volume`
                              }
                              className={`h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-45 ${
                                isVolLocked
                                  ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                                  : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                              }`}
                            >
                              {isVolLocked ? (
                                <SvgLock className="w-3.5 h-3.5" />
                              ) : (
                                <SvgUnlock className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLayerId(layer.id);
                                setSubView('layerGraph');
                              }}
                              className="h-8 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-amber-300 cursor-pointer"
                            >
                              Graph
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <input
                            type="range"
                            disabled={isVolLocked}
                            min={0}
                            max={1.2}
                            step={0.01}
                            value={layer.volume}
                            onChange={(e) =>
                              onUpdateLayer(layer.id, { volume: parseFloat(e.target.value) })
                            }
                            aria-label={`${layer.name} volume`}
                            className="studio-slider flex-1 disabled:opacity-45"
                          />
                          <input
                            type="number"
                            disabled={isVolLocked}
                            min={0}
                            max={120}
                            step={1}
                            value={Math.round(layer.volume * 100)}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              if (!Number.isNaN(v)) {
                                onUpdateLayer(layer.id, {
                                  volume: Math.max(0, Math.min(120, v)) / 100,
                                });
                              }
                            }}
                            aria-label={`${layer.name} volume percent`}
                            className="w-16 h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-right text-slate-100 disabled:opacity-45"
                          />
                          <span className="text-[11px] text-slate-400">%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Sections Volume + Quick Graph Access */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Section Volumes ({project.sections.length})
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onAddSection()}
                      className="h-8 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      <SvgPlus className="w-3.5 h-3.5 text-amber-400" />
                      <span>Add Section</span>
                    </button>
                    {project.sections.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSubView('sectionGraph')}
                        className="text-xs font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
                      >
                        Open Section Graph →
                      </button>
                    )}
                  </div>
                </div>

                {project.sections.length === 0 ? (
                  <div className="bg-[#131722] rounded-xl border border-white/[0.08] p-4 text-xs text-slate-400">
                    No sections defined yet. Create a section to balance section volumes or shape volume curves across parts of a section.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {project.sections.map((sec) => {
                      const isVolLocked = Boolean(sec.locked || sec.volumeLocked);
                      const isEnabled = sec.enabled !== false;
                      const isSkipped = Boolean(sec.skip);
                      const secVol = typeof sec.volume === 'number' ? sec.volume : 1;
                      const envCount = sec.volumeEnvelope?.length ?? 0;
                      const color = normalizeHexColor(sec.color, '#38BDF8');

                      return (
                        <div
                          key={sec.id}
                          className="bg-[#131722] rounded-xl border border-white/[0.08] p-3.5 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-3 h-3 rounded-sm shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-semibold text-slate-100 truncate">
                                    {sec.name}
                                  </span>
                                  {isVolLocked && (
                                    <SvgLock className="w-3 h-3 text-amber-400 shrink-0" />
                                  )}
                                  {isSkipped && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                                      Skipped
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  Bars {sec.barFrom}–{sec.barTo}
                                  {envCount > 0 ? ` · ${envCount} graph pts` : ' · Flat curve'}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onUpdateSection(sec.id, { enabled: !isEnabled })}
                                className={`h-8 px-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
                                  isEnabled
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                    : 'bg-[#0B0E14] border-white/[0.08] text-slate-400'
                                }`}
                              >
                                {isEnabled ? 'Audio On' : 'Muted'}
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(sec.locked)}
                                onClick={() =>
                                  onUpdateSection(sec.id, { volumeLocked: !sec.volumeLocked })
                                }
                                aria-pressed={isVolLocked}
                                title={
                                  sec.locked
                                    ? 'Section is locked in Layers & Sections'
                                    : sec.volumeLocked
                                      ? `Unlock ${sec.name} volume`
                                      : `Lock ${sec.name} volume (mute remains active)`
                                }
                                aria-label={
                                  isVolLocked
                                    ? `Unlock ${sec.name} volume`
                                    : `Lock ${sec.name} volume`
                                }
                                className={`h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-45 ${
                                  isVolLocked
                                    ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                                    : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                                }`}
                              >
                                {isVolLocked ? (
                                  <SvgLock className="w-3.5 h-3.5" />
                                ) : (
                                  <SvgUnlock className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSectionId(sec.id);
                                  setSubView('sectionGraph');
                                }}
                                className="h-8 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-sky-300 cursor-pointer"
                              >
                                Graph
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <input
                              type="range"
                              disabled={isVolLocked}
                              min={0}
                              max={1.5}
                              step={0.01}
                              value={secVol}
                              onChange={(e) =>
                                onUpdateSection(sec.id, { volume: parseFloat(e.target.value) })
                              }
                              aria-label={`${sec.name} volume`}
                              className="studio-slider flex-1 disabled:opacity-45"
                            />
                            <input
                              type="number"
                              disabled={isVolLocked}
                              min={0}
                              max={150}
                              step={1}
                              value={Math.round(secVol * 100)}
                              onChange={(e) => {
                                const v = parseInt(e.target.value, 10);
                                if (!Number.isNaN(v)) {
                                  onUpdateSection(sec.id, {
                                    volume: Math.max(0, Math.min(150, v)) / 100,
                                  });
                                }
                              }}
                              aria-label={`${sec.name} volume percent`}
                              className="w-16 h-8 px-2 rounded-lg bg-[#0B0E14] border border-white/[0.08] text-xs font-mono-tabular text-right text-slate-100 disabled:opacity-45"
                            />
                            <span className="text-[11px] text-slate-400">%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {subView === 'layerGraph' && (
            <div className="space-y-4">
              {/* Layer Selector Strip */}
              <div className="bg-[#131722] rounded-2xl border border-white/[0.08] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Select Layer to Shape Volume
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Graph multiplies with the layer&apos;s base fader level across bars.
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div ref={layerMenuRef} className="relative w-full sm:w-auto sm:min-w-[290px]">
                    <button
                      type="button"
                      aria-expanded={layerMenuOpen}
                      aria-haspopup="listbox"
                      onClick={() => setLayerMenuOpen((o) => !o)}
                      className={`w-full h-10 px-3 rounded-xl border text-xs flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        layerMenuOpen
                          ? 'bg-amber-500/15 border-amber-400/55 text-amber-200'
                          : 'bg-[#0B0E14] border-white/[0.1] text-slate-200 hover:border-white/25'
                      }`}
                    >
                      {selectedLayer ? (
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: selectedLayer.color }}
                          />
                          <span className="font-semibold truncate">{selectedLayer.name}</span>
                          <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                            {selectedLayer.muted
                              ? 'Muted'
                              : `${Math.round(selectedLayer.volume * 100)}%`}
                          </span>
                          {selectedLayer.locked && (
                            <SvgLock className="w-3 h-3 text-amber-400 shrink-0" />
                          )}
                          {(selectedLayer.volumeEnvelope?.length ?? 0) > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 shrink-0">
                              {selectedLayer.volumeEnvelope?.length} pts
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-400">Select a layer</span>
                      )}
                      <SvgChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          layerMenuOpen ? 'rotate-180 text-amber-300' : ''
                        }`}
                      />
                    </button>

                    {layerMenuOpen && (
                      <div
                        role="listbox"
                        aria-label="Select Layer for Volume Graph"
                        className="absolute left-0 top-full mt-1.5 w-full sm:w-[320px] rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-40 space-y-1"
                      >
                        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Layers ({project.layers.length})
                        </div>
                        <div className="max-h-[min(260px,48dvh)] overflow-y-auto studio-scroll space-y-0.5">
                          {project.layers.map((layer) => {
                            const isSelected = selectedLayer?.id === layer.id;
                            const ptsCount = layer.volumeEnvelope?.length ?? 0;
                            return (
                              <button
                                key={layer.id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => {
                                  setSelectedLayerId(layer.id);
                                  setLayerMenuOpen(false);
                                }}
                                className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-amber-500/20 text-amber-200 font-semibold'
                                    : 'text-slate-200 hover:bg-white/[0.06]'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: layer.color }}
                                  />
                                  <span className="truncate">{layer.name}</span>
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0 text-[11px] font-mono-tabular">
                                  {ptsCount > 0 && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                                      {ptsCount} pts
                                    </span>
                                  )}
                                  {layer.locked && (
                                    <SvgLock className="w-3 h-3 text-amber-400" />
                                  )}
                                  <span className={layer.muted ? 'text-rose-300' : 'text-slate-400'}>
                                    {layer.muted ? 'Muted' : `${Math.round(layer.volume * 100)}%`}
                                  </span>
                                  {isSelected && <SvgCheck className="w-3.5 h-3.5 text-amber-300" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {selectedLayer && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                      <span className="text-xs text-slate-300 whitespace-nowrap">
                        Base Volume
                      </span>
                      <input
                        type="range"
                        disabled={Boolean(selectedLayer.locked || selectedLayer.volumeLocked)}
                        min={0}
                        max={1.2}
                        step={0.01}
                        value={selectedLayer.volume}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, {
                            volume: parseFloat(e.target.value),
                          })
                        }
                        className="studio-slider flex-1 disabled:opacity-45"
                      />
                      <span className="w-11 text-right text-xs font-mono-tabular text-amber-300">
                        {Math.round(selectedLayer.volume * 100)}%
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(selectedLayer.locked)}
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, {
                          volumeLocked: !selectedLayer.volumeLocked,
                        })
                      }
                      aria-pressed={Boolean(selectedLayer.locked || selectedLayer.volumeLocked)}
                      title={
                        selectedLayer.locked
                          ? 'Layer is locked in Layers & Sections'
                          : selectedLayer.volumeLocked
                            ? 'Unlock layer volume'
                            : 'Lock layer volume (mute remains active)'
                      }
                      className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                        selectedLayer.locked || selectedLayer.volumeLocked
                          ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                          : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      {selectedLayer.locked || selectedLayer.volumeLocked ? (
                        <SvgLock className="w-3.5 h-3.5" />
                      ) : (
                        <SvgUnlock className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {selectedLayer.locked || selectedLayer.volumeLocked
                          ? 'Vol Locked'
                          : 'Lock Vol'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, { muted: !selectedLayer.muted })
                      }
                      className={`h-8 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                        selectedLayer.muted
                          ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                          : 'bg-[#0B0E14] border-white/[0.08] text-slate-200'
                      }`}
                    >
                      {selectedLayer.muted ? (
                        <SvgMute className="w-3.5 h-3.5" />
                      ) : (
                        <SvgVolume className="w-3.5 h-3.5" />
                      )}
                      <span>{selectedLayer.muted ? 'Muted' : 'Active'}</span>
                    </button>
                  </div>
                )}
              </div>

              {selectedLayer && (
                <VolumeEnvelopeGraph
                  title={`${selectedLayer.name} — Part Volume Curve`}
                  subtitle={`${getInstrumentDefinition(selectedLayer.instrumentId).name} · Bars 1–${Math.ceil(project.bars)}${selectedLayer.locked || selectedLayer.volumeLocked ? ' · Volume Locked' : ''}`}
                  accentColor={selectedLayer.color}
                  xMin={0}
                  xMax={totalBeats}
                  beatsPerBar={project.beatsPerBar}
                  barOffset={0}
                  baseVolume={selectedLayer.volume}
                  disabled={Boolean(selectedLayer.locked || selectedLayer.volumeLocked)}
                  points={layerGraphPoints}
                  backdropNotes={layerBackdropNotes}
                  playheadX={activePlayBeat}
                  isPlaying={isPlaying}
                  onChangePoints={(next) => {
                    const nextEnv: LayerVolumePoint[] = next.map((p) => ({
                      id: p.id,
                      beat: p.x,
                      volume: p.volume,
                    }));
                    onUpdateLayer(selectedLayer.id, { volumeEnvelope: nextEnv });
                  }}
                />
              )}
            </div>
          )}

          {subView === 'sectionGraph' && (
            <div className="space-y-4">
              {/* Section Selector Strip */}
              <div className="bg-[#131722] rounded-2xl border border-white/[0.08] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Select Section to Shape Volume
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddSection()}
                    className="h-8 px-2.5 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <SvgPlus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Add Section</span>
                  </button>
                </div>

                {project.sections.length === 0 ? (
                  <div className="bg-[#0B0E14] rounded-xl p-4 border border-white/[0.07] text-xs text-slate-400">
                    No sections exist yet. Click &ldquo;Add Section&rdquo; above to create one and shape its volume graph across its bars.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div ref={sectionMenuRef} className="relative w-full sm:w-auto sm:min-w-[290px]">
                        <button
                          type="button"
                          aria-expanded={sectionMenuOpen}
                          aria-haspopup="listbox"
                          onClick={() => setSectionMenuOpen((o) => !o)}
                          className={`w-full h-10 px-3 rounded-xl border text-xs flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            sectionMenuOpen
                              ? 'bg-sky-500/15 border-sky-400/55 text-sky-200'
                              : 'bg-[#0B0E14] border-white/[0.1] text-slate-200 hover:border-white/25'
                          }`}
                        >
                          {selectedSection ? (
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{
                                  backgroundColor: normalizeHexColor(
                                    selectedSection.color,
                                    '#38BDF8',
                                  ),
                                }}
                              />
                              <span className="font-semibold truncate">
                                {selectedSection.name}
                              </span>
                              <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                                B{selectedSection.barFrom}–{selectedSection.barTo}
                              </span>
                              {selectedSection.locked && (
                                <SvgLock className="w-3 h-3 text-amber-400 shrink-0" />
                              )}
                              {(selectedSection.volumeEnvelope?.length ?? 0) > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 shrink-0">
                                  {selectedSection.volumeEnvelope?.length} pts
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-slate-400">Select a section</span>
                          )}
                          <SvgChevronDown
                            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                              sectionMenuOpen ? 'rotate-180 text-sky-300' : ''
                            }`}
                          />
                        </button>

                        {sectionMenuOpen && (
                          <div
                            role="listbox"
                            aria-label="Select Section for Volume Graph"
                            className="absolute left-0 top-full mt-1.5 w-full sm:w-[320px] rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-40 space-y-1"
                          >
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Sections ({project.sections.length})
                            </div>
                            <div className="max-h-[min(260px,48dvh)] overflow-y-auto studio-scroll space-y-0.5">
                              {project.sections.map((sec) => {
                                const isSelected = selectedSection?.id === sec.id;
                                const ptsCount = sec.volumeEnvelope?.length ?? 0;
                                const secColor = normalizeHexColor(sec.color, '#38BDF8');
                                const secVol =
                                  typeof sec.volume === 'number' ? sec.volume : 1;
                                const isMuted = sec.enabled === false;
                                return (
                                  <button
                                    key={sec.id}
                                    type="button"
                                    role="option"
                                    aria-selected={isSelected}
                                    onClick={() => {
                                      setSelectedSectionId(sec.id);
                                      setSectionMenuOpen(false);
                                    }}
                                    className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'bg-sky-500/20 text-sky-200 font-semibold'
                                        : 'text-slate-200 hover:bg-white/[0.06]'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <span
                                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                                        style={{ backgroundColor: secColor }}
                                      />
                                      <span className="truncate">{sec.name}</span>
                                      <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                                        B{sec.barFrom}–{sec.barTo}
                                      </span>
                                    </span>
                                    <span className="flex items-center gap-1.5 shrink-0 text-[11px] font-mono-tabular">
                                      {ptsCount > 0 && (
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">
                                          {ptsCount} pts
                                        </span>
                                      )}
                                      {sec.locked && (
                                        <SvgLock className="w-3 h-3 text-amber-400" />
                                      )}
                                      <span className={isMuted ? 'text-rose-300' : 'text-slate-400'}>
                                        {isMuted ? 'Muted' : `${Math.round(secVol * 100)}%`}
                                      </span>
                                      {isSelected && <SvgCheck className="w-3.5 h-3.5 text-sky-300" />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {selectedSection && (
                      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/[0.06]">
                        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                          <span className="text-xs text-slate-300 whitespace-nowrap">
                            Section Volume
                          </span>
                          <input
                            type="range"
                            disabled={Boolean(
                              selectedSection.locked || selectedSection.volumeLocked,
                            )}
                            min={0}
                            max={1.5}
                            step={0.01}
                            value={
                              typeof selectedSection.volume === 'number'
                                ? selectedSection.volume
                                : 1
                            }
                            onChange={(e) =>
                              onUpdateSection(selectedSection.id, {
                                volume: parseFloat(e.target.value),
                              })
                            }
                            className="studio-slider flex-1 disabled:opacity-45"
                          />
                          <span className="w-11 text-right text-xs font-mono-tabular text-sky-300">
                            {Math.round(
                              (typeof selectedSection.volume === 'number'
                                ? selectedSection.volume
                                : 1) * 100,
                            )}
                            %
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={Boolean(selectedSection.locked)}
                          onClick={() =>
                            onUpdateSection(selectedSection.id, {
                              volumeLocked: !selectedSection.volumeLocked,
                            })
                          }
                          aria-pressed={Boolean(
                            selectedSection.locked || selectedSection.volumeLocked,
                          )}
                          title={
                            selectedSection.locked
                              ? 'Section is locked in Layers & Sections'
                              : selectedSection.volumeLocked
                                ? 'Unlock section volume'
                                : 'Lock section volume (mute remains active)'
                          }
                          className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                            selectedSection.locked || selectedSection.volumeLocked
                              ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                              : 'bg-[#0B0E14] border-white/[0.08] text-slate-300 hover:text-white'
                          }`}
                        >
                          {selectedSection.locked || selectedSection.volumeLocked ? (
                            <SvgLock className="w-3.5 h-3.5" />
                          ) : (
                            <SvgUnlock className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {selectedSection.locked || selectedSection.volumeLocked
                              ? 'Vol Locked'
                              : 'Lock Vol'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSection(selectedSection.id, {
                              enabled: selectedSection.enabled === false,
                            })
                          }
                          className={`h-8 px-3 rounded-lg border text-xs font-medium cursor-pointer ${
                            selectedSection.enabled !== false
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-[#0B0E14] border-white/[0.08] text-slate-400'
                          }`}
                        >
                          {selectedSection.enabled !== false ? 'Audio On' : 'Muted'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {selectedSection && (
                <VolumeEnvelopeGraph
                  title={`${selectedSection.name} — Section Volume Curve`}
                  subtitle={`Bars ${selectedSection.barFrom}–${selectedSection.barTo} (${sectionSpanBeats} beats)${selectedSection.locked || selectedSection.volumeLocked ? ' · Volume Locked' : ''}`}
                  accentColor={normalizeHexColor(selectedSection.color, '#38BDF8')}
                  xMin={0}
                  xMax={sectionSpanBeats}
                  beatsPerBar={project.beatsPerBar}
                  barOffset={selectedSection.barFrom - 1}
                  baseVolume={
                    typeof selectedSection.volume === 'number'
                      ? selectedSection.volume
                      : 1
                  }
                  disabled={Boolean(selectedSection.locked || selectedSection.volumeLocked)}
                  points={sectionGraphPoints}
                  backdropNotes={sectionBackdropNotes}
                  playheadX={
                    activePlayBeat >= sectionStartBeat &&
                    activePlayBeat <= sectionStartBeat + sectionSpanBeats
                      ? activePlayBeat - sectionStartBeat
                      : null
                  }
                  isPlaying={isPlaying}
                  onChangePoints={(next) => {
                    const nextEnv: SectionVolumePoint[] = next.map((p) => ({
                      id: p.id,
                      progress: Math.max(0, Math.min(1, p.x / sectionSpanBeats)),
                      volume: p.volume,
                    }));
                    onUpdateSection(selectedSection.id, { volumeEnvelope: nextEnv });
                  }}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
