import * as Tone from 'tone';
import {
  type BeatSegment,
  findSegmentForSongBeat,
  getPlayableBeatSegments,
  getTotalPlayableBeats,
  playableOffsetToSongBeat,
  songBeatToPlayableOffset,
} from '../constants/audioCatalog';
import type {
  CustomToneEffect,
  InstrumentId,
  Layer,
  ProjectData,
} from '../types/music';
import {
  type PlayableTimeMap,
  buildPlayableTimeMap,
  playableOffsetToTimeSec,
  timeSecToPlayableOffset,
} from '../utils/speedAutomation';
import { wouldCreateCycle } from '../utils/toneGraph';
import {
  computeCombinedVolumeCheckpoints,
  evaluateSectionEnvelopeAtBeat,
} from '../utils/volumeAutomation';
import { buildEffectChain } from './effects';
import type { EffectChainResult } from './effects/types';
import { scheduleInstrumentNote } from './instruments';
import { sampleEngine } from './samples/sampleEngine';
import { encodeMp3FromAudioBuffer } from './mp3Encoder';
import { encodeWavFromAudioBuffer } from './wavEncoder';

export type { EffectChainResult };
export { buildEffectChain, scheduleInstrumentNote };

export function buildCustomEffectChain(
  ctx: BaseAudioContext,
  customFx: CustomToneEffect | undefined,
  enabled: boolean,
  allCustomEffects: CustomToneEffect[],
  startOscillators: boolean,
  oscStartTime = 0,
  oscStopTime?: number,
  depth = 0,
): EffectChainResult {
  const input = ctx.createGain();
  const output = ctx.createGain();

  if (!enabled || !customFx || customFx.nodes.length === 0 || depth > 3) {
    input.connect(output);
    return { input, output, cleanup: () => {} };
  }

  const cleanups: Array<() => void> = [];
  const nodeMap = new Map<string, { input: AudioNode; output: AudioNode }>();

  for (const node of customFx.nodes) {
    if (node.type === 'effect') {
      if (!node.enabled) {
        const pass = ctx.createGain();
        nodeMap.set(node.id, { input: pass, output: pass });
      } else {
        const eff = buildEffectChain(
          ctx,
          node.effectId ?? 'none',
          true,
          node.effectParams,
        );
        nodeMap.set(node.id, { input: eff.input, output: eff.output });
        cleanups.push(eff.cleanup);
      }
    } else if (node.type === 'customEffect') {
      const nested = allCustomEffects.find((c) => c.id === node.customEffectId);
      const eff = buildCustomEffectChain(
        ctx,
        nested,
        node.enabled,
        allCustomEffects,
        startOscillators,
        oscStartTime,
        oscStopTime,
        depth + 1,
      );
      nodeMap.set(node.id, { input: eff.input, output: eff.output });
      cleanups.push(eff.cleanup);
    } else if (node.type === 'gain') {
      const g = ctx.createGain();
      g.gain.value = node.enabled ? (node.gain ?? 1) : 0;
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, node.pan ?? 0));
      g.connect(pan);
      nodeMap.set(node.id, { input: g, output: pan });
    } else if (node.type === 'oscillator') {
      const g = ctx.createGain();
      g.gain.value = node.enabled ? (node.gain ?? 0.12) : 0;
      if (startOscillators && node.enabled) {
        const osc = ctx.createOscillator();
        osc.type = node.waveform ?? 'sine';
        osc.frequency.value = Math.max(20, Math.min(12000, node.frequency ?? 220));
        osc.connect(g);
        osc.start(oscStartTime);
        if (oscStopTime !== undefined) {
          osc.stop(oscStopTime);
        }
        cleanups.push(() => {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // ignore
          }
        });
      }
      nodeMap.set(node.id, { input: g, output: g });
    }
  }

  const appliedEdges: Array<{ fromNodeId: string; toNodeId: string }> = [];
  for (const edge of customFx.edges) {
    const src = nodeMap.get(edge.fromNodeId);
    const dst = nodeMap.get(edge.toNodeId);
    if (!src || !dst) continue;
    if (
      wouldCreateCycle(
        appliedEdges.map((e, i) => ({ ...e, id: String(i) })),
        edge.fromNodeId,
        edge.toNodeId,
      )
    ) {
      continue;
    }
    src.output.connect(dst.input);
    appliedEdges.push({ fromNodeId: edge.fromNodeId, toNodeId: edge.toNodeId });
  }

  let hasInputRoute = false;
  for (const inId of customFx.inputNodeIds) {
    const dst = nodeMap.get(inId);
    if (dst) {
      input.connect(dst.input);
      hasInputRoute = true;
    }
  }
  if (!hasInputRoute) {
    input.connect(output);
  }

  let hasOutputRoute = false;
  for (const outId of customFx.outputNodeIds) {
    const src = nodeMap.get(outId);
    if (src) {
      src.output.connect(output);
      hasOutputRoute = true;
    }
  }
  if (!hasOutputRoute) {
    input.connect(output);
  }

  return {
    input,
    output,
    cleanup: () => {
      for (const fn of cleanups) fn();
      for (const pair of nodeMap.values()) {
        try {
          pair.output.disconnect();
        } catch {
          // ignore
        }
      }
    },
  };
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private isPlaying = false;
  private isPausedForExport = false;
  private schedulerTimer: number | null = null;
  private rafId: number | null = null;

  private projectSnapshot: ProjectData | null = null;
  private loopEnabled = false;
  private currentBeat = 0;
  private lastAnchorTime = 0;
  private lastAnchorPlayableBeat = 0;
  private lastAnchorPlayableTimeSec = 0;
  private scheduledUntilPlayableBeat = 0;
  private activeSegments: BeatSegment[] = [];
  private activeTimeMap: PlayableTimeMap = {
    intervals: [],
    totalPlayableBeats: 0,
    totalDurationSec: 0,
  };
  private totalPlayableBeats = 0;
  private scheduledNoteIds = new Set<string>();

  private activeSessionMaster: GainNode | null = null;
  private activeLayerNodes = new Map<
    string,
    { gain: GainNode; panner: StereoPannerNode; effect: EffectChainResult }
  >();
  private activeGraphLayerControls = new Map<
    string,
    Array<{ gain: GainNode; panner: StereoPannerNode; nodeEnabled: boolean }>
  >();
  private masterAnalysers: { left: AnalyserNode; right: AnalyserNode } | null = null;
  private layerAnalysers = new Map<string, AnalyserNode>();
  private meterScratchBuffer: Float32Array<ArrayBuffer> | null = null;
  private activeGraphCleanups: Array<() => void> = [];
  private activeLayerInputs = new Map<string, AudioNode>();
  private lastLiveRoutingSignature = '';
  private playSessionToken = 0;
  private onBeatUpdate: ((beat: number) => void) | null = null;
  private onPlaybackStop: ((resetBeat: number) => void) | null = null;

  public async preloadProjectSamples(project: ProjectData): Promise<void> {
    await sampleEngine.ensureProjectSamplesLoaded(project, this.ctx, { activeOnly: false });
  }

  private getRoutingSignature(project: ProjectData): string {
    return JSON.stringify({
      toneGraph: project.toneGraph ?? null,
      layers: project.layers.map((l) => ({
        id: l.id,
        effectId: l.effectId,
        effectEnabled: l.effectEnabled,
        customEffectId: l.customEffectId ?? null,
        effectParams: l.effectParams,
      })),
      customEffects: project.customEffects ?? [],
    });
  }

  private async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    try {
      await Tone.start();
    } catch {
      // Tone context unlock best-effort
    }
    return this.ctx;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private computePlayableRange(project: ProjectData): {
    rangeStart: number;
    rangeEnd: number;
    segments: BeatSegment[];
    totalPlayable: number;
  } {
    const totalBeats = project.bars * project.beatsPerBar;
    const rangeStart = project.isolation.enabled
      ? Math.min(project.isolation.pointABeat, project.isolation.pointBBeat)
      : 0;
    const rangeEnd = project.isolation.enabled
      ? Math.max(project.isolation.pointABeat, project.isolation.pointBBeat)
      : totalBeats;
    const segments = getPlayableBeatSegments(
      rangeStart,
      rangeEnd,
      project.sections,
      project.beatsPerBar,
    );
    const totalPlayable = getTotalPlayableBeats(segments);
    return { rangeStart, rangeEnd, segments, totalPlayable };
  }

  public updateLiveProject(project: ProjectData, loop: boolean): void {
    if (this.isPlaying && this.ctx && this.projectSnapshot) {
      const now = this.ctx.currentTime;
      const prevProj = this.projectSnapshot;
      const elapsed = Math.max(0, now - this.lastAnchorTime);
      const currTimeSec = this.lastAnchorPlayableTimeSec + elapsed;
      const currOffset = timeSecToPlayableOffset(currTimeSec, this.activeTimeMap);
      const currSongBeat = playableOffsetToSongBeat(currOffset, this.activeSegments);

      const { segments: nextSegments, totalPlayable } = this.computePlayableRange(project);
      const segmentsChanged =
        nextSegments.length !== this.activeSegments.length ||
        nextSegments.some(
          (seg, i) =>
            seg.startBeat !== this.activeSegments[i]?.startBeat ||
            seg.endBeat !== this.activeSegments[i]?.endBeat,
        );
      const speedChanged =
        prevProj.bpm !== project.bpm || prevProj.speedEnvelope !== project.speedEnvelope;

      if (speedChanged || segmentsChanged) {
        const nextTimeMap = buildPlayableTimeMap(
          nextSegments,
          project.bpm,
          project.speedEnvelope,
        );
        this.activeSegments = nextSegments;
        this.activeTimeMap = nextTimeMap;
        this.totalPlayableBeats = totalPlayable;
        if (totalPlayable <= 0.0001) {
          this.stopPlayback();
          this.onPlaybackStop?.(currSongBeat);
          this.projectSnapshot = project;
          this.loopEnabled = loop;
          return;
        }
        let nextOffset = songBeatToPlayableOffset(currSongBeat, nextSegments);
        if (nextOffset >= totalPlayable - 0.0001) {
          nextOffset = loop ? 0 : totalPlayable;
        }
        this.lastAnchorPlayableBeat = nextOffset;
        this.lastAnchorPlayableTimeSec = playableOffsetToTimeSec(nextOffset, nextTimeMap);
        this.lastAnchorTime = now;
        this.scheduledUntilPlayableBeat = nextOffset;
        if (segmentsChanged) {
          this.scheduledNoteIds.clear();
        }
      }
    }

    this.projectSnapshot = project;
    this.loopEnabled = loop;

    if (this.isPlaying && this.ctx) {
      const nextSig = this.getRoutingSignature(project);
      if (nextSig !== this.lastLiveRoutingSignature) {
        this.rebuildSessionGraph(this.ctx, project);
        return;
      }
    }

    if (this.activeSessionMaster && this.ctx) {
      const effectiveMaster = project.masterMuted ? 0 : project.masterVolume;
      this.activeSessionMaster.gain.setTargetAtTime(effectiveMaster, this.ctx.currentTime, 0.015);
    }
    for (const layer of project.layers) {
      const targetGain = layer.muted ? 0 : layer.volume;
      const targetPan = Math.max(-1, Math.min(1, layer.pan ?? 0));
      const directNode = this.activeLayerNodes.get(layer.id);
      if (directNode && this.ctx) {
        directNode.gain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.015);
        directNode.panner.pan.setTargetAtTime(targetPan, this.ctx.currentTime, 0.015);
      }
      const graphCtrls = this.activeGraphLayerControls.get(layer.id);
      if (graphCtrls && this.ctx) {
        for (const ctrl of graphCtrls) {
          ctrl.gain.gain.setTargetAtTime(
            ctrl.nodeEnabled ? targetGain : 0,
            this.ctx.currentTime,
            0.015,
          );
          ctrl.panner.pan.setTargetAtTime(targetPan, this.ctx.currentTime, 0.015);
        }
      }
    }
  }

  public async auditionNote(
    midi: number,
    layer: Layer,
    masterVolume: number,
    durationSec = 0.45,
    projectOverride?: ProjectData,
  ): Promise<void> {
    if (this.isPausedForExport) return;
    const ctx = await this.ensureContext();
    await Promise.race([
      sampleEngine.ensureInstrumentLoaded(layer.instrumentId, ctx, [midi]),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
    ]);
    const now = ctx.currentTime + 0.005;

    const master = ctx.createGain();
    master.gain.value = masterVolume;
    master.connect(ctx.destination);

    const graphProj = projectOverride ?? this.projectSnapshot;
    const pitchHz = graphProj?.pitchFrequency ?? 440;
    if (graphProj?.toneGraph && graphProj.toneGraph.nodes.length > 0) {
      const built = this.buildGraphOnContext(
        ctx,
        graphProj,
        master,
        true,
        now,
        now + durationSec + 0.4,
      );
      const targetInput = built.layerInputs.get(layer.id);
      if (targetInput) {
        scheduleInstrumentNote(
          ctx,
          targetInput,
          layer.instrumentId,
          midi,
          now,
          durationSec,
          0.85,
          pitchHz,
        );
        window.setTimeout(() => {
          built.cleanup();
          master.disconnect();
        }, (durationSec + 2.2) * 1000);
        return;
      }
      built.cleanup();
    }

    const layerGain = ctx.createGain();
    layerGain.gain.value = layer.muted ? 0 : layer.volume;
    const layerPanner = ctx.createStereoPanner();
    layerPanner.pan.value = Math.max(-1, Math.min(1, layer.pan ?? 0));
    layerGain.connect(layerPanner);
    layerPanner.connect(master);

    const eff =
      layer.effectId === 'custom' && layer.effectEnabled && layer.customEffectId
        ? buildCustomEffectChain(
            ctx,
            graphProj?.customEffects?.find((c) => c.id === layer.customEffectId),
            true,
            graphProj?.customEffects ?? [],
            true,
            now,
            now + durationSec + 0.4,
          )
        : buildEffectChain(
            ctx,
            layer.effectId,
            layer.effectEnabled,
            layer.effectParams[layer.effectId],
          );
    eff.output.connect(layerGain);

    scheduleInstrumentNote(ctx, eff.input, layer.instrumentId, midi, now, durationSec, 0.85, pitchHz);

    window.setTimeout(() => {
      eff.cleanup();
      master.disconnect();
    }, (durationSec + 2.2) * 1000);
  }

  public async auditionToneMix(
    midi: number,
    instrumentId: InstrumentId,
    customFx: CustomToneEffect | undefined,
    project: ProjectData,
    durationSec = 0.65,
  ): Promise<void> {
    if (this.isPausedForExport) return;
    const ctx = await this.ensureContext();
    await Promise.race([
      sampleEngine.ensureInstrumentLoaded(instrumentId, ctx, [midi]),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
    ]);
    const now = ctx.currentTime + 0.005;

    const master = ctx.createGain();
    master.gain.value = project.masterMuted ? 0 : project.masterVolume;
    master.connect(ctx.destination);

    const eff = buildCustomEffectChain(
      ctx,
      customFx,
      true,
      project.customEffects ?? [],
      true,
      now,
      now + durationSec + 0.35,
    );
    eff.output.connect(master);

    scheduleInstrumentNote(
      ctx,
      eff.input,
      instrumentId,
      midi,
      now,
      durationSec,
      0.85,
      project.pitchFrequency ?? 440,
    );

    window.setTimeout(() => {
      eff.cleanup();
      master.disconnect();
    }, (durationSec + 2.2) * 1000);
  }

  public async auditionToneGraph(
    midi: number,
    instrumentId: InstrumentId,
    project: ProjectData,
    layerId?: string,
    durationSec = 0.7,
  ): Promise<void> {
    if (this.isPausedForExport) return;
    const ctx = await this.ensureContext();
    await Promise.race([
      sampleEngine.ensureInstrumentLoaded(instrumentId, ctx, [midi]),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
    ]);
    const now = ctx.currentTime + 0.005;

    const master = ctx.createGain();
    master.gain.value = project.masterMuted ? 0 : project.masterVolume;
    master.connect(ctx.destination);

    if (project.toneGraph && project.toneGraph.nodes.length > 0) {
      const built = this.buildGraphOnContext(
        ctx,
        project,
        master,
        true,
        now,
        now + durationSec + 0.4,
      );

      let targetInput: AudioNode | undefined =
        layerId ? built.layerInputs.get(layerId) : undefined;

      if (!targetInput) {
        for (const node of project.toneGraph.nodes) {
          if (node.type === 'layerSource' && node.enabled && node.layerId) {
            const candidate = built.layerInputs.get(node.layerId);
            if (candidate) {
              targetInput = candidate;
              break;
            }
          }
        }
      }

      if (!targetInput) {
        targetInput = built.layerInputs.values().next().value;
      }

      const pitchHz = project.pitchFrequency ?? 440;
      scheduleInstrumentNote(
        ctx,
        targetInput ?? master,
        instrumentId,
        midi,
        now,
        durationSec,
        0.85,
        pitchHz,
      );

      window.setTimeout(() => {
        built.cleanup();
        master.disconnect();
      }, (durationSec + 2.2) * 1000);
      return;
    }

    scheduleInstrumentNote(
      ctx,
      master,
      instrumentId,
      midi,
      now,
      durationSec,
      0.85,
      project.pitchFrequency ?? 440,
    );
    window.setTimeout(() => {
      master.disconnect();
    }, (durationSec + 2.2) * 1000);
  }

  public async startPlayback(
    project: ProjectData,
    startBeat: number,
    loop: boolean,
    onBeat: (beat: number) => void,
    onEnded: (returnBeat: number) => void,
  ): Promise<void> {
    if (this.isPausedForExport) return;
    this.stopPlayback();
    const token = ++this.playSessionToken;

    const { rangeStart, segments, totalPlayable } = this.computePlayableRange(project);
    const returnTarget = project.isolation.enabled ? rangeStart : startBeat;
    if (segments.length === 0 || totalPlayable <= 0.0001) {
      onEnded(returnTarget);
      return;
    }

    let startOffset = songBeatToPlayableOffset(startBeat, segments);
    if (startOffset >= totalPlayable - 0.0001) {
      if (loop) {
        startOffset = 0;
      } else {
        onEnded(returnTarget);
        return;
      }
    }

    const ctx = await this.ensureContext();
    await Promise.race([
      sampleEngine.ensureProjectSamplesLoaded(project, ctx, { activeOnly: true }),
      new Promise<void>((resolve) => window.setTimeout(resolve, 5000)),
    ]);
    if (token !== this.playSessionToken || this.isPausedForExport) return;

    this.projectSnapshot = project;
    this.loopEnabled = loop;
    this.onBeatUpdate = onBeat;
    this.onPlaybackStop = onEnded;

    this.activeSegments = segments;
    this.activeTimeMap = buildPlayableTimeMap(
      segments,
      project.bpm,
      project.speedEnvelope,
    );
    this.totalPlayableBeats = totalPlayable;

    const initialSongBeat = playableOffsetToSongBeat(startOffset, segments);
    this.isPlaying = true;
    this.currentBeat = initialSongBeat;
    this.lastAnchorPlayableBeat = startOffset;
    this.lastAnchorPlayableTimeSec = playableOffsetToTimeSec(
      startOffset,
      this.activeTimeMap,
    );
    this.lastAnchorTime = ctx.currentTime + 0.04;
    this.scheduledUntilPlayableBeat = startOffset;
    this.scheduledNoteIds.clear();

    this.rebuildSessionGraph(ctx, project);

    // Pre-schedule initial window immediately
    this.scheduleWindow();

    this.schedulerTimer = window.setInterval(() => {
      this.scheduleWindow();
    }, 25);

    const tickRaf = () => {
      if (!this.isPlaying || !this.ctx || !this.projectSnapshot) return;
      const proj = this.projectSnapshot;
      const elapsed = Math.max(0, this.ctx.currentTime - this.lastAnchorTime);
      let timeNowSec = this.lastAnchorPlayableTimeSec + elapsed;
      const totalDurSec = this.activeTimeMap.totalDurationSec;

      const activeRangeStart = proj.isolation.enabled
        ? Math.min(proj.isolation.pointABeat, proj.isolation.pointBBeat)
        : 0;

      if (timeNowSec >= totalDurSec) {
        if (this.loopEnabled && totalDurSec > 0.0001) {
          timeNowSec = timeNowSec % totalDurSec;
          const loopedOffset = timeSecToPlayableOffset(timeNowSec, this.activeTimeMap);
          this.lastAnchorPlayableTimeSec = timeNowSec;
          this.lastAnchorPlayableBeat = loopedOffset;
          this.lastAnchorTime = this.ctx.currentTime;
          this.scheduledUntilPlayableBeat = loopedOffset;
          this.scheduledNoteIds.clear();
          this.scheduleWindow();
        } else {
          const returnBeat = proj.isolation.enabled ? activeRangeStart : startBeat;
          this.stopPlayback();
          this.onPlaybackStop?.(returnBeat);
          return;
        }
      }

      const offsetNow = timeSecToPlayableOffset(timeNowSec, this.activeTimeMap);
      const beatNow = playableOffsetToSongBeat(offsetNow, this.activeSegments);
      this.currentBeat = beatNow;
      this.onBeatUpdate?.(beatNow);
      this.rafId = window.requestAnimationFrame(tickRaf);
    };

    this.rafId = window.requestAnimationFrame(tickRaf);
  }

  public jumpPlaybackToBeat(beat: number): void {
    if (!this.isPlaying || !this.ctx || !this.projectSnapshot) return;
    let offset = songBeatToPlayableOffset(beat, this.activeSegments);
    if (this.totalPlayableBeats > 0 && offset >= this.totalPlayableBeats - 0.0001) {
      offset = Math.max(0, this.totalPlayableBeats - 0.05);
    }
    const mappedBeat = playableOffsetToSongBeat(offset, this.activeSegments);
    this.lastAnchorPlayableBeat = offset;
    this.lastAnchorPlayableTimeSec = playableOffsetToTimeSec(offset, this.activeTimeMap);
    this.lastAnchorTime = this.ctx.currentTime + 0.02;
    this.scheduledUntilPlayableBeat = offset;
    this.scheduledNoteIds.clear();
    this.currentBeat = mappedBeat;
    this.rebuildSessionGraph(this.ctx, this.projectSnapshot);
    this.scheduleWindow();
    this.onBeatUpdate?.(mappedBeat);
  }

  public stopPlayback(): void {
    this.playSessionToken++;
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.teardownSessionGraph();
    this.lastLiveRoutingSignature = '';
    this.scheduledNoteIds.clear();
  }

  private buildGraphOnContext(
    ctx: BaseAudioContext,
    project: ProjectData,
    masterGain: GainNode,
    startOscillators: boolean,
    oscStartTime = 0,
    oscStopTime?: number,
    activeLayerFilter?: Set<string>,
    collectLiveControls?: boolean,
  ): {
    layerInputs: Map<string, AudioNode>;
    layerControls: Map<string, Array<{ gain: GainNode; panner: StereoPannerNode; nodeEnabled: boolean }>>;
    layerOutputs: Map<string, AudioNode>;
    cleanup: () => void;
  } {
    const graph = project.toneGraph;
    const layerInputs = new Map<string, AudioNode>();
    const layerControls = new Map<
      string,
      Array<{ gain: GainNode; panner: StereoPannerNode; nodeEnabled: boolean }>
    >();
    const layerOutputs = new Map<string, AudioNode>();
    const cleanups: Array<() => void> = [];
    const layerMap = new Map(project.layers.map((l) => [l.id, l]));

    if (!graph || graph.nodes.length === 0) {
      return { layerInputs, layerControls, layerOutputs, cleanup: () => {} };
    }

    const audioNodes = new Map<string, { input: AudioNode; output: AudioNode }>();
    const customEffects = project.customEffects ?? [];

    for (const node of graph.nodes) {
      if (node.type === 'master') {
        audioNodes.set(node.id, { input: masterGain, output: masterGain });
      } else if (node.type === 'layerSource') {
        const layer = node.layerId ? layerMap.get(node.layerId) : undefined;
        const isLayerActive =
          Boolean(layer) &&
          !layer!.muted &&
          (!activeLayerFilter || activeLayerFilter.has(layer!.id));
        const g = ctx.createGain();
        g.gain.value = !node.enabled || !isLayerActive ? 0 : layer!.volume;
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, layer?.pan ?? 0));
        g.connect(panner);
        if (collectLiveControls && layer) {
          const list = layerControls.get(layer.id) ?? [];
          list.push({ gain: g, panner, nodeEnabled: node.enabled });
          layerControls.set(layer.id, list);
          layerOutputs.set(layer.id, panner);
        }

        let entryNode: AudioNode = g;
        if (layer && layer.effectEnabled) {
          if (layer.effectId === 'custom' && layer.customEffectId) {
            const customFx = customEffects.find((c) => c.id === layer.customEffectId);
            if (customFx) {
              const builtCustom = buildCustomEffectChain(
                ctx,
                customFx,
                true,
                customEffects,
                startOscillators,
                oscStartTime,
                oscStopTime,
              );
              builtCustom.output.connect(g);
              cleanups.push(builtCustom.cleanup);
              entryNode = builtCustom.input;
            }
          } else if (layer.effectId !== 'none') {
            const hasMatchingGraphEffect = graph.edges.some((e) => {
              if (e.fromNodeId !== node.id) return false;
              const target = graph.nodes.find((tn) => tn.id === e.toNodeId);
              return target?.type === 'effect' && target.effectId === layer.effectId;
            });
            if (!hasMatchingGraphEffect) {
              const eff = buildEffectChain(
                ctx,
                layer.effectId,
                true,
                layer.effectParams[layer.effectId],
              );
              eff.output.connect(g);
              cleanups.push(eff.cleanup);
              entryNode = eff.input;
            }
          }
        }

        audioNodes.set(node.id, { input: entryNode, output: panner });

        if (node.layerId) {
          const existing = layerInputs.get(node.layerId);
          if (!existing) {
            layerInputs.set(node.layerId, entryNode);
          } else {
            const splitter = ctx.createGain();
            splitter.connect(existing);
            splitter.connect(entryNode);
            layerInputs.set(node.layerId, splitter);
          }
        }
      } else if (node.type === 'effect') {
        if (!node.enabled) {
          const pass = ctx.createGain();
          audioNodes.set(node.id, { input: pass, output: pass });
        } else {
          const eff = buildEffectChain(
            ctx,
            node.effectId ?? 'none',
            true,
            node.effectParams,
          );
          audioNodes.set(node.id, { input: eff.input, output: eff.output });
          cleanups.push(eff.cleanup);
        }
      } else if (node.type === 'customEffect') {
        const customFx = customEffects.find((c) => c.id === node.customEffectId);
        const eff = buildCustomEffectChain(
          ctx,
          customFx,
          node.enabled,
          customEffects,
          startOscillators,
          oscStartTime,
          oscStopTime,
        );
        audioNodes.set(node.id, { input: eff.input, output: eff.output });
        cleanups.push(eff.cleanup);
      } else if (node.type === 'gain') {
        const g = ctx.createGain();
        g.gain.value = node.enabled ? (node.gain ?? 1) : 0;
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-1, Math.min(1, node.pan ?? 0));
        g.connect(pan);
        audioNodes.set(node.id, { input: g, output: pan });
      } else if (node.type === 'oscillator') {
        const g = ctx.createGain();
        g.gain.value = node.enabled ? (node.gain ?? 0.12) : 0;
        if (startOscillators && node.enabled) {
          const osc = ctx.createOscillator();
          osc.type = node.waveform ?? 'sine';
          osc.frequency.value = Math.max(20, Math.min(12000, node.frequency ?? 220));
          osc.connect(g);
          osc.start(oscStartTime);
          if (oscStopTime !== undefined) {
            osc.stop(oscStopTime);
          }
          cleanups.push(() => {
            try {
              osc.stop();
              osc.disconnect();
            } catch {
              // ignore
            }
          });
        }
        audioNodes.set(node.id, { input: g, output: g });
      }
    }

    // Wire non-cyclic edges
    const appliedEdges: Array<{ fromNodeId: string; toNodeId: string }> = [];
    for (const edge of graph.edges) {
      const src = audioNodes.get(edge.fromNodeId);
      const dst = audioNodes.get(edge.toNodeId);
      if (!src || !dst) continue;
      if (wouldCreateCycle(appliedEdges.map((e, i) => ({ ...e, id: String(i) })), edge.fromNodeId, edge.toNodeId)) {
        continue;
      }
      src.output.connect(dst.input);
      appliedEdges.push({ fromNodeId: edge.fromNodeId, toNodeId: edge.toNodeId });
    }

    return {
      layerInputs,
      layerControls,
      layerOutputs,
      cleanup: () => {
        for (const fn of cleanups) fn();
        for (const pair of audioNodes.values()) {
          if (pair.output === masterGain) continue;
          try {
            pair.output.disconnect();
          } catch {
            // ignore
          }
        }
      },
    };
  }

  private rebuildSessionGraph(ctx: AudioContext, project: ProjectData): void {
    this.teardownSessionGraph();
    this.lastLiveRoutingSignature = this.getRoutingSignature(project);
    const master = ctx.createGain();
    master.gain.value = project.masterMuted ? 0 : project.masterVolume;
    master.connect(ctx.destination);
    this.activeSessionMaster = master;

    // Stereo L/R live analysers for Master console strip
    const splitter = ctx.createChannelSplitter(2);
    const analyserL = ctx.createAnalyser();
    const analyserR = ctx.createAnalyser();
    analyserL.fftSize = 256;
    analyserR.fftSize = 256;
    analyserL.smoothingTimeConstant = 0.65;
    analyserR.smoothingTimeConstant = 0.65;
    master.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);
    this.masterAnalysers = { left: analyserL, right: analyserR };
    this.activeGraphCleanups.push(() => {
      try {
        splitter.disconnect();
        analyserL.disconnect();
        analyserR.disconnect();
      } catch {
        // ignore
      }
    });

    if (project.toneGraph && project.toneGraph.nodes.length > 0) {
      const built = this.buildGraphOnContext(
        ctx,
        project,
        master,
        true,
        ctx.currentTime + 0.02,
        undefined,
        undefined,
        true,
      );
      this.activeLayerInputs = built.layerInputs;
      this.activeGraphLayerControls = built.layerControls;
      built.layerOutputs.forEach((outNode, lid) => {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        outNode.connect(analyser);
        this.layerAnalysers.set(lid, analyser);
      });
      this.activeGraphCleanups.push(built.cleanup);
      return;
    }

    for (const layer of project.layers) {
      const lg = ctx.createGain();
      lg.gain.value = layer.muted ? 0 : layer.volume;
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, layer.pan ?? 0));
      lg.connect(panner);
      panner.connect(master);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      panner.connect(analyser);
      this.layerAnalysers.set(layer.id, analyser);

      const eff =
        layer.effectId === 'custom' && layer.effectEnabled && layer.customEffectId
          ? buildCustomEffectChain(
              ctx,
              project.customEffects?.find((c) => c.id === layer.customEffectId),
              true,
              project.customEffects ?? [],
              true,
              ctx.currentTime + 0.02,
            )
          : buildEffectChain(
              ctx,
              layer.effectId,
              layer.effectEnabled,
              layer.effectParams[layer.effectId],
            );
      eff.output.connect(lg);
      this.activeLayerNodes.set(layer.id, { gain: lg, panner, effect: eff });
      this.activeLayerInputs.set(layer.id, eff.input);
    }
  }

  private readAnalyserNormalizedLevel(analyser: AnalyserNode): number {
    if (!this.meterScratchBuffer || this.meterScratchBuffer.length !== analyser.fftSize) {
      this.meterScratchBuffer = new Float32Array(analyser.fftSize);
    }
    analyser.getFloatTimeDomainData(this.meterScratchBuffer);
    let sumSq = 0;
    for (let i = 0; i < this.meterScratchBuffer.length; i++) {
      const v = this.meterScratchBuffer[i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.meterScratchBuffer.length);
    if (rms < 1e-4) return 0;
    const db = 20 * Math.log10(rms);
    // Map -54 dB .. 0 dB onto 0 .. 1
    return Math.max(0, Math.min(1, (db + 54) / 54));
  }

  public getMixerMeterLevels(): {
    masterL: number;
    masterR: number;
    layers: Record<string, number>;
  } {
    const layers: Record<string, number> = {};
    if (!this.isPlaying || !this.masterAnalysers) {
      return { masterL: 0, masterR: 0, layers };
    }
    const masterL = this.readAnalyserNormalizedLevel(this.masterAnalysers.left);
    const masterR = this.readAnalyserNormalizedLevel(this.masterAnalysers.right);
    this.layerAnalysers.forEach((analyser, layerId) => {
      layers[layerId] = this.readAnalyserNormalizedLevel(analyser);
    });
    return { masterL, masterR, layers };
  }

  private teardownSessionGraph(): void {
    for (const fn of this.activeGraphCleanups) {
      fn();
    }
    this.activeGraphCleanups = [];
    this.activeLayerInputs.clear();
    this.activeGraphLayerControls.clear();
    this.masterAnalysers = null;
    for (const analyser of this.layerAnalysers.values()) {
      try {
        analyser.disconnect();
      } catch {
        // ignore
      }
    }
    this.layerAnalysers.clear();

    for (const { effect, gain, panner } of this.activeLayerNodes.values()) {
      effect.cleanup();
      try {
        gain.disconnect();
        panner.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeLayerNodes.clear();
    if (this.activeSessionMaster) {
      try {
        this.activeSessionMaster.disconnect();
      } catch {
        // ignore
      }
      this.activeSessionMaster = null;
    }
  }

  private getSectionStateAtBeat(
    beat: number,
    proj: ProjectData,
  ): { enabled: boolean; volume: number } {
    if (!proj.sections || proj.sections.length === 0) {
      return { enabled: true, volume: 1 };
    }
    let matched = false;
    let enabled = true;
    let volume = 1;

    for (const sec of proj.sections) {
      const startBeat = (sec.barFrom - 1) * proj.beatsPerBar;
      const endBeat = sec.barTo * proj.beatsPerBar;
      if (beat >= startBeat - 0.0001 && beat < endBeat - 0.0001) {
        matched = true;
        if (sec.enabled === false) {
          enabled = false;
          volume = 0;
          break;
        }
        const secVol = typeof sec.volume === 'number' ? Math.max(0, sec.volume) : 1;
        const secEnv = evaluateSectionEnvelopeAtBeat(sec, beat, proj.beatsPerBar);
        volume *= secVol * secEnv;
      }
    }

    if (!matched) {
      return { enabled: true, volume: 1 };
    }
    return { enabled, volume };
  }

  private createNoteEnvelopeGain(
    ctx: BaseAudioContext,
    targetInput: AudioNode,
    layer: Layer,
    proj: ProjectData,
    startBeat: number,
    endBeat: number,
    startTimeSec: number,
    timeMap: PlayableTimeMap,
    segPlayableMinusSongBeat: number,
    noteStartPlayableTimeSec: number,
  ): AudioNode {
    const checkpoints = computeCombinedVolumeCheckpoints(
      layer,
      proj.sections,
      proj.beatsPerBar,
      startBeat,
      endBeat,
    );
    const isFlatOne =
      checkpoints.length <= 2 &&
      checkpoints.every((cp) => Math.abs(cp.gain - 1) <= 0.001);
    if (isFlatOne) {
      return targetInput;
    }

    const envGain = ctx.createGain();
    const t0 = Math.max(ctx.currentTime, startTimeSec);
    const first = checkpoints[0]?.gain ?? 1;
    envGain.gain.setValueAtTime(Math.max(0, first), t0);
    for (let i = 1; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      const cpTimeSec = playableOffsetToTimeSec(
        cp.beat + segPlayableMinusSongBeat,
        timeMap,
      );
      const t = t0 + Math.max(0.005, cpTimeSec - noteStartPlayableTimeSec);
      envGain.gain.linearRampToValueAtTime(Math.max(0, cp.gain), t);
    }
    envGain.connect(targetInput);
    return envGain;
  }

  private scheduleWindow(): void {
    if (!this.isPlaying || !this.ctx || !this.projectSnapshot) return;
    if (this.activeSegments.length === 0 || this.totalPlayableBeats <= 0) return;
    const proj = this.projectSnapshot;
    const elapsed = Math.max(0, this.ctx.currentTime - this.lastAnchorTime);
    const songTimeNowSec = this.lastAnchorPlayableTimeSec + elapsed;
    const lookaheadSongTimeSec = songTimeNowSec + 0.25;

    const windowStart = Math.max(0, this.scheduledUntilPlayableBeat);
    const windowEnd = Math.min(
      this.totalPlayableBeats,
      timeSecToPlayableOffset(lookaheadSongTimeSec, this.activeTimeMap),
    );

    if (windowEnd <= windowStart) return;

    const layerMap = new Map(proj.layers.map((l) => [l.id, l]));

    for (const note of proj.notes) {
      const seg = findSegmentForSongBeat(note.startBeat, this.activeSegments);
      if (!seg) continue;

      const notePlayableStart = seg.playableStart + (note.startBeat - seg.startBeat);
      if (notePlayableStart >= windowStart - 0.0001 && notePlayableStart < windowEnd) {
        if (this.scheduledNoteIds.has(note.id)) continue;
        const layer = layerMap.get(note.layerId) ?? proj.layers[0];
        if (!layer || layer.muted) continue;

        const secState = this.getSectionStateAtBeat(note.startBeat, proj);
        if (!secState.enabled) {
          this.scheduledNoteIds.add(note.id);
          continue;
        }

        let targetInput = this.activeLayerInputs.get(layer.id);
        if (!targetInput) {
          this.rebuildSessionGraph(this.ctx, proj);
          targetInput = this.activeLayerInputs.get(layer.id);
        }
        if (!targetInput) continue;

        const noteStartPlayableSec = playableOffsetToTimeSec(
          notePlayableStart,
          this.activeTimeMap,
        );
        const noteStartTime =
          this.lastAnchorTime + (noteStartPlayableSec - this.lastAnchorPlayableTimeSec);
        if (noteStartTime < this.ctx.currentTime - 0.05) continue;

        const maxNoteEndBeat = Math.min(note.startBeat + note.duration, seg.endBeat);
        const noteEndPlayable = seg.playableStart + (maxNoteEndBeat - seg.startBeat);
        const noteEndPlayableSec = playableOffsetToTimeSec(
          noteEndPlayable,
          this.activeTimeMap,
        );
        const durSec = Math.max(0.04, noteEndPlayableSec - noteStartPlayableSec);
        const clampedStartSec = Math.max(this.ctx.currentTime, noteStartTime);

        const noteDest = this.createNoteEnvelopeGain(
          this.ctx,
          targetInput,
          layer,
          proj,
          note.startBeat,
          maxNoteEndBeat,
          clampedStartSec,
          this.activeTimeMap,
          seg.playableStart - seg.startBeat,
          noteStartPlayableSec,
        );

        scheduleInstrumentNote(
          this.ctx,
          noteDest,
          layer.instrumentId,
          note.midi,
          clampedStartSec,
          durSec,
          note.velocity,
          proj.pitchFrequency ?? 440,
        );
        this.scheduledNoteIds.add(note.id);
      }
    }

    this.scheduledUntilPlayableBeat = windowEnd;
  }

  private async renderOfflineAudioBuffer(
    project: ProjectData,
    onProgress: (percent: number) => void,
    renderCompletePercent = 85,
  ): Promise<AudioBuffer> {
    this.isPausedForExport = true;
    this.stopPlayback();
    onProgress(10);

    try {
      const sampleRate = 44100;
      const { segments } = this.computePlayableRange(project);
      const timeMap = buildPlayableTimeMap(
        segments,
        project.bpm,
        project.speedEnvelope,
      );

      const tailSeconds = 1.8;
      const activeSec = Math.max(0.15, timeMap.totalDurationSec);
      const durationSec = activeSec + tailSeconds;
      const totalSamples = Math.ceil(durationSec * sampleRate);

      const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);
      onProgress(20);
      await sampleEngine.ensureProjectSamplesLoaded(project, offlineCtx, { activeOnly: true });

      const masterGain = offlineCtx.createGain();
      masterGain.gain.value = project.masterMuted ? 0 : project.masterVolume;
      masterGain.connect(offlineCtx.destination);

      onProgress(35);

      // Render only active layers (neither muted nor hidden)
      const activeLayers = project.layers.filter((l) => !l.muted && !l.hidden);
      const activeLayerIds = new Set(activeLayers.map((l) => l.id));

      const offlineLayerInputs = new Map<string, AudioNode>();
      let graphCleanup: (() => void) | null = null;
      const layerChains = new Map<string, { gain: GainNode; effect: EffectChainResult }>();

      if (project.toneGraph && project.toneGraph.nodes.length > 0) {
        const built = this.buildGraphOnContext(
          offlineCtx,
          project,
          masterGain,
          activeLayerIds.size > 0 && timeMap.totalPlayableBeats > 0,
          0,
          activeSec,
          activeLayerIds,
        );
        built.layerInputs.forEach((node, lid) => offlineLayerInputs.set(lid, node));
        graphCleanup = built.cleanup;
      } else {
        for (const layer of activeLayers) {
          const lg = offlineCtx.createGain();
          lg.gain.value = layer.volume;
          const panner = offlineCtx.createStereoPanner();
          panner.pan.value = Math.max(-1, Math.min(1, layer.pan ?? 0));
          lg.connect(panner);
          panner.connect(masterGain);
          const eff =
            layer.effectId === 'custom' && layer.effectEnabled && layer.customEffectId
              ? buildCustomEffectChain(
                  offlineCtx,
                  project.customEffects?.find((c) => c.id === layer.customEffectId),
                  true,
                  project.customEffects ?? [],
                  true,
                  0,
                  activeSec,
                )
              : buildEffectChain(
                  offlineCtx,
                  layer.effectId,
                  layer.effectEnabled,
                  layer.effectParams[layer.effectId],
                );
          eff.output.connect(lg);
          layerChains.set(layer.id, { gain: lg, effect: eff });
          offlineLayerInputs.set(layer.id, eff.input);
        }
      }

      const layerMap = new Map(project.layers.map((l) => [l.id, l]));

      for (const note of project.notes) {
        const seg = findSegmentForSongBeat(note.startBeat, segments);
        if (!seg) continue;

        const layer = layerMap.get(note.layerId) ?? project.layers[0];
        if (!layer || !activeLayerIds.has(layer.id)) continue;

        const secState = this.getSectionStateAtBeat(note.startBeat, project);
        if (!secState.enabled) continue;

        const targetInput = offlineLayerInputs.get(layer.id);
        if (!targetInput) continue;

        const notePlayableStart = seg.playableStart + (note.startBeat - seg.startBeat);
        const clampedEndBeat = Math.min(note.startBeat + note.duration, seg.endBeat);
        const notePlayableEnd = seg.playableStart + (clampedEndBeat - seg.startBeat);

        const startSec = playableOffsetToTimeSec(notePlayableStart, timeMap);
        const endSec = playableOffsetToTimeSec(notePlayableEnd, timeMap);
        const durSec = Math.max(0.04, endSec - startSec);

        const noteDest = this.createNoteEnvelopeGain(
          offlineCtx,
          targetInput,
          layer,
          project,
          note.startBeat,
          clampedEndBeat,
          startSec,
          timeMap,
          seg.playableStart - seg.startBeat,
          startSec,
        );

        scheduleInstrumentNote(
          offlineCtx,
          noteDest,
          layer.instrumentId,
          note.midi,
          startSec,
          durSec,
          note.velocity,
          project.pitchFrequency ?? 440,
        );
      }

      onProgress(60);
      const renderedBuffer = await offlineCtx.startRendering();
      onProgress(renderCompletePercent);

      if (graphCleanup) graphCleanup();
      for (const { effect } of layerChains.values()) {
        effect.cleanup();
      }

      return renderedBuffer;
    } finally {
      this.isPausedForExport = false;
    }
  }

  public async renderWav(
    project: ProjectData,
    onProgress: (percent: number) => void,
  ): Promise<Blob> {
    const renderedBuffer = await this.renderOfflineAudioBuffer(project, onProgress, 85);
    const blob = encodeWavFromAudioBuffer(renderedBuffer);
    onProgress(100);
    return blob;
  }

  public async renderMp3(
    project: ProjectData,
    onProgress: (percent: number) => void,
  ): Promise<Blob> {
    const renderedBuffer = await this.renderOfflineAudioBuffer(project, onProgress, 75);
    const blob = await encodeMp3FromAudioBuffer(renderedBuffer, (encPct) => {
      onProgress(Math.min(100, Math.round(75 + encPct * 0.25)));
    });
    onProgress(100);
    return blob;
  }
}

export const audioEngine = new StudioAudioEngine();
